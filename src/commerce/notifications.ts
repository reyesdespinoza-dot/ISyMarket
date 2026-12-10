import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { invalid, notFound, nowIso } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { newId } from "../core/util";

/*
 * Hackatón §4/§8 (brief V2): notificaciones persistentes del comerciante.
 *
 * ORDER_REQUEST  «¡Te están tocando!»  - nace con cada solicitud ONLINE; el sonido 01 se repite
 *                                        a intervalos mientras siga PENDING. Se resuelve sólo con
 *                                        respuesta EFECTIVA del comerciante (propone tiempo) o
 *                                        muerte de la solicitud (rechazo/cancelación/expiración/pago).
 *                                        Abrir o visualizar NO la resuelve.
 * SALE_CONFIRMED «¡Cayó la lana!»      - one-shot tras settlement verificado por pey (sonido 02).
 * NOT_CONCLUDED  «¡Chin! Esta vez no se armó.» - one-shot de operación no concretada (sonido 05).
 *
 * La persistencia del sonido (segundo plano, pantalla bloqueada, navegador cerrado) depende del
 * SO/navegador: mientras el panel esté abierto el intervalo sigue; en background el navegador
 * puede suspender timers — documentado en docs/HACKATHON.md, sin prometer lo no comprobable.
 */

export type NotificationKind = "ORDER_REQUEST" | "SALE_CONFIRMED" | "NOT_CONCLUDED";

export const NOTIFICATION_TITLES: Record<NotificationKind, string> = {
  ORDER_REQUEST: "¡Te están tocando!",
  SALE_CONFIRMED: "¡Cayó la lana!",
  NOT_CONCLUDED: "¡Chin! Esta vez no se armó.",
};

export const NOTIFICATION_BODIES: Record<NotificationKind, string> = {
  ORDER_REQUEST: "Un cliente está esperando tu respuesta.",
  SALE_CONFIRMED: "El banco confirmó el pago. La venta quedó registrada.",
  NOT_CONCLUDED: "La operación no se concretó. No hubo movimiento de dinero.",
};

/** Crea la notificación de una orden. Idempotente por (order_id, kind). Dentro de una transacción. */
export function pushSiteNotificationInTx(db: DB, siteId: string, orderId: string, kind: NotificationKind) {
  const id = newId("ntf");
  db.query(
    `INSERT INTO site_notifications (id, site_id, order_id, kind, status, title, body, created_at)
     SELECT ?, ?, ?, ?, 'PENDING', ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM site_notifications WHERE order_id = ? AND kind = ?)`,
  ).run(id, siteId, orderId, kind, NOTIFICATION_TITLES[kind], NOTIFICATION_BODIES[kind], nowIso(), orderId, kind);
  if ((db.query("SELECT changes() AS n").get() as { n: number }).n > 0) {
    appendEvent(db, { actor: "system", type: "notification.created", entity: "site_notification", entityId: id, data: { site_id: siteId, order_id: orderId, kind } });
    return id;
  }
  return null;
}

/** Resuelve una notificación pendiente (respuesta efectiva o muerte de la solicitud). Dentro de una transacción. */
export function resolveSiteNotificationInTx(db: DB, orderId: string, kind: NotificationKind) {
  const cur = db.query("SELECT id, status FROM site_notifications WHERE order_id = ? AND kind = ?").get(orderId, kind) as { id: string; status: string } | null;
  if (!cur || cur.status !== "PENDING") return false;
  db.query("UPDATE site_notifications SET status = 'RESOLVED', resolved_at = ? WHERE id = ?").run(nowIso(), cur.id);
  appendEvent(db, { actor: "system", type: "notification.resolved", entity: "site_notification", entityId: cur.id, data: { order_id: orderId, kind } });
  return true;
}

function requireSite(db: DB, p: Principal, siteId: string) {
  const s = db.query("SELECT provider_id FROM sites WHERE id = ?").get(siteId) as { provider_id: string } | null;
  if (!s || !actsForProvider(db, p, s.provider_id)) throw notFound("site not found");
  return s;
}

export interface SiteNotificationView {
  id: string;
  site_id: string;
  order_id: string;
  kind: NotificationKind;
  status: "PENDING" | "RESOLVED";
  title: string;
  body: string;
  created_at: string;
  resolved_at: string | null;
  read_at: string | null;
}

/** Lista las notificaciones de una tienda + contadores para la campana. Leer NO resuelve nada. */
export function listSiteNotifications(db: DB, p: Principal, siteId: string) {
  requireScope(p, "site:read");
  requireSite(db, p, siteId);
  const rows = db
    .query("SELECT id, site_id, order_id, kind, status, title, body, created_at, resolved_at, read_at FROM site_notifications WHERE site_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100")
    .all(siteId) as unknown as Array<{ status: string; read_at: string | null } & SiteNotificationView>;
  const pendingRequests = rows.filter((r) => r.kind === "ORDER_REQUEST" && r.status === "PENDING").length;
  const unread = rows.filter((r) => !r.read_at).length;
  return { notifications: rows, pending_requests: pendingRequests, unread };
}

/**
 * Marca la notificación como LEÍDA (sólo visual). No resuelve la notificación: el sonido de
 * ORDER_REQUEST sigue sonando hasta la respuesta efectiva del comerciante (§4).
 */
export function markSiteNotificationRead(db: DB, p: Principal, siteId: string, notificationId: string) {
  requireScope(p, "site:write");
  requireSite(db, p, siteId);
  return db.transaction(() => {
    const n = db.query("SELECT id, status, read_at FROM site_notifications WHERE id = ? AND site_id = ?").get(notificationId, siteId) as { id: string; status: string; read_at: string | null } | null;
    if (!n) throw notFound("notification not found");
    if (!n.read_at) {
      db.query("UPDATE site_notifications SET read_at = ? WHERE id = ?").run(nowIso(), notificationId);
      appendEvent(db, { actor: p.userId, type: "notification.read", entity: "site_notification", entityId: notificationId, data: { visual_only: true } });
    }
    return { id: notificationId, read: true, status: n.status };
  }).immediate();
}

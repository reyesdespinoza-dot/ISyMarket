import { appendEvent } from "../core/audit";
import { requireScope, type Principal } from "../core/auth";
import type { DB } from "../core/db";
import { asObject, forbidden, int, invalid, MarketError, newId, notFound, nowIso, str } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { MAX_IMAGE_BYTES } from "./assets";

/**
 * One FLUX request consumes this conservative budget charge even when the provider fails. The
 * generation-count ceilings remain an independent hard bound if provider pricing changes.
 */
export const FLUX_CALL_BUDGET_MICROUSD = 100_000;

export const AI_GENERATION_QUOTAS = {
  principal: { generations: 20, spendMicrousd: 2_000_000, concurrent: 1, mediaBytes: 250 * 1024 * 1024, mediaObjects: 100 },
  site: { generations: 50, spendMicrousd: 5_000_000, concurrent: 2, mediaBytes: 500 * 1024 * 1024, mediaObjects: 200 },
  global: { generations: 500, spendMicrousd: 50_000_000, concurrent: 8, mediaBytes: 5 * 1024 * 1024 * 1024, mediaObjects: 2_000 },
} as const;

const LEASE_TTL_MS = 90_000; // Both NVIDIA call sites have a shorter hard timeout.

export interface AiGenerationGrantLimits {
  maxGenerations: number;
  maxSpendMicrousd: number;
  maxMediaBytes: number;
  maxMediaObjects: number;
  ttlS: number;
}

export interface AiGenerationReservation {
  id: string;
  grantId: string;
}

type QuotaScope = "principal" | "site" | "global";

function quotaExceeded(message: string): never {
  throw new MarketError(429, "AI_GENERATION_QUOTA", message);
}

export function parseAiGenerationGrantLimits(value: unknown): AiGenerationGrantLimits {
  const body = asObject(value);
  const maxGenerations = int(body, "max_generations", { min: 1, max: 20 });
  const maxSpendMicrousd = int(body, "max_spend_microusd", {
    min: FLUX_CALL_BUDGET_MICROUSD,
    max: AI_GENERATION_QUOTAS.principal.spendMicrousd,
  });
  const maxMediaObjects = int(body, "max_media_objects", { min: 1, max: Math.min(20, maxGenerations) });
  const maxMediaBytes = int(body, "max_media_bytes", {
    min: maxMediaObjects * MAX_IMAGE_BYTES,
    max: AI_GENERATION_QUOTAS.principal.mediaBytes,
  });
  const ttlS = int(body, "ttl_s", { min: 60, max: 24 * 60 * 60 });
  return { maxGenerations, maxSpendMicrousd, maxMediaBytes, maxMediaObjects, ttlS };
}

function loadOwnedSite(db: DB, p: Principal, siteId: string): { id: string; provider_id: string } {
  const site = db.query("SELECT id, provider_id FROM sites WHERE id = ?").get(siteId) as { id: string; provider_id: string } | null;
  if (!site || !actsForProvider(db, p, site.provider_id)) throw notFound("site not found");
  return site;
}

/** Caller owns the surrounding IMMEDIATE transaction. */
export function issueAiGenerationGrantInTx(
  db: DB,
  approver: Principal,
  siteId: string,
  tokenId: string,
  limits: AiGenerationGrantLimits,
) {
  requireScope(approver, "token:write"); // HUMAN_ONLY: approval remains outside every model.
  requireScope(approver, "site:write");
  const site = loadOwnedSite(db, approver, siteId);
  const token = db
    .query("SELECT user_id, provider_id, scopes, revoked_at, expires_at FROM api_tokens WHERE id = ?")
    .get(tokenId) as { user_id: string; provider_id: string | null; scopes: string; revoked_at: string | null; expires_at: string | null } | null;
  const now = nowIso();
  if (!token || token.user_id !== approver.userId || token.revoked_at || !token.expires_at || Date.parse(token.expires_at) <= Date.now()) {
    throw forbidden("generation target token is not active or not yours");
  }
  if (token.provider_id && token.provider_id !== site.provider_id) throw forbidden("generation target token is bound to another provider");
  let scopes: unknown;
  try {
    scopes = JSON.parse(token.scopes);
  } catch {
    throw forbidden("generation target token has invalid scopes");
  }
  if (!Array.isArray(scopes) || !scopes.includes("site:write") || !scopes.includes("ai:generate")) {
    throw forbidden("generation target token requires site:write and ai:generate scopes");
  }

  const requestedExpiry = Date.now() + limits.ttlS * 1000;
  const expiresAt = new Date(Math.min(requestedExpiry, Date.parse(token.expires_at))).toISOString();
  db.query("UPDATE ai_generation_grants SET revoked_at = ? WHERE token_id = ? AND site_id = ? AND revoked_at IS NULL").run(now, tokenId, siteId);
  const id = newId("aig");
  db.query(
    `INSERT INTO ai_generation_grants
       (id, token_id, site_id, principal_id, max_generations, max_spend_microusd, max_media_bytes,
        max_media_objects, created_by, created_at, expires_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    tokenId,
    siteId,
    token.user_id,
    limits.maxGenerations,
    limits.maxSpendMicrousd,
    limits.maxMediaBytes,
    limits.maxMediaObjects,
    approver.userId,
    now,
    expiresAt,
  );
  appendEvent(db, {
    actor: approver.userId,
    type: "ai.generation_granted",
    entity: "site",
    entityId: siteId,
    data: {
      grant_id: id,
      token_id: tokenId,
      max_generations: limits.maxGenerations,
      max_spend_microusd: limits.maxSpendMicrousd,
      max_media_bytes: limits.maxMediaBytes,
      max_media_objects: limits.maxMediaObjects,
      expires_at: expiresAt,
    },
  });
  return { id, token_id: tokenId, site_id: siteId, expires_at: expiresAt, ...limits };
}

export function createAiGenerationGrant(db: DB, p: Principal, siteId: string, body: Record<string, unknown>) {
  const tokenId = str(body, "token_id", { max: 64 });
  if (!/^tok_[0-9a-z]{26}$/.test(tokenId)) throw invalid("token_id must be a valid tok_... identifier");
  const limits = parseAiGenerationGrantLimits(body);
  return db.transaction(() => issueAiGenerationGrantInTx(db, p, siteId, tokenId, limits)).immediate();
}

export function revokeAiGenerationGrant(db: DB, p: Principal, siteId: string, grantId: string) {
  requireScope(p, "token:write");
  loadOwnedSite(db, p, siteId);
  return db.transaction(() => {
    const now = nowIso();
    const result = db
      .query("UPDATE ai_generation_grants SET revoked_at = ? WHERE id = ? AND site_id = ? AND revoked_at IS NULL")
      .run(now, grantId, siteId);
    if (result.changes !== 1) throw notFound("generation grant not found");
    appendEvent(db, { actor: p.userId, type: "ai.generation_revoked", entity: "site", entityId: siteId, data: { grant_id: grantId } });
    return { revoked: grantId };
  }).immediate();
}

function usageFor(db: DB, day: string, kind: QuotaScope, id: string) {
  return (
    (db.query("SELECT generations, spend_microusd FROM ai_generation_usage WHERE window_day = ? AND scope_kind = ? AND scope_id = ?").get(day, kind, id) as
      | { generations: number; spend_microusd: number }
      | null) ?? { generations: 0, spend_microusd: 0 }
  );
}

function activeFor(db: DB, now: string, kind: QuotaScope, id: string, excludeLeaseId?: string) {
  const exclude = excludeLeaseId ? " AND id != ?" : "";
  const args: Array<string> = [now];
  let where = "";
  if (kind === "principal") {
    where = " AND principal_id = ?";
    args.push(id);
  } else if (kind === "site") {
    where = " AND site_id = ?";
    args.push(id);
  }
  if (excludeLeaseId) args.push(excludeLeaseId);
  return db
    .query(`SELECT count(*) AS objects, coalesce(sum(reserved_media_bytes), 0) AS bytes FROM ai_generation_leases WHERE expires_at > ?${where}${exclude}`)
    .get(...args) as { objects: number; bytes: number };
}

/** All site media shares these capacity ceilings, so direct uploads cannot bypass AI accounting. */
function mediaFor(db: DB, kind: QuotaScope, id: string) {
  let where = "";
  const args: string[] = [];
  if (kind === "principal") {
    where = " WHERE uploaded_by = ?";
    args.push(id);
  } else if (kind === "site") {
    where = " WHERE site_id = ?";
    args.push(id);
  }
  return db.query(`SELECT count(*) AS objects, coalesce(sum(bytes), 0) AS bytes FROM site_media${where}`).get(...args) as {
    objects: number;
    bytes: number;
  };
}

function scopeId(kind: QuotaScope, p: Principal, siteId: string): string {
  return kind === "principal" ? p.userId : kind === "site" ? siteId : "global";
}

function assertScopeReservation(db: DB, p: Principal, siteId: string, day: string, now: string, kind: QuotaScope) {
  const id = scopeId(kind, p, siteId);
  const quota = AI_GENERATION_QUOTAS[kind];
  const usage = usageFor(db, day, kind, id);
  const active = activeFor(db, now, kind, id);
  const media = mediaFor(db, kind, id);
  if (usage.generations + 1 > quota.generations || usage.spend_microusd + FLUX_CALL_BUDGET_MICROUSD > quota.spendMicrousd) {
    quotaExceeded(`${kind} daily generation budget exhausted`);
  }
  if (active.objects >= quota.concurrent) quotaExceeded(`${kind} generation concurrency exhausted`);
  if (media.objects + active.objects + 1 > quota.mediaObjects || media.bytes + active.bytes + MAX_IMAGE_BYTES > quota.mediaBytes) {
    quotaExceeded(`${kind} generated-media capacity exhausted`);
  }
}

/** Caller owns an IMMEDIATE transaction; query failure aborts the insertion closed. */
export function assertSiteMediaCapacityInTx(db: DB, p: Principal, siteId: string, bytes: number, excludeLeaseId?: string) {
  const now = nowIso();
  for (const kind of ["principal", "site", "global"] as const) {
    const id = scopeId(kind, p, siteId);
    const quota = AI_GENERATION_QUOTAS[kind];
    const media = mediaFor(db, kind, id);
    const active = activeFor(db, now, kind, id, excludeLeaseId);
    if (media.objects + active.objects + 1 > quota.mediaObjects || media.bytes + active.bytes + bytes > quota.mediaBytes) {
      throw new MarketError(429, "SITE_MEDIA_QUOTA", `${kind} media capacity exhausted`);
    }
  }
}

function incrementUsage(db: DB, day: string, kind: QuotaScope, id: string) {
  db.query(
    `INSERT INTO ai_generation_usage (window_day, scope_kind, scope_id, generations, spend_microusd)
     VALUES (?,?,?,?,?)
     ON CONFLICT(window_day, scope_kind, scope_id) DO UPDATE SET
       generations = generations + excluded.generations,
       spend_microusd = spend_microusd + excluded.spend_microusd`,
  ).run(day, kind, id, 1, FLUX_CALL_BUDGET_MICROUSD);
}

/** Atomically reserves authorization, spend, concurrency and worst-case media capacity before NVIDIA. */
export function reserveAiGeneration(db: DB, p: Principal, siteId: string): AiGenerationReservation {
  requireScope(p, "site:write");
  requireScope(p, "ai:generate");
  loadOwnedSite(db, p, siteId);
  return db.transaction(() => {
    const now = nowIso();
    const day = now.slice(0, 10);
    const stale = db.query("DELETE FROM ai_generation_leases WHERE expires_at <= ? AND site_id = ?").run(now, siteId);
    if (stale.changes) {
      appendEvent(db, { actor: "system:ai-quota", type: "ai.leases_expired", entity: "site", entityId: siteId, data: { count: stale.changes } });
    }
    const grant = db
      .query(
        `SELECT g.* FROM ai_generation_grants g
         JOIN api_tokens t ON t.id = g.token_id
         WHERE g.token_id = ? AND g.site_id = ? AND g.principal_id = ?
           AND g.revoked_at IS NULL AND g.expires_at > ?
           AND t.revoked_at IS NULL AND t.expires_at > ?
         ORDER BY g.created_at DESC LIMIT 1`,
      )
      .get(p.tokenId, siteId, p.userId, now, now) as Record<string, any> | null;
    if (!grant) throw new MarketError(403, "AI_GENERATION_NOT_AUTHORIZED", "no active generation grant for this token and site");
    const grantActive = db
      .query("SELECT count(*) AS objects, coalesce(sum(reserved_media_bytes), 0) AS bytes FROM ai_generation_leases WHERE grant_id = ? AND expires_at > ?")
      .get(grant.id, now) as { objects: number; bytes: number };
    if (grant.used_generations + 1 > grant.max_generations || grant.used_spend_microusd + FLUX_CALL_BUDGET_MICROUSD > grant.max_spend_microusd) {
      quotaExceeded("generation grant call or spend budget exhausted");
    }
    if (grant.used_media_objects + grantActive.objects + 1 > grant.max_media_objects || grant.used_media_bytes + grantActive.bytes + MAX_IMAGE_BYTES > grant.max_media_bytes) {
      quotaExceeded("generation grant media capacity exhausted");
    }
    for (const kind of ["principal", "site", "global"] as const) assertScopeReservation(db, p, siteId, day, now, kind);

    const charged = db
      .query(
        `UPDATE ai_generation_grants SET
           used_generations = used_generations + 1,
           used_spend_microusd = used_spend_microusd + ?
         WHERE id = ? AND used_generations + 1 <= max_generations
           AND used_spend_microusd + ? <= max_spend_microusd`,
      )
      .run(FLUX_CALL_BUDGET_MICROUSD, grant.id, FLUX_CALL_BUDGET_MICROUSD);
    if (charged.changes !== 1) quotaExceeded("generation grant budget exhausted");
    for (const kind of ["principal", "site", "global"] as const) incrementUsage(db, day, kind, scopeId(kind, p, siteId));

    const id = newId("ail");
    const expiresAt = new Date(Date.now() + LEASE_TTL_MS).toISOString();
    db.query(
      `INSERT INTO ai_generation_leases
         (id, grant_id, token_id, principal_id, site_id, spend_microusd, reserved_media_bytes, created_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(id, grant.id, p.tokenId, p.userId, siteId, FLUX_CALL_BUDGET_MICROUSD, MAX_IMAGE_BYTES, now, expiresAt);
    appendEvent(db, {
      actor: p.userId,
      type: "ai.generation_reserved",
      entity: "site",
      entityId: siteId,
      data: { lease_id: id, grant_id: grant.id, spend_microusd: FLUX_CALL_BUDGET_MICROUSD, expires_at: expiresAt },
    });
    return { id, grantId: String(grant.id) };
  }).immediate();
}

/** Called inside uploadSiteMedia's IMMEDIATE transaction, before the site_media INSERT. */
export function consumeAiGenerationMediaInTx(db: DB, p: Principal, siteId: string, leaseId: string, mediaId: string, bytes: number) {
  requireScope(p, "ai:generate");
  const now = nowIso();
  const lease = db
    .query(
      `SELECT l.*, g.max_media_bytes, g.max_media_objects, g.used_media_bytes, g.used_media_objects
       FROM ai_generation_leases l
       JOIN ai_generation_grants g ON g.id = l.grant_id
       JOIN api_tokens t ON t.id = l.token_id
       WHERE l.id = ? AND l.token_id = ? AND l.principal_id = ? AND l.site_id = ? AND l.expires_at > ?
         AND g.revoked_at IS NULL AND g.expires_at > ? AND t.revoked_at IS NULL AND t.expires_at > ?`,
    )
    .get(leaseId, p.tokenId, p.userId, siteId, now, now, now) as Record<string, any> | null;
  if (!lease) throw new MarketError(403, "AI_GENERATION_NOT_AUTHORIZED", "generation lease is missing, expired, or revoked");
  if (bytes > lease.reserved_media_bytes) quotaExceeded("generated image exceeds reserved media capacity");
  if (lease.used_media_objects + 1 > lease.max_media_objects || lease.used_media_bytes + bytes > lease.max_media_bytes) {
    quotaExceeded("generation grant media capacity exhausted");
  }
  assertSiteMediaCapacityInTx(db, p, siteId, bytes, leaseId);
  const charged = db
    .query(
      `UPDATE ai_generation_grants SET used_media_bytes = used_media_bytes + ?, used_media_objects = used_media_objects + 1
       WHERE id = ? AND used_media_bytes + ? <= max_media_bytes AND used_media_objects + 1 <= max_media_objects`,
    )
    .run(bytes, lease.grant_id, bytes);
  if (charged.changes !== 1) quotaExceeded("generation grant media capacity exhausted");
  db.query("INSERT INTO ai_generation_media (media_id, grant_id, principal_id, site_id, bytes, created_at) VALUES (?,?,?,?,?,?)").run(
    mediaId,
    lease.grant_id,
    p.userId,
    siteId,
    bytes,
    now,
  );
  db.query("DELETE FROM ai_generation_leases WHERE id = ?").run(leaseId);
  appendEvent(db, {
    actor: p.userId,
    type: "ai.generation_persisted",
    entity: "site",
    entityId: siteId,
    data: { lease_id: leaseId, grant_id: lease.grant_id, media_id: mediaId, bytes },
  });
}

/** Releases concurrency/media reservations; call/spend budget remains charged after provider use. */
export function releaseAiGeneration(db: DB, p: Principal, reservation: AiGenerationReservation) {
  db.transaction(() => {
    const result = db.query("DELETE FROM ai_generation_leases WHERE id = ? AND token_id = ?").run(reservation.id, p.tokenId);
    if (result.changes) {
      appendEvent(db, {
        actor: p.userId,
        type: "ai.generation_released",
        entity: "ai_generation_grant",
        entityId: reservation.grantId,
        data: { lease_id: reservation.id },
      });
    }
  }).immediate();
}

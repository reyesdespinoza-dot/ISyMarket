/*
  Human-approved inventory adjustments.

  An agent (or a human) PROPOSES an adjustment. The proposal freezes every parameter that decides
  the outcome (sku, delta, reason, note, the stock and revision the proposer saw, the resulting
  stock, who proposed, when it expires) and binds them with params_hash = sha256(canonical(params)).

  Only a HUMAN merchant token decides. The decision must echo the params_hash the human reviewed:
  if anything differs (another proposal, a tampered row, a UI showing stale numbers) it fails closed.
  Approval executes the movement in the SAME immediate transaction, idempotent by proposal id, and
  still guarded by expected_stock/expected_revision: if stock moved since the proposal, nothing runs
  and the proposal stays PENDING (409 INVENTORY_STALE). The result is a receipt whose hash can be
  recomputed later from the stored receipt and checked against the append-only movement.

  Proposal text (note) is third-party data: stored and shown as text, never interpreted.
*/
import { requireScope, type Principal } from "../core/auth";
import { appendEvent } from "../core/audit";
import type { DB } from "../core/db";
import { canonical, conflict, invalid, MarketError, newId, notFound, nowIso, sha256Hex } from "../core/util";
import { actsForProvider } from "../market/catalog";
import { adjustInventoryInTx, getMerchantOffer, MAX_STOCK_QTY } from "./catalog_engine";

export const PROPOSAL_SCHEMA = "isymarket.inventory-proposal/v1";
export const RECEIPT_SCHEMA = "isymarket.inventory-receipt/v1";
export const PROPOSAL_TTL_S = 24 * 3600;
export const MAX_PENDING_PROPOSALS = 50;
const MAX_NOTE = 280;
const REASONS = ["RESTOCK", "ADJUSTMENT"] as const;
type Reason = (typeof REASONS)[number];

type Row = {
  id: string; site_id: string; offer_id: string; sku: string; delta: number; reason: Reason; note: string;
  expected_stock: number; expected_revision: number; proposed_stock: number; params_hash: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED"; proposed_by: string; proposed_token_id: string; proposed_kind: string;
  created_at: string; expires_at: string; decided_by: string | null; decided_at: string | null;
  movement_id: string | null; receipt: string | null; receipt_hash: string | null;
};

function ownSite(db: DB, p: Principal, siteId: string) {
  const site = db.query("SELECT id, provider_id FROM sites WHERE id = ?").get(siteId) as { id: string; provider_id: string } | null;
  if (!site || !actsForProvider(db, p, site.provider_id)) throw notFound("site not found");
  return site;
}

/** The exact parameters a human approves. Every field that changes the outcome is here. */
export function proposalParams(r: Pick<Row, "id" | "site_id" | "offer_id" | "sku" | "delta" | "reason" | "note" | "expected_stock" | "expected_revision" | "proposed_stock" | "proposed_by" | "created_at" | "expires_at">) {
  return {
    schema: PROPOSAL_SCHEMA,
    proposal_id: r.id,
    site_id: r.site_id,
    offer_id: r.offer_id,
    sku: r.sku,
    delta: r.delta,
    reason: r.reason,
    note: r.note,
    expected_stock: r.expected_stock,
    expected_revision: r.expected_revision,
    proposed_stock: r.proposed_stock,
    proposed_by: r.proposed_by,
    created_at: r.created_at,
    expires_at: r.expires_at,
  };
}
export const hashParams = (params: ReturnType<typeof proposalParams>) => sha256Hex(canonical(params));

type Current = { stock_qty: number; revision: number } | null;

function present(r: Row, current?: Current) {
  const expired = r.status === "PENDING" && Date.parse(r.expires_at) <= Date.now();
  // What the merchant sees next to what the proposer saw. Informative only: params_hash never covers
  // it, and approval re-checks stock and revision inside the transaction anyway.
  const live = r.status === "PENDING" && !expired && current
    ? { current_stock: current.stock_qty, current_revision: current.revision, stale: current.revision !== r.expected_revision || current.stock_qty !== r.expected_stock }
    : {};
  return {
    ...live,
    ...proposalParams(r),
    params_hash: r.params_hash,
    status: expired ? "EXPIRED" : r.status,
    proposed_kind: r.proposed_kind,
    requires_human_approval: r.status === "PENDING" && !expired,
    decided_by: r.decided_by,
    decided_at: r.decided_at,
    movement_id: r.movement_id,
    receipt_hash: r.receipt_hash,
  };
}

function cleanNote(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw invalid("note must be a string");
  // Text only: drop control characters, keep the merchant-visible content as data.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (s.length > MAX_NOTE) throw invalid(`note is limited to ${MAX_NOTE} characters`);
  return s;
}

export function proposeInventoryAdjustment(db: DB, p: Principal, siteId: string, body: { sku?: unknown; delta?: unknown; reason?: unknown; note?: unknown }) {
  requireScope(p, "site:write");
  const sku = body.sku, delta = body.delta;
  const reason = (body.reason ?? "ADJUSTMENT") as Reason;
  if (typeof sku !== "string" || !sku || sku.length > 32) throw invalid("invalid sku");
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta as number) > MAX_STOCK_QTY) throw invalid("delta must be a non-zero integer");
  if (!REASONS.includes(reason)) throw invalid("reason must be RESTOCK or ADJUSTMENT");
  const note = cleanNote(body.note);

  return db.transaction(() => {
    ownSite(db, p, siteId);
    const offer = getMerchantOffer(db, p, siteId, sku);
    if (!offer.track_inventory) throw conflict("inventory tracking is not enabled", "INVENTORY_NOT_TRACKED");
    const proposedStock = offer.stock_qty + (delta as number);
    if (proposedStock < 0 || proposedStock > MAX_STOCK_QTY) throw invalid("proposed stock is outside the allowed range");
    const pending = db.query("SELECT COUNT(*) AS n FROM inventory_adjustment_proposals WHERE site_id = ? AND status = 'PENDING' AND expires_at > ?").get(siteId, nowIso()) as { n: number };
    if (pending.n >= MAX_PENDING_PROPOSALS) throw conflict("too many pending inventory proposals; decide some first", "TOO_MANY_PENDING");

    const now = new Date();
    const row: Row = {
      id: newId("iap"), site_id: siteId, offer_id: offer.id, sku: offer.sku, delta: delta as number, reason, note,
      expected_stock: offer.stock_qty, expected_revision: offer.revision, proposed_stock: proposedStock, params_hash: "",
      status: "PENDING", proposed_by: p.userId, proposed_token_id: p.tokenId, proposed_kind: p.agentProviderId ? "agent" : p.kind,
      created_at: now.toISOString(), expires_at: new Date(now.getTime() + PROPOSAL_TTL_S * 1000).toISOString(),
      decided_by: null, decided_at: null, movement_id: null, receipt: null, receipt_hash: null,
    };
    row.params_hash = hashParams(proposalParams(row));
    db.query(
      `INSERT INTO inventory_adjustment_proposals
         (id, site_id, offer_id, sku, delta, reason, note, expected_stock, expected_revision, proposed_stock, params_hash,
          status, proposed_by, proposed_token_id, proposed_kind, created_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(row.id, row.site_id, row.offer_id, row.sku, row.delta, row.reason, row.note, row.expected_stock, row.expected_revision,
      row.proposed_stock, row.params_hash, row.status, row.proposed_by, row.proposed_token_id, row.proposed_kind, row.created_at, row.expires_at);
    appendEvent(db, { actor: p.userId, type: "inventory.adjustment_proposed", entity: "inventory_proposal", entityId: row.id, data: { site_id: siteId, sku: row.sku, delta: row.delta, params_hash: row.params_hash, proposed_kind: row.proposed_kind } });
    return { ...present(row), persisted: true, executed: false };
  }).immediate();
}

function loadProposal(db: DB, p: Principal, siteId: string, proposalId: string): Row {
  ownSite(db, p, siteId);
  const row = db.query("SELECT * FROM inventory_adjustment_proposals WHERE id = ? AND site_id = ?").get(proposalId, siteId) as Row | null;
  if (!row) throw notFound("proposal not found");
  return row;
}

export function getInventoryProposal(db: DB, p: Principal, siteId: string, proposalId: string) {
  requireScope(p, "site:read");
  const row = loadProposal(db, p, siteId, proposalId);
  return present(row, currentOf(db, row));
}

function currentOf(db: DB, r: Row): Current {
  return db.query("SELECT stock_qty, revision FROM merchant_offers WHERE id = ? AND site_id = ?").get(r.offer_id, r.site_id) as Current;
}

export function listInventoryProposals(db: DB, p: Principal, siteId: string, opts: { status?: string; limit?: number } = {}) {
  requireScope(p, "site:read");
  ownSite(db, p, siteId);
  const limit = Math.min(Math.max(Number.isInteger(opts.limit) ? (opts.limit as number) : 50, 1), 200);
  const status = opts.status;
  if (status !== undefined && !["PENDING", "APPROVED", "REJECTED", "EXPIRED"].includes(status)) throw invalid("invalid status");
  const rows = db.query("SELECT * FROM inventory_adjustment_proposals WHERE site_id = ? ORDER BY created_at DESC, id DESC LIMIT ?").all(siteId, 500) as Row[];
  const items = rows.map((r) => present(r, currentOf(db, r))).filter((r) => !status || r.status === status).slice(0, limit);
  return { site_id: siteId, proposals: items };
}

const requireHuman = (p: Principal) => {
  if (p.kind !== "human" || p.agentProviderId) throw new MarketError(403, "HUMAN_APPROVAL_REQUIRED", "only a human merchant decides inventory proposals");
};

/**
 * Human decision on a proposal. `params_hash` must be the hash the human reviewed.
 * APPROVE executes exactly once and returns a verifiable receipt; repeating the same approval replays it.
 */
export function decideInventoryProposal(db: DB, p: Principal, siteId: string, proposalId: string, body: { decision?: unknown; params_hash?: unknown }) {
  requireScope(p, "site:write");
  requireHuman(p);
  const decision = body.decision;
  if (decision !== "APPROVE" && decision !== "REJECT") throw invalid("decision must be APPROVE or REJECT");
  if (typeof body.params_hash !== "string" || !/^[0-9a-f]{64}$/.test(body.params_hash)) throw invalid("params_hash is required");
  const seen = body.params_hash;

  const out = db.transaction(() => {
    const row = loadProposal(db, p, siteId, proposalId);
    const recomputed = hashParams(proposalParams(row));
    if (recomputed !== row.params_hash) throw conflict("stored proposal does not match its hash", "PROPOSAL_TAMPERED");
    if (seen !== row.params_hash) throw conflict("the reviewed parameters are not this proposal's parameters", "PARAMS_MISMATCH");

    if (row.status === "APPROVED" && decision === "APPROVE") return { kind: "ok" as const, value: { proposal: present(row), receipt: JSON.parse(row.receipt!), receipt_hash: row.receipt_hash, replayed: true } };
    if (row.status !== "PENDING") throw conflict(`proposal already ${row.status}`, "PROPOSAL_DECIDED");

    const now = nowIso();
    if (Date.parse(row.expires_at) <= Date.now()) {
      db.query("UPDATE inventory_adjustment_proposals SET status = 'EXPIRED', decided_at = ? WHERE id = ?").run(now, row.id);
      appendEvent(db, { actor: p.userId, type: "inventory.adjustment_expired", entity: "inventory_proposal", entityId: row.id, data: { site_id: siteId, params_hash: row.params_hash } });
      return { kind: "expired" as const };
    }

    if (decision === "REJECT") {
      db.query("UPDATE inventory_adjustment_proposals SET status = 'REJECTED', decided_by = ?, decided_at = ? WHERE id = ?").run(p.userId, now, row.id);
      appendEvent(db, { actor: p.userId, type: "inventory.adjustment_rejected", entity: "inventory_proposal", entityId: row.id, data: { site_id: siteId, params_hash: row.params_hash } });
      return { kind: "ok" as const, value: { proposal: present({ ...row, status: "REJECTED", decided_by: p.userId, decided_at: now }), replayed: false } };
    }

    const { movement } = adjustInventoryInTx(db, p, siteId, {
      sku: row.sku, delta: row.delta, reason: row.reason, ref_id: row.id, idempotency_key: `iap:${row.id}`,
      expected_stock: row.expected_stock, expected_revision: row.expected_revision,
    }) as { movement: { id: string; balance_after: number; delta: number } };
    const receipt = {
      schema: RECEIPT_SCHEMA,
      proposal_id: row.id,
      params_hash: row.params_hash,
      site_id: siteId,
      sku: row.sku,
      delta: row.delta,
      reason: row.reason,
      balance_before: movement.balance_after - movement.delta,
      balance_after: movement.balance_after,
      movement_id: movement.id,
      proposed_by: row.proposed_by,
      proposed_kind: row.proposed_kind,
      approved_by: p.userId,
      approved_at: now,
    };
    const receiptJson = canonical(receipt);
    const receiptHash = sha256Hex(receiptJson);
    db.query("UPDATE inventory_adjustment_proposals SET status = 'APPROVED', decided_by = ?, decided_at = ?, movement_id = ?, receipt = ?, receipt_hash = ? WHERE id = ?")
      .run(p.userId, now, movement.id, receiptJson, receiptHash, row.id);
    appendEvent(db, { actor: p.userId, type: "inventory.adjustment_approved", entity: "inventory_proposal", entityId: row.id, data: { site_id: siteId, params_hash: row.params_hash, movement_id: movement.id, receipt_hash: receiptHash } });
    const decided = db.query("SELECT * FROM inventory_adjustment_proposals WHERE id = ?").get(row.id) as Row;
    return { kind: "ok" as const, value: { proposal: present(decided), receipt, receipt_hash: receiptHash, replayed: false } };
  }).immediate();

  if (out.kind === "expired") throw conflict("proposal expired; ask for a new one", "PROPOSAL_EXPIRED");
  return out.value;
}

/** Recompute an approved proposal's receipt hash and cross-check it against the append-only movement. */
export function verifyInventoryReceipt(db: DB, p: Principal, siteId: string, proposalId: string) {
  requireScope(p, "site:read");
  const row = loadProposal(db, p, siteId, proposalId);
  if (row.status !== "APPROVED" || !row.receipt || !row.receipt_hash) throw conflict("proposal has no receipt", "NO_RECEIPT");
  const receipt = JSON.parse(row.receipt);
  const mv = db.query("SELECT id, sku, delta, balance_after, idempotency_key, actor FROM inventory_movements WHERE id = ? AND site_id = ?").get(row.movement_id, siteId) as
    { id: string; sku: string; delta: number; balance_after: number; idempotency_key: string; actor: string } | null;
  const checks = {
    receipt_hash: sha256Hex(canonical(receipt)) === row.receipt_hash,
    params_hash: hashParams(proposalParams(row)) === row.params_hash && receipt.params_hash === row.params_hash,
    movement: !!mv && mv.idempotency_key === `iap:${row.id}` && mv.sku === receipt.sku && mv.delta === receipt.delta && mv.balance_after === receipt.balance_after && mv.actor === receipt.approved_by,
  };
  return { receipt, receipt_hash: row.receipt_hash, checks, verified: checks.receipt_hash && checks.params_hash && checks.movement };
}

/**
 * Mark PENDING proposals past their expiry as EXPIRED (actor "system"). Reads already report them as
 * EXPIRED; this makes the stored state and the audit trail agree. Safe to run repeatedly.
 */
export function expireDueProposals(db: DB, now: Date = new Date(), max = 500): number {
  return db.transaction(() => {
    const at = now.toISOString();
    const rows = db.query("SELECT id, site_id, params_hash FROM inventory_adjustment_proposals WHERE status = 'PENDING' AND expires_at <= ? ORDER BY expires_at LIMIT ?").all(at, max) as Array<{ id: string; site_id: string; params_hash: string }>;
    for (const r of rows) {
      db.query("UPDATE inventory_adjustment_proposals SET status = 'EXPIRED', decided_at = ? WHERE id = ? AND status = 'PENDING'").run(at, r.id);
      appendEvent(db, { actor: "system", type: "inventory.adjustment_expired", entity: "inventory_proposal", entityId: r.id, data: { site_id: r.site_id, params_hash: r.params_hash } });
    }
    return rows.length;
  }).immediate();
}

import type { DB } from "../core/db";
import { canonical, sha256Hex } from "../core/util";
import { isValidClabe, normalizeClabe } from "./clabe";
import type { PeyBankAccount } from "./pey_client";

export type PayoutMode = "off" | "fixture" | "live";

export interface VerifiedPayoutIdentity {
  legalName: string;
  taxId: string;
  entity: "BUSINESS" | "PERSON";
  clabeSha256: string;
}

export interface PayoutPolicyConfig {
  mode: PayoutMode;
  accountOwnerHandle: string | null;
  platformAuthorized: boolean;
  /** Platform-operator-controlled KYC, keyed by provider id. Full CLABEs become hashes at startup. */
  payoutKyc?: Readonly<Record<string, VerifiedPayoutIdentity>>;
}

export interface PayoutEligibility {
  eligible: boolean;
  route: "OWN_ACCOUNT" | "PLATFORM_5_4" | "NONE";
  bankAccountId?: string;
  reason?: string;
}

function normalizeLegalName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
}

function normalizeTaxId(value: string): string {
  return value.normalize("NFKC").replace(/[\s-]+/g, "").toUpperCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Parse platform-operator-controlled provider KYC without retaining full CLABEs in application state. */
export function parseProviderPayoutKyc(raw: string | undefined): Readonly<Record<string, VerifiedPayoutIdentity>> {
  if (!raw?.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("PEY_PROVIDER_KYC_JSON must be valid JSON");
  }
  if (!isRecord(parsed)) throw new Error("PEY_PROVIDER_KYC_JSON must be an object keyed by provider id");

  const result: Record<string, VerifiedPayoutIdentity> = {};
  for (const [providerId, value] of Object.entries(parsed)) {
    if (!/^prv_[0-9a-z]{4,60}$/.test(providerId) || !isRecord(value)) {
      throw new Error(`invalid payout KYC entry for ${providerId}`);
    }
    const legalName = typeof value.legal_name === "string" ? normalizeLegalName(value.legal_name) : "";
    const taxId = typeof value.tax_id === "string" ? normalizeTaxId(value.tax_id) : "";
    const entity = value.entity === "BUSINESS" || value.entity === "PERSON" ? value.entity : null;
    const clabe = typeof value.clabe === "string" ? normalizeClabe(value.clabe) : "";
    if (!legalName || !entity || !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(taxId) || !isValidClabe(clabe)) {
      throw new Error(`invalid legal_name, tax_id, entity or clabe in payout KYC entry for ${providerId}`);
    }
    if ((entity === "BUSINESS" && taxId.length !== 12) || (entity === "PERSON" && taxId.length !== 13)) {
      throw new Error(`payout KYC entity and tax_id disagree for ${providerId}`);
    }
    result[providerId] = { legalName, taxId, entity, clabeSha256: sha256Hex(clabe) };
  }
  return result;
}

export function payoutKycForProvider(cfg: PayoutPolicyConfig, providerId: string): VerifiedPayoutIdentity | null {
  return cfg.payoutKyc?.[providerId] ?? null;
}

/** Hash proving that one exact Pey account was matched to the operator's current provider KYC. */
export function payoutOwnershipProof(providerId: string, bankAccountId: string, kyc: VerifiedPayoutIdentity): string {
  return sha256Hex(canonical({
    schema: "isymarket.payout-ownership/v1",
    provider_id: providerId,
    pey_bank_account_id: bankAccountId,
    legal_name: kyc.legalName,
    tax_id: kyc.taxId,
    entity: kyc.entity,
    clabe_sha256: kyc.clabeSha256,
  }));
}

/** Return a proof only when the authoritative Pey lookup exactly matches platform-operator KYC. */
export function provePayoutOwnership(
  cfg: PayoutPolicyConfig,
  providerId: string,
  expectedBankAccountId: string,
  remote: PeyBankAccount,
): string | null {
  if (cfg.mode !== "live" || remote.id !== expectedBankAccountId || remote.codiStatus !== "ACTIVE") return null;
  const kyc = payoutKycForProvider(cfg, providerId);
  if (!kyc || !remote.name || !remote.taxId || !remote.entity || !remote.clabe) return null;
  const clabe = normalizeClabe(remote.clabe);
  if (!isValidClabe(clabe)) return null;
  if (
    normalizeLegalName(remote.name) !== kyc.legalName
    || normalizeTaxId(remote.taxId) !== kyc.taxId
    || remote.entity !== kyc.entity
    || sha256Hex(clabe) !== kyc.clabeSha256
  ) return null;
  return payoutOwnershipProof(providerId, remote.id, kyc);
}

/** Shared authorization boundary for contract, store and adapter payout selection. */
export function resolvePayoutEligibility(
  db: DB,
  cfg: PayoutPolicyConfig,
  beneficiaryUserId: string,
  providerId: string,
): PayoutEligibility {
  const owner = cfg.accountOwnerHandle
    ? (db.query("SELECT id FROM users WHERE handle = ?").get(cfg.accountOwnerHandle.toLowerCase()) as { id: string } | null)
    : null;
  if (owner?.id === beneficiaryUserId) return { eligible: true, route: "OWN_ACCOUNT" };

  if (!cfg.platformAuthorized) {
    return {
      eligible: false,
      route: "NONE",
      reason: "pey API terms (§3.3) forbid charging in favour of third-party accounts without written §5.4 authorisation",
    };
  }

  const acct = db
    .query("SELECT pey_bank_account_id, codi_status, owner_verified, ownership_proof FROM payout_accounts WHERE provider_id = ?")
    .get(providerId) as {
      pey_bank_account_id: string;
      codi_status: string;
      owner_verified: number;
      ownership_proof: string | null;
    } | null;
  if (acct && acct.codi_status === "ACTIVE" && acct.owner_verified === 1) {
    // Fixtures never move money and intentionally model the platform route without real KYC.
    if (cfg.mode === "fixture") {
      return { eligible: true, route: "PLATFORM_5_4", bankAccountId: acct.pey_bank_account_id };
    }
    const kyc = payoutKycForProvider(cfg, providerId);
    if (
      cfg.mode === "live"
      && kyc
      && acct.ownership_proof === payoutOwnershipProof(providerId, acct.pey_bank_account_id, kyc)
    ) {
      return { eligible: true, route: "PLATFORM_5_4", bankAccountId: acct.pey_bank_account_id };
    }
  }
  return {
    eligible: false,
    route: "NONE",
    reason: "the provider has no ACTIVE Pey account bound to platform-verified legal name, RFC, entity and CLABE",
  };
}

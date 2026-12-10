import type { StyleOption } from "./facil_logic.js";
import type { Category, Subcategory } from "./taxonomy.js";

export interface WizardOption {
  id: string;
  label: string;
}

export interface WizardQuestion {
  id: string;
  title: string;
  help: string;
  kind: "what" | "name" | "delivery" | "multi" | "single";
  placeholder?: string;
  magic?: string;
  options?: WizardOption[];
  required: boolean;
}

export interface WizardEntry {
  title: string;
  lead: string;
  note: string;
  cta: string;
  again: string;
  resume: string;
}

export interface WizardAnswers {
  what?: string;
  name?: string;
  place?: string;
  delivery?: string;
  customers?: string[];
  payments?: string[];
  goals?: string[];
  focus?: string;
}

export interface CategoryOverride {
  categoryId: string;
  subcategoryId?: string | null;
}

export interface ProposalSummaryRow {
  k: string;
  v?: string;
  lines?: string[];
}

export interface ProposalDraft {
  presetId: string;
  name: string;
  tagline: string;
  about: string;
  theme: string;
  accent: string;
  buttonSize: string;
  promoBanner: string;
  logo_url: string;
  cover_url: string;
  contact: { whatsapp: string; address: string; hours: string; email: string };
  faq: Array<{ q: string; a: string }>;
  products: Array<{
    name: string;
    price_cents: number;
    category: string;
    description: string;
    variants: Array<{ label: string; options: string[] }>;
    shippable: boolean;
    active?: boolean;
  }>;
}

export interface Proposal {
  draft: ProposalDraft;
  summary: ProposalSummaryRow[];
  style: StyleOption;
  category: Category | null;
  subcategory: Subcategory | null;
}

export declare const WIZARD_ENTRY: WizardEntry;
export declare const WIZARD_QUESTIONS: WizardQuestion[];
export declare const BREATH_AFTER: number;
export declare const BREATH_LINES: string[];
export declare const BREATH_CTA: string;
export declare const BREATH_VOICE: string;
export declare const CLOSING: string;
export declare const PROPOSAL_TITLE: string;
export declare const PROPOSAL_NOTE: string;
export declare const CREATE_CTA: string;
export declare const RETRY_CTA: string;
export declare const CREATE_ERROR: string;
export declare const UNRECOGNIZED: string;
export declare const PROHIBITED_REPLY: string;
export declare const MIN_CHARS_REPLY: string;
export declare function nameProposals(answers: WizardAnswers): string[];
export declare function wizardSuggestions(text: string): Array<{
  categoryId: string;
  categoryLabel: string;
  subcategoryId: string | null;
  subcategoryLabel: string | null;
  label: string;
}>;
export declare function buildProposal(answers: WizardAnswers, override?: CategoryOverride | null): Proposal;

export interface CreateAccount { handle: string; name: string; token: string; providerId: string }
export interface CreateAttempt {
  v: 1; id: string;
  user: { handle: string; name: string; token: string } | null;
  account: CreateAccount | null;
  slug: string | null; siteId: string | null; productsKey: string | null; patched: boolean;
}
export interface CreateDeps {
  api(method: string, path: string, body: unknown, token: string, idempotencyKey?: string): Promise<any>;
  save(attempt: CreateAttempt): void;
  existingAccount: CreateAccount | null;
  signup: boolean;
  createUser(): Promise<{ handle: string; name: string; token: string }>;
  provider: { display_name: string; kind: string; capabilities: string[] };
  makeSlug(): string;
  spec: Record<string, unknown>;
  products: unknown[];
  patch?(siteId: string, token: string): Promise<void>;
}
export function shortHash(value: unknown): string;
export function newCreateAttempt(id: string): CreateAttempt;
export function runCreateAttempt(attempt: CreateAttempt, deps: CreateDeps): Promise<{ siteId: string | null; slug: string | null; account: CreateAccount | null }>;

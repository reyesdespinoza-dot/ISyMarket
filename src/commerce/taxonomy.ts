// Single source of truth for the 12 shelves. The data lives in src/web/taxonomy.js so the
// browser wizard and the server share exactly the same list; this module gives it types.
export {
  CATEGORIES,
  PROHIBITED_CATEGORIES,
  MAX_LISTING_PRICE_CENTS,
  suggest,
  allCategoryChoices,
  findCategoryByText,
  prohibitedMatch,
} from "../web/taxonomy.js";
import { MarketError } from "../core/util";
import { prohibitedMatch as matchProhibited } from "../web/taxonomy.js";

/** Every string inside a value (spec objects, product rows), depth-bounded. */
function stringsOf(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6) return out;
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsOf(v, out, depth + 1);
  else if (value && typeof value === "object") for (const v of Object.values(value)) stringsOf(v, out, depth + 1);
  return out;
}

/**
 * Server half of the wizard's lock (B3): the same patterns, so a direct POST gets the same answer
 * the wizard gives. 422 PROHIBITED_CATEGORY names the category, never echoes the merchant's text.
 */
export function assertNotProhibited(value: unknown, where: string): void {
  for (const text of stringsOf(value)) {
    const hit = matchProhibited(text);
    if (hit) throw new MarketError(422, "PROHIBITED_CATEGORY", `${where}: ISyMarket no puede publicar este giro (${hit.label})`);
  }
}

export type { Category, Subcategory, Suggestion, ResolvedCategory, ProhibitedCategory } from "../web/taxonomy.js";

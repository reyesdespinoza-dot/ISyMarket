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
export type { Category, Subcategory, Suggestion, ResolvedCategory, ProhibitedCategory } from "../web/taxonomy.js";

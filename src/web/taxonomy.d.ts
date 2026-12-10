export interface Subcategory {
  id: string;
  label: string;
}

export interface Category {
  id: string;
  label: string;
  examples: string[];
  presetId: string | null;
  theme: string;
  accent: string;
  subcategories: Subcategory[];
}

export interface Suggestion {
  categoryId: string;
  categoryLabel: string;
  subcategoryId: string;
  subcategoryLabel: string;
  label: string;
}

export interface ResolvedCategory {
  category: Category;
  subcategory: Subcategory | null;
}

export interface ProhibitedCategory {
  id: string;
  label: string;
  terms: string[];
  /** Regex sources over normalized text (lowercase, no accents/punctuation), word-bounded. */
  patterns: string[];
}

export const MAX_LISTING_PRICE_CENTS: number;
export const CATEGORIES: Category[];
export const PROHIBITED_CATEGORIES: ProhibitedCategory[];
export function suggest(query: string, limit?: number): Suggestion[];
export function allCategoryChoices(): Suggestion[];
export function findCategoryByText(text: string): ResolvedCategory | null;
export function prohibitedMatch(text: string): ProhibitedCategory | null;

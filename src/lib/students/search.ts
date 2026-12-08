/**
 * Accent- and case-insensitive name search for Serbian Latin names.
 * Pure functions, usable on server and client.
 */

const COMBINING_MARKS = /[̀-ͯ]/g;

/**
 * Lowercases and strips diacritics. "đ" has no Unicode decomposition, so it is
 * mapped explicitly; `dj` is the usual way to type it without diacritics.
 */
export function foldText(value: string, dj: "dj" | "d" = "dj"): string {
  return value
    .toLocaleLowerCase("sr-Latn")
    .replace(/đ/g, dj)
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Collapses runs of whitespace and trims. */
export function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Builds the searchable forms of a full name. Both spellings of "đ" are kept
 * so that "Djordje" and "Dordje" both find "Đorđe".
 */
export function nameHaystacks(firstName: string, lastName: string): string[] {
  const full = `${firstName} ${lastName}`;
  const withDj = foldText(full, "dj");
  const withD = foldText(full, "d");
  return withDj === withD ? [withDj] : [withDj, withD];
}

/** Splits a query into folded tokens. Empty query yields no tokens. */
export function queryTokens(query: string): string[] {
  const folded = foldText(query);
  return folded ? folded.split(" ") : [];
}

/**
 * Every token must appear in the name, in any order, so "Luka Nik",
 * "Nikolić Luka" and "nikolic" all match "Luka Nikolić".
 */
export function matchesTokens(haystacks: string[], tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  return haystacks.some((hay) => tokens.every((token) => hay.includes(token)));
}

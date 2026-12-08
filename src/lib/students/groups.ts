/**
 * Groups from column G. A cell may hold several groups, with or without
 * spaces ("N1 N5", "S4 N5", "N11N2", "N4K9"), so each code is recognised
 * separately and matched as a whole (S1 never matches S10).
 * Pure and Intl-free: server and browser produce identical results.
 */

/** "S1", "N11", "K9", "K". Letters (incl. Serbian Latin) followed by optional digits, or bare digits. */
const GROUP_CODE = /[A-ZČĆŠŽĐ]+\d*|\d+/g;

/** Unique group codes in the order they appear in the cell, upper-cased. */
export function parseGroups(raw: string): string[] {
  const codes = raw.toUpperCase().match(GROUP_CODE) ?? [];
  return [...new Set(codes)];
}

/** Tier: S1–S12 first, then N1–N12, then all other groups. */
function tier(code: string): { tier: number; n: number } {
  const match = /^([SN])(\d+)$/.exec(code);
  if (match) {
    const n = Number(match[2]);
    if (n >= 1 && n <= 12) return { tier: match[1] === "S" ? 0 : 1, n };
  }
  return { tier: 2, n: 0 };
}

/** Natural order for the remaining groups: K2 before K10, K before K2. */
function naturalCompare(a: string, b: string): number {
  const chunks = (s: string) => s.match(/\d+|\D+/g) ?? [];
  const ca = chunks(a);
  const cb = chunks(b);
  for (let i = 0; i < Math.min(ca.length, cb.length); i++) {
    const x = ca[i];
    const y = cb[i];
    if (x === y) continue;
    const xNum = /^\d/.test(x);
    const yNum = /^\d/.test(y);
    if (xNum && yNum) return Number(x) - Number(y) || x.length - y.length;
    if (xNum !== yNum) return xNum ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return ca.length - cb.length;
}

/** S1…S12, N1…N12, then the rest in natural order. */
export function compareGroups(a: string, b: string): number {
  const ta = tier(a);
  const tb = tier(b);
  if (ta.tier !== tb.tier) return ta.tier - tb.tier;
  if (ta.tier < 2) return ta.n - tb.n;
  return naturalCompare(a, b);
}

export function sortGroups(groups: Iterable<string>): string[] {
  return [...new Set(groups)].sort(compareGroups);
}

/**
 * Sort position of a student: their first group in group order. With a
 * filter, only the selected groups count. No (matching) group sorts last.
 */
export function groupRank(groups: string[], rankOf: Map<string, number>, selected?: ReadonlySet<string>): number {
  let best = Number.POSITIVE_INFINITY;
  for (const g of groups) {
    if (selected && selected.size > 0 && !selected.has(g)) continue;
    const r = rankOf.get(g);
    if (r !== undefined && r < best) best = r;
  }
  return best;
}

/** Class times ("Termin"); each covers a fixed range of groups. */
export interface Term {
  key: string;
  label: string;
  range: string;
  groups: ReadonlySet<string>;
}

const span = (prefix: string, from: number, to: number) =>
  new Set(Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`));

export const TERMS: readonly Term[] = [
  { key: "subota-pre", label: "Subota pre podne", range: "S1–S6", groups: span("S", 1, 6) },
  { key: "subota-posle", label: "Subota posle podne", range: "S7–S12", groups: span("S", 7, 12) },
  { key: "nedelja-pre", label: "Nedelja pre podne", range: "N1–N6", groups: span("N", 1, 6) },
  { key: "nedelja-posle", label: "Nedelja posle podne", range: "N7–N12", groups: span("N", 7, 12) },
];

/**
 * Groups that pass the combined filter, or null when nothing is selected.
 * A group passes if it belongs to one of the selected terms (when any) AND is
 * one of the selected groups (when any). A student is shown if at least one
 * of their groups passes; e.g. a student in S2 and N8 matches
 * "Subota pre podne" through S2, but not "Subota pre podne" + group N8.
 */
export function passingGroups(
  allGroups: Iterable<string>,
  selectedGroups: ReadonlySet<string>,
  selectedTerms: ReadonlySet<string>,
): Set<string> | null {
  if (selectedGroups.size === 0 && selectedTerms.size === 0) return null;
  const terms = TERMS.filter((t) => selectedTerms.has(t.key));
  const passing = new Set<string>();
  for (const g of allGroups) {
    const termOk = terms.length === 0 || terms.some((t) => t.groups.has(g));
    const groupOk = selectedGroups.size === 0 || selectedGroups.has(g);
    if (termOk && groupOk) passing.add(g);
  }
  return passing;
}

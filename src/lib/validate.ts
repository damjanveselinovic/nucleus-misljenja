/** Input guards for Server Actions (every action input is untrusted). */
import { CATEGORIES, type CategoryKey } from "./students/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_KEYS = new Set<string>(CATEGORIES.map((c) => c.key));

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Non-empty string of at most `max` characters. */
export function isShortString(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

export function isCategory(value: unknown): value is CategoryKey {
  return typeof value === "string" && CATEGORY_KEYS.has(value);
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

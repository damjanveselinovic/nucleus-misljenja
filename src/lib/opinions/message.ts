/** Parent message (e.g. for Viber) built from a student's latest opinions. */
import type { CategoryKey } from "../students/types";
import { normalizeBody } from "./types";

/** Fixed order and titles. Combined uses only "Kombinovani", without the subject. */
export const MESSAGE_SECTIONS: readonly { category: CategoryKey; title: string }[] = [
  { category: "matematika", title: "Matematika" },
  { category: "srpski", title: "Srpski" },
  { category: "kombinovani", title: "Kombinovani" },
];

export interface MessageSection {
  category: CategoryKey;
  title: string;
  body: string;
}

/** Filled sections in fixed order; empty opinions are skipped. */
export function messageSections(bodies: Partial<Record<CategoryKey, string>>): MessageSection[] {
  return MESSAGE_SECTIONS.flatMap(({ category, title }) => {
    const body = normalizeBody(bodies[category] ?? "");
    return body ? [{ category, title, body }] : [];
  });
}

/**
 * Plain text: title on its own line, the opinion below it (line breaks kept),
 * a blank line between sections. No IDs, groups or timestamps.
 */
export function parentMessage(sections: MessageSection[]): string {
  return sections.map((s) => `${s.title}\n${s.body}`).join("\n\n");
}

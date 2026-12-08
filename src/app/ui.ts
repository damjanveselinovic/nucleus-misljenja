/**
 * Shared visual language: light theme, white background, light grey surfaces
 * and borders, dark text, neutral (black/grey) buttons. No blue accents.
 * Colour is reserved for status (saved, unsaved, error, conflict, open report).
 */

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2";

const BUTTON_BASE = `inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

export const BUTTON = {
  /** Main action (Sačuvaj, Uđi, Pošalji prijavu, Preuzmi tabelu, Kopiraj). */
  primary: `${BUTTON_BASE} h-9 border border-zinc-900 bg-zinc-900 px-3.5 text-white hover:border-zinc-700 hover:bg-zinc-700`,
  /** Secondary action (Izmeni, Istorija, Otkaži, Odjavi se). */
  secondary: `${BUTTON_BASE} h-9 border border-zinc-300 bg-white px-3.5 text-zinc-900 hover:border-zinc-400 hover:bg-zinc-100`,
  /** Low-emphasis action inside a list row (Prijavi višak). */
  quiet: `${BUTTON_BASE} h-8 border border-transparent px-2.5 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900`,
  /** Larger touch target for the login screen. */
  large: `${BUTTON_BASE} h-12 w-full border border-zinc-900 bg-zinc-900 px-4 text-base text-white hover:bg-zinc-700`,
} as const;

export const INPUT = `h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-base text-zinc-900 placeholder:text-zinc-400 hover:border-zinc-400 focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 outline-none disabled:bg-zinc-50 disabled:text-zinc-500`;

export const TEXTAREA = `w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-base leading-relaxed text-zinc-900 placeholder:text-zinc-400 hover:border-zinc-400 focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 outline-none disabled:bg-zinc-50`;

export const LABEL = "text-sm font-medium text-zinc-800";

export const HINT = "text-xs text-zinc-500";

/** Small neutral chip, e.g. "Grupa N1". */
export const CHIP = "inline-flex items-center rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-700";

/** Category chip: outlined, so it reads differently from the group chip. */
export const CATEGORY_CHIP = "inline-flex items-center rounded border border-zinc-400 bg-white px-1.5 py-0.5 text-xs font-semibold text-zinc-900";

/** Status colours: clearly readable on white. */
export const TONE = {
  ok: "text-emerald-700",
  warn: "text-amber-700",
  error: "text-red-700",
  muted: "text-zinc-500",
  busy: "text-zinc-700",
} as const;

export const ALERT = {
  error: "rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800",
  warn: "rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900",
  ok: "rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900",
  info: "rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-700",
} as const;

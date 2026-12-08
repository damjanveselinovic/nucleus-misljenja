import "server-only";

/** The period teachers are currently writing opinions for. */
export const ACTIVE_PERIOD = "2026-12";

const PERIOD_LABELS: Record<string, string> = {
  "2026-12": "decembar 2026",
};

const EXPORT_FILE_NAMES: Record<string, string> = {
  "2026-12": "Misljenja_dec_2026_popunjeno.xlsx",
};

/** Download name for the filled workbook (ASCII only, safe in headers). */
export function exportFileName(periodId: string): string {
  return EXPORT_FILE_NAMES[periodId] ?? `Misljenja_${periodId}_popunjeno.xlsx`;
}

const PERIOD_PATTERN =/^[a-z0-9][a-z0-9-]{0,39}$/;

export interface OpinionPeriod {
  id: string;
  label: string;
  /** True when OPINION_PERIOD overrides the active period (test data). */
  isOverride: boolean;
}

/**
 * The period to read and write. `OPINION_PERIOD` (server env) may point the
 * app at a separate period, e.g. for trying things out without touching the
 * real opinions of the active period.
 */
export function getOpinionPeriod(): OpinionPeriod {
  const override = process.env.OPINION_PERIOD?.trim();
  if (override && override !== ACTIVE_PERIOD) {
    if (!PERIOD_PATTERN.test(override)) {
      throw new Error("OPINION_PERIOD sme da sadrži samo mala slova, cifre i crtice.");
    }
    return { id: override, label: PERIOD_LABELS[override] ?? override, isOverride: true };
  }
  return { id: ACTIVE_PERIOD, label: PERIOD_LABELS[ACTIVE_PERIOD], isOverride: false };
}

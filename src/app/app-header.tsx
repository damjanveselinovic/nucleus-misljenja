"use client";

import { useTransition, type ReactNode } from "react";
import { logoutAction } from "./auth-actions";
import { Logo } from "./logo";
import { BUTTON } from "./ui";

export type Role = "teacher" | "admin";

const ROLE_LABEL: Record<Role, string> = { teacher: "Nastavnik", admin: "Administrator" };

/** "decembar 2026" -> "Decembar 2026"; the label itself comes from the period config. */
function capitalize(label: string): string {
  return label ? label[0].toLocaleUpperCase("sr-Latn") + label.slice(1) : label;
}

/**
 * Header after sign-in. Left: logo, "Mišljenja za učenike", period.
 * Right: an optional tool (admin "Prijave spiska") next to a vertical stack:
 * optional primary action (admin "Preuzmi tabelu"), "Odjavi se", role label.
 */
export function AppHeader({
  role,
  periodLabel,
  isTestPeriod,
  sideTool,
  primaryAction,
  confirmLogout,
}: {
  role: Role;
  periodLabel: string;
  isTestPeriod: boolean;
  sideTool?: ReactNode;
  primaryAction?: ReactNode;
  /** Return false to cancel logout (e.g. unsaved opinions). */
  confirmLogout?: () => boolean;
}) {
  const [loggingOut, startLogout] = useTransition();

  function logout() {
    if (confirmLogout && !confirmLogout()) return;
    startLogout(async () => {
      try {
        await logoutAction(); // the cookie change re-renders the page as the login screen
      } catch {
        window.alert("Odjava nije uspela. Pokušajte ponovo.");
      }
    });
  }

  return (
    <header className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-4">
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <Logo priority className="h-8 w-auto max-w-full sm:h-10" />
        <h1 className="text-base font-semibold tracking-tight text-zinc-900 sm:text-lg">Mišljenja za učenike</h1>
        <div className="flex flex-wrap items-center gap-1.5">
          <span data-period className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
            {capitalize(periodLabel)}
          </span>
          {isTestPeriod ? (
            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
              Probni period
            </span>
          ) : null}
        </div>
      </div>

      {/* Phone: one column aligned right. Wider screens: side tool next to the stack. */}
      <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-start sm:gap-2">
        {sideTool}
        <div className="flex w-36 flex-col items-stretch gap-1.5 sm:w-40">
          {primaryAction}
          <button type="button" onClick={logout} disabled={loggingOut} className={BUTTON.secondary}>
            {loggingOut ? "Odjava…" : "Odjavi se"}
          </button>
          <span data-role={role} className="text-right text-xs font-medium text-zinc-500">
            {ROLE_LABEL[role]}
          </span>
        </div>
      </div>
    </header>
  );
}

/** Page frame after sign-in: centred column with consistent padding. */
export function AppFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-4 sm:px-6 sm:py-6">{children}</div>;
}

"use client";

import { useEffect, useState } from "react";
import { formatTime } from "@/lib/client-utils";
import { REPORT_KIND_LABELS, countOpen, type RosterReport } from "@/lib/reports/types";
import { CATEGORIES, type CategoryKey } from "@/lib/students/types";
import { BUTTON_SECONDARY, Modal } from "./modal";
import { listReportsAction, resolveReportAction } from "./report-actions";

function without<T>(record: Record<number, T>, id: number): Record<number, T> {
  const next = { ...record };
  delete next[id];
  return next;
}

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<CategoryKey, string>;

/**
 * "Prijave spiska" for the active period. Re-reads the list from the database
 * when opened; resolving keeps the report visible as history.
 */
export function ReportsPanel({
  reports,
  onReportsLoaded,
  onReportUpdated,
  onClose,
}: {
  reports: RosterReport[];
  onReportsLoaded: (reports: RosterReport[]) => void;
  onReportUpdated: (report: RosterReport) => void;
  onClose: () => void;
}) {
  const [refresh, setRefresh] = useState<{ state: "loading" } | { state: "done" } | { state: "failed"; message: string }>({
    state: "loading",
  });
  const [pending, setPending] = useState<Record<number, boolean>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    listReportsAction()
      .catch(() => ({ status: "error" as const, message: "Nema veze sa serverom." }))
      .then((result) => {
        if (!active) return;
        if (result.status === "ok") {
          onReportsLoaded(result.reports);
          setRefresh({ state: "done" });
        } else {
          setRefresh({ state: "failed", message: result.message });
        }
      });
    return () => {
      active = false;
    };
    // Runs once per opening: the parent passes a stable callback.
  }, [onReportsLoaded]);

  async function resolve(report: RosterReport) {
    if (pending[report.id]) return;
    setPending((p) => ({ ...p, [report.id]: true }));
    setErrors((e) => without(e, report.id));
    const result = await resolveReportAction({ id: report.id }).catch(() => ({
      status: "error" as const,
      message: "Nema veze sa serverom.",
    }));
    if (result.status === "ok") onReportUpdated(result.report);
    else setErrors((e) => ({ ...e, [report.id]: result.message }));
    setPending((p) => without(p, report.id));
  }

  const open = countOpen(reports);

  return (
    <Modal
      title="Prijave spiska"
      subtitle={`Otvorenih: ${open} · ukupno: ${reports.length}`}
      onClose={onClose}
      size="lg"
    >
      {refresh.state === "loading" ? <p className="text-sm text-zinc-500">Osvežavanje prijava…</p> : null}
      {refresh.state === "failed" ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {refresh.message} Prikazane su prijave učitane sa stranicom.
        </p>
      ) : null}
      {reports.length === 0 && refresh.state !== "loading" ? (
        <p className="text-zinc-600 dark:text-zinc-400">Nema prijava za ovaj period.</p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {reports.map((r) => {
          const isOpen = r.status === "otvorena";
          return (
            <li
              key={r.id}
              data-report-id={r.id}
              data-status={r.status}
              className={`rounded-lg border px-4 py-3 ${
                isOpen
                  ? "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/40"
                  : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-semibold">
                  {r.firstName} {r.lastName}
                </p>
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    isOpen
                      ? "bg-amber-200 text-amber-950 dark:bg-amber-800 dark:text-amber-50"
                      : "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100"
                  }`}
                >
                  {isOpen ? "Otvorena" : "Rešena"}
                </span>
              </div>
              <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                <strong>{REPORT_KIND_LABELS[r.kind]}</strong> · {CATEGORY_LABEL[r.category]} · nastavnik: {r.teacherName}
                {r.group ? ` · grupa ${r.group}` : ""}
                {r.studentId ? ` · ID ${r.studentId}` : ""}
              </p>
              {r.note ? <p className="mt-2 whitespace-pre-wrap text-sm">{r.note}</p> : null}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-500">
                  Poslato {formatTime(r.createdAt)}
                  {r.resolvedAt ? ` · rešeno ${formatTime(r.resolvedAt)}` : ""}
                </p>
                {isOpen ? (
                  <button
                    type="button"
                    className={`${BUTTON_SECONDARY} h-8 px-3`}
                    disabled={pending[r.id]}
                    onClick={() => resolve(r)}
                  >
                    {pending[r.id] ? "Čuvanje…" : "Označi kao rešeno"}
                  </button>
                ) : null}
              </div>
              {errors[r.id] ? (
                <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">
                  {errors[r.id]}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

"use client";

import { useState } from "react";

export type DownloadState =
  | { state: "idle" }
  | { state: "preparing" }
  | { state: "failed"; message: string; problems: string[] };

const FALLBACK_NAME = "Misljenja_popunjeno.xlsx";

function fileNameFrom(header: string | null): string {
  const match = header?.match(/filename="([^"]+)"/);
  return match?.[1] ?? FALLBACK_NAME;
}

/**
 * Downloads the filled workbook for the whole list (never the filtered view).
 * Uses fetch rather than a plain link so progress and errors can be shown.
 */
export function useTableDownload() {
  const [status, setStatus] = useState<DownloadState>({ state: "idle" });

  async function download() {
    setStatus({ state: "preparing" });
    try {
      const response = await fetch("/api/tabela", { cache: "no-store" });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { message?: string; problems?: string[] } | null;
        setStatus({
          state: "failed",
          message: data?.message ?? `Preuzimanje nije uspelo (greška ${response.status}).`,
          problems: data?.problems ?? [],
        });
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileNameFrom(response.headers.get("Content-Disposition"));
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setStatus({ state: "idle" });
    } catch {
      setStatus({ state: "failed", message: "Preuzimanje nije uspelo: nema veze sa serverom.", problems: [] });
    }
  }

  return { status, download, dismiss: () => setStatus({ state: "idle" }) };
}

export function DownloadTableButton({ status, onClick }: { status: DownloadState; onClick: () => void }) {
  const preparing = status.state === "preparing";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={preparing}
      aria-busy={preparing}
      className="inline-flex h-9 items-center rounded-md border border-sky-700 bg-sky-700 px-3 text-sm font-medium text-white shadow-sm hover:bg-sky-800 disabled:cursor-wait disabled:opacity-70 dark:border-sky-500 dark:bg-sky-600"
    >
      {preparing ? "Priprema tabele…" : "Preuzmi tabelu"}
    </button>
  );
}

export function DownloadErrorAlert({ status, onDismiss }: { status: DownloadState; onDismiss: () => void }) {
  if (status.state !== "failed") return null;
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{status.message}</p>
        <button type="button" onClick={onDismiss} className="shrink-0 underline">
          Zatvori
        </button>
      </div>
      {status.problems.length ? (
        <ul className="mt-2 list-disc pl-5">
          {status.problems.slice(0, 20).map((p) => (
            <li key={p}>{p}</li>
          ))}
          {status.problems.length > 20 ? <li>… i još {status.problems.length - 20}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

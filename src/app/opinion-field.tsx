"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { formatTime } from "@/lib/client-utils";
import { MAX_OPINION_LENGTH, type OpinionVersion, type SavedOpinion } from "@/lib/opinions/types";
import { getOpinionHistoryAction } from "./actions";
import type { OpinionEntry, OpinionRef, OpinionStore } from "./opinion-store";

function versionMeta(o: SavedOpinion | OpinionVersion): string {
  return `verzija ${o.version} · ${o.teacherName} · ${formatTime(o.updatedAt)}`;
}

const BUTTON =
  "inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium transition-colors disabled:opacity-50";
const BUTTON_PRIMARY = `${BUTTON} border-sky-700 bg-sky-700 text-white hover:bg-sky-800 dark:border-sky-500 dark:bg-sky-600 dark:hover:bg-sky-500`;
const BUTTON_SECONDARY = `${BUTTON} border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800`;

function StatusText({ entry }: { entry: OpinionEntry }) {
  const map: Record<OpinionEntry["status"], { text: string; tone: string }> = {
    idle: { text: "Nije uneto", tone: "text-zinc-500" },
    dirty: { text: "Nesačuvane izmene…", tone: "text-amber-700 dark:text-amber-400" },
    saving: { text: "Čuvanje…", tone: "text-sky-700 dark:text-sky-400" },
    saved: {
      text: entry.saved ? `Sačuvano ${formatTime(entry.saved.updatedAt)}` : "Sačuvano",
      tone: "text-emerald-700 dark:text-emerald-400",
    },
    unchanged: { text: "Nema izmena, nova verzija nije napravljena", tone: "text-zinc-600 dark:text-zinc-400" },
    empty: {
      text: entry.saved ? "Prazno polje se ne čuva; sačuvano mišljenje ostaje" : "Prazno polje se ne čuva",
      tone: "text-zinc-600 dark:text-zinc-400",
    },
    error: { text: "Nije sačuvano", tone: "text-red-700 dark:text-red-400" },
    conflict: { text: "Postoji novija verzija", tone: "text-red-700 dark:text-red-400" },
  };
  const { text, tone } = map[entry.status];
  return (
    <span role="status" data-status={entry.status} className={`text-xs font-medium ${tone}`}>
      {text}
    </span>
  );
}

export function OpinionField({
  store,
  opinionRef,
  label,
  teacherKey,
  studentName,
}: {
  store: OpinionStore;
  opinionRef: OpinionRef;
  label: string;
  teacherKey: string;
  studentName: string;
}) {
  const fieldId = useId();
  const entry = useSyncExternalStore(
    store.subscribe,
    () => store.get(opinionRef),
    () => store.get(opinionRef),
  );
  const [history, setHistory] = useState<
    { state: "closed" } | { state: "loading" } | { state: "open"; versions: OpinionVersion[] } | { state: "failed"; message: string }
  >({ state: "closed" });

  async function toggleHistory() {
    if (history.state === "open" || history.state === "failed") {
      setHistory({ state: "closed" });
      return;
    }
    setHistory({ state: "loading" });
    const result = await getOpinionHistoryAction(opinionRef).catch(() => null);
    if (result?.status === "ok") setHistory({ state: "open", versions: result.versions });
    else setHistory({ state: "failed", message: result?.message ?? "Nema veze sa serverom." });
  }

  return (
    <section
      aria-labelledby={`${fieldId}-label`}
      data-opinion={`${opinionRef.studentId}:${opinionRef.category}`}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <label id={`${fieldId}-label`} htmlFor={fieldId} className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          Mišljenje · {label}
        </label>
        <StatusText entry={entry} />
      </div>

      {entry.editing ? (
        <textarea
          id={fieldId}
          value={entry.draft}
          onChange={(e) => store.setDraft(opinionRef, e.target.value, teacherKey)}
          rows={4}
          maxLength={MAX_OPINION_LENGTH}
          placeholder={`Mišljenje za ${studentName}`}
          className="min-h-28 w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base leading-relaxed text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        />
      ) : (
        <div
          id={fieldId}
          className="min-h-16 whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base leading-relaxed text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
        >
          {entry.saved?.body}
        </div>
      )}

      {entry.saved ? <p className="text-xs text-zinc-500">Poslednja: {versionMeta(entry.saved)}</p> : null}

      {entry.status === "error" ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {entry.message ?? "Čuvanje nije uspelo."} Tekst je zadržan u polju.
        </p>
      ) : null}

      {entry.status === "conflict" ? (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          <p className="font-semibold">U međuvremenu je sačuvana novija verzija. Vaš tekst nije sačuvan, ali je zadržan u polju.</p>
          {entry.conflict ? (
            <>
              <p className="mt-2 text-xs">Novija: {versionMeta(entry.conflict)}</p>
              <p className="mt-1 whitespace-pre-wrap rounded border border-red-200 bg-white/70 p-2 text-zinc-900 dark:border-red-900 dark:bg-black/30 dark:text-zinc-100">
                {entry.conflict.body}
              </p>
            </>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BUTTON_PRIMARY} onClick={() => store.keepMine(opinionRef)}>
              Sačuvaj moj tekst kao novu verziju
            </button>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => store.takeTheirs(opinionRef)}>
              Odbaci moj tekst i prikaži noviju
            </button>
          </div>
        </div>
      ) : null}

      {entry.confirmingEdit ? (
        <div role="alertdialog" aria-label="Potvrda izmene" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <p>Izmena će napraviti novu verziju mišljenja. Prethodna verzija ostaje sačuvana u istoriji.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BUTTON_PRIMARY} onClick={() => store.confirmEdit(opinionRef, teacherKey)}>
              Nastavi izmenu
            </button>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => store.cancelEdit(opinionRef)}>
              Otkaži
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {entry.editing ? (
          <button
            type="button"
            className={BUTTON_PRIMARY}
            disabled={entry.status === "saving" || entry.status === "conflict"}
            onClick={() => store.saveNow(opinionRef)}
          >
            {entry.status === "error" ? "Pokušaj ponovo" : "Sačuvaj"}
          </button>
        ) : entry.confirmingEdit ? null : (
          <button type="button" className={BUTTON_SECONDARY} onClick={() => store.requestEdit(opinionRef)}>
            Izmeni
          </button>
        )}
        {entry.saved ? (
          <button type="button" className={BUTTON_SECONDARY} aria-expanded={history.state === "open"} onClick={toggleHistory}>
            {history.state === "open" ? "Sakrij istoriju" : "Istorija"}
          </button>
        ) : null}
      </div>

      {history.state === "loading" ? <p className="text-xs text-zinc-500">Učitavanje istorije…</p> : null}
      {history.state === "failed" ? <p className="text-xs text-red-700 dark:text-red-400">{history.message}</p> : null}
      {history.state === "open" ? (
        <ol className="flex flex-col gap-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-800" aria-label="Istorija verzija">
          {history.versions.map((v) => (
            <li key={v.version} className="text-sm">
              <p className="text-xs text-zinc-500">
                {versionMeta(v)}
                {v.createdAt !== v.updatedAt ? ` (započeto ${formatTime(v.createdAt)})` : ""}
              </p>
              <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">{v.body}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

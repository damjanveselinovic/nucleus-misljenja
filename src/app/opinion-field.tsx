"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { formatTime } from "@/lib/client-utils";
import { MAX_OPINION_LENGTH, type OpinionVersion, type SavedOpinion } from "@/lib/opinions/types";
import { getOpinionHistoryAction } from "./actions";
import type { OpinionEntry, OpinionRef, OpinionStore } from "./opinion-store";
import { ALERT, BUTTON, HINT, TEXTAREA, TONE } from "./ui";

function versionMeta(o: SavedOpinion | OpinionVersion): string {
  return `verzija ${o.version} · ${o.teacherName} · ${formatTime(o.updatedAt)}`;
}

/** Save status: always visible next to the field, colour + dot + text. */
function StatusText({ entry }: { entry: OpinionEntry }) {
  const map: Record<OpinionEntry["status"], { text: string; tone: string }> = {
    idle: { text: "Nije uneto", tone: TONE.muted },
    dirty: { text: "Nesačuvane izmene…", tone: TONE.warn },
    saving: { text: "Čuvanje…", tone: TONE.busy },
    saved: {
      text: entry.saved ? `Sačuvano ${formatTime(entry.saved.updatedAt)}` : "Sačuvano",
      tone: TONE.ok,
    },
    unchanged: { text: "Nema izmena, nova verzija nije napravljena", tone: TONE.muted },
    empty: {
      text: entry.saved ? "Prazno polje se ne čuva; sačuvano mišljenje ostaje" : "Prazno polje se ne čuva",
      tone: TONE.muted,
    },
    error: { text: "Nije sačuvano", tone: TONE.error },
    conflict: { text: "Postoji novija verzija", tone: TONE.error },
  };
  const { text, tone } = map[entry.status];
  return (
    <span role="status" data-status={entry.status} className={`inline-flex items-center gap-1.5 text-xs font-medium ${tone}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full bg-current ${entry.status === "saving" ? "animate-pulse" : ""}`} />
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
        <label id={`${fieldId}-label`} htmlFor={fieldId} className="text-sm font-semibold text-zinc-900">
          Mišljenje · {label}
        </label>
        <StatusText entry={entry} />
      </div>

      {entry.editing ? (
        <textarea
          id={fieldId}
          value={entry.draft}
          onChange={(e) => store.setDraft(opinionRef, e.target.value, teacherKey)}
          rows={5}
          maxLength={MAX_OPINION_LENGTH}
          placeholder={`Mišljenje za ${studentName}`}
          className={`${TEXTAREA} min-h-32 ${entry.status === "error" || entry.status === "conflict" ? "border-red-400" : ""}`}
        />
      ) : (
        <div
          id={fieldId}
          className="min-h-20 whitespace-pre-wrap rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-base leading-relaxed text-zinc-900"
        >
          {entry.saved?.body}
        </div>
      )}

      {entry.status === "error" ? (
        <p role="alert" className={ALERT.error}>
          {entry.message ?? "Čuvanje nije uspelo."} Tekst je zadržan u polju.
        </p>
      ) : null}

      {entry.status === "conflict" ? (
        <div role="alert" className={ALERT.error}>
          <p className="font-semibold">U međuvremenu je sačuvana novija verzija. Vaš tekst nije sačuvan, ali je zadržan u polju.</p>
          {entry.conflict ? (
            <>
              <p className="mt-2 text-xs">Novija: {versionMeta(entry.conflict)}</p>
              <p className="mt-1 whitespace-pre-wrap rounded border border-red-200 bg-white p-2 text-zinc-900">{entry.conflict.body}</p>
            </>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BUTTON.primary} onClick={() => store.keepMine(opinionRef)}>
              Sačuvaj moj tekst kao novu verziju
            </button>
            <button type="button" className={BUTTON.secondary} onClick={() => store.takeTheirs(opinionRef)}>
              Odbaci moj tekst i prikaži noviju
            </button>
          </div>
        </div>
      ) : null}

      {entry.confirmingEdit ? (
        <div role="alertdialog" aria-label="Potvrda izmene" className={ALERT.warn}>
          <p>Izmena će napraviti novu verziju mišljenja. Prethodna verzija ostaje sačuvana u istoriji.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BUTTON.primary} onClick={() => store.confirmEdit(opinionRef, teacherKey)}>
              Nastavi izmenu
            </button>
            <button type="button" className={BUTTON.secondary} onClick={() => store.cancelEdit(opinionRef)}>
              Otkaži
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap gap-2">
          {entry.editing ? (
            <button
              type="button"
              className={BUTTON.primary}
              disabled={entry.status === "saving" || entry.status === "conflict"}
              onClick={() => store.saveNow(opinionRef)}
            >
              {entry.status === "error" ? "Pokušaj ponovo" : "Sačuvaj"}
            </button>
          ) : entry.confirmingEdit ? null : (
            <button type="button" className={BUTTON.secondary} onClick={() => store.requestEdit(opinionRef)}>
              Izmeni
            </button>
          )}
          {entry.saved ? (
            <button type="button" className={BUTTON.secondary} aria-expanded={history.state === "open"} onClick={toggleHistory}>
              {history.state === "open" ? "Sakrij istoriju" : "Istorija"}
            </button>
          ) : null}
        </div>
        {entry.saved ? <p className={HINT}>Poslednja: {versionMeta(entry.saved)}</p> : null}
      </div>

      {history.state === "loading" ? <p className={HINT}>Učitavanje istorije…</p> : null}
      {history.state === "failed" ? <p className={`text-xs ${TONE.error}`}>{history.message}</p> : null}
      {history.state === "open" ? (
        <ol className="flex flex-col gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-3" aria-label="Istorija verzija">
          {history.versions.map((v) => (
            <li key={v.version} className="text-sm">
              <p className={HINT}>
                {versionMeta(v)}
                {v.createdAt !== v.updatedAt ? ` (započeto ${formatTime(v.createdAt)})` : ""}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-zinc-800">{v.body}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

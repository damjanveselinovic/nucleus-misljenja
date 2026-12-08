"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/client-utils";
import type { TeacherNote } from "@/lib/notes/types";
import { Modal } from "./modal";
import { listNotesAction, unreadNotesAction } from "./note-actions";
import { ALERT, BUTTON, HINT } from "./ui";

export const NOTES_REFRESH_MS = 30_000;

/**
 * Admin header button "Napomene" with the unread count, plus the overview.
 * - Count refreshes on load, every 30 s while the tab is visible, and right
 *   away when the tab becomes visible again or the overview opens.
 * - While the overview is open, refreshes also reload the list; the notes
 *   shown become read but keep a "Nova" mark until the overview is closed.
 * - A failed refresh keeps the last successfully loaded count and list.
 */
export function AdminNotes() {
  const [unread, setUnread] = useState<number | null>(null);
  const [notes, setNotes] = useState<TeacherNote[] | null>(null);
  const [newIds, setNewIds] = useState<ReadonlySet<number>>(new Set());
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openRef = useRef(false);
  const inFlight = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) {
      again.current = true; // the running request does one more round
      return;
    }
    inFlight.current = true;
    try {
      do {
        again.current = false;
        try {
          if (openRef.current) {
            const result = await listNotesAction({ markRead: true });
            if (result.status === "ok") {
              setNotes(result.notes);
              const fresh = result.notes.filter((n) => !n.readAt).map((n) => n.id);
              if (fresh.length) setNewIds((prev) => new Set([...prev, ...fresh]));
              setUnread(result.unread);
              setError(null);
            } else {
              setError(result.message);
            }
          } else {
            const result = await unreadNotesAction();
            if (result.status === "ok") {
              setUnread(result.unread);
              setError(null);
            } else {
              setError(result.message);
            }
          }
        } catch {
          setError("Osvežavanje napomena nije uspelo (nema veze sa serverom).");
        }
      } while (again.current);
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      timer = setInterval(() => {
        if (document.visibilityState === "visible") void refresh();
      }, NOTES_REFRESH_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else {
        clearInterval(timer);
      }
    };
    void refresh();
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  function openOverview() {
    openRef.current = true;
    setOpen(true);
    void refresh();
  }

  function closeOverview() {
    openRef.current = false;
    setOpen(false);
    setNewIds(new Set());
  }

  const count = unread ?? 0;

  return (
    <>
      <button type="button" onClick={openOverview} className={BUTTON.secondary}>
        Napomene
        <span
          data-unread-notes={unread ?? ""}
          aria-label={unread === null ? "broj se učitava" : `nepročitanih: ${count}`}
          className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${
            count ? "bg-amber-200 text-amber-950" : "bg-zinc-100 text-zinc-600"
          }`}
        >
          {unread === null ? "…" : count}
        </span>
      </button>

      {open ? (
        <Modal title="Napomene nastavnika" subtitle={notes ? `Ukupno: ${notes.length}` : undefined} onClose={closeOverview} size="lg">
          {error ? (
            <p role="alert" className={ALERT.warn}>
              {error}
              {notes ? " Prikazane su poslednje učitane napomene." : ""}
            </p>
          ) : null}
          {notes === null && !error ? <p className={HINT}>Učitavanje napomena…</p> : null}
          {notes && notes.length === 0 ? <p className="text-sm text-zinc-600">Još nema napomena.</p> : null}
          {notes && notes.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {notes.map((n) => {
                const isNew = newIds.has(n.id);
                return (
                  <li
                    key={n.id}
                    data-note-id={n.id}
                    data-new={isNew ? "true" : "false"}
                    className={`rounded-md border px-4 py-3 ${isNew ? "border-amber-300 bg-amber-50" : "border-zinc-200 bg-white"}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p className="font-semibold text-zinc-900">
                        {n.teacherName}
                        {isNew ? (
                          <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 align-middle text-xs font-semibold text-amber-950">
                            Nova
                          </span>
                        ) : null}
                      </p>
                      <p className={HINT}>{formatTime(n.createdAt)}</p>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-zinc-800">{n.body}</p>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}

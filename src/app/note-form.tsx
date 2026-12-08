"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { randomUuid } from "@/lib/client-utils";
import { MAX_NOTE_BODY } from "@/lib/notes/types";
import type { Teacher } from "@/lib/students/types";
import { Modal, closeDialog } from "./modal";
import { submitNoteAction } from "./note-actions";
import { ALERT, BUTTON, INPUT, LABEL, TEXTAREA } from "./ui";

type SendState = { state: "editing"; error: string | null } | { state: "sending" } | { state: "sent" };

/** Teacher header button "Pošalji napomenu" + its dialog. */
export function SendNoteButton({ teachers, currentTeacherKey }: { teachers: Teacher[]; currentTeacherKey: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={BUTTON.secondary}>
        Pošalji napomenu
      </button>
      {open ? (
        // The teacher chosen on the main page (if any) is the starting value.
        <NoteDialog teachers={teachers} initialTeacherKey={currentTeacherKey} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function NoteDialog({
  teachers,
  initialTeacherKey,
  onClose,
}: {
  teachers: Teacher[];
  initialTeacherKey: string;
  onClose: () => void;
}) {
  const id = useId();
  const [teacherKey, setTeacherKey] = useState(teachers.some((t) => t.key === initialTeacherKey) ? initialTeacherKey : "");
  const [body, setBody] = useState("");
  const [send, setSend] = useState<SendState>({ state: "editing", error: null });
  const inFlight = useRef(false);
  // Same request ID while the data is unchanged: a retry cannot create a duplicate.
  const requestId = useRef<string | null>(null);
  const sending = send.state === "sending";

  function changed() {
    requestId.current = null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    if (!teacherKey) return setSend({ state: "editing", error: "Izaberite ime nastavnika." });
    if (!body.trim()) return setSend({ state: "editing", error: "Unesite napomenu." });
    inFlight.current = true;
    requestId.current ??= randomUuid();
    setSend({ state: "sending" });
    try {
      const result = await submitNoteAction({ requestId: requestId.current, teacherKey, body });
      setSend(result.status === "ok" ? { state: "sent" } : { state: "editing", error: result.message });
    } catch {
      setSend({ state: "editing", error: "Napomena nije poslata: nema veze sa serverom. Tekst je sačuvan u formi." });
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <Modal title="Pošalji napomenu" subtitle="Napomena stiže administratoru." onClose={onClose}>
      {send.state === "sent" ? (
        <>
          <p role="status" className={`${ALERT.ok} font-medium`}>
            Napomena je poslata
          </p>
          <div className="flex gap-3">
            <button type="button" className={BUTTON.primary} onClick={(e) => closeDialog(e.currentTarget)}>
              Zatvori
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-teacher`} className={LABEL}>
              Ime nastavnika
            </label>
            <select
              id={`${id}-teacher`}
              value={teacherKey}
              disabled={sending}
              onChange={(e) => {
                changed();
                setTeacherKey(e.target.value);
              }}
              className={INPUT}
            >
              <option value="">Izaberite ime</option>
              {teachers.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-body`} className={LABEL}>
              Napomena
            </label>
            <textarea
              id={`${id}-body`}
              value={body}
              required
              rows={5}
              maxLength={MAX_NOTE_BODY}
              disabled={sending}
              onChange={(e) => {
                changed();
                setBody(e.target.value);
              }}
              className={`${TEXTAREA} min-h-32`}
            />
          </div>
          {send.state === "editing" && send.error ? (
            <p role="alert" className={ALERT.error}>
              {send.error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={BUTTON.primary} disabled={sending} aria-busy={sending}>
              {sending ? "Slanje…" : "Pošalji"}
            </button>
            <button type="button" className={BUTTON.secondary} onClick={(e) => closeDialog(e.currentTarget)}>
              Otkaži
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

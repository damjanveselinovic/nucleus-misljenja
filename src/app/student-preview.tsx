"use client";

import { useEffect, useRef, useState } from "react";
import { messageSections, parentMessage, type MessageSection } from "@/lib/opinions/message";
import { getStudentOpinionsAction } from "./actions";
import { Modal } from "./modal";
import { ALERT, BUTTON, TONE } from "./ui";

type LoadState =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; sections: MessageSection[] };

type CopyState = "idle" | "copied" | "manual";

/**
 * Modal preview of one student's latest opinions (fetched fresh by ID) with a
 * plain-text message for parents.
 */
export function StudentPreview({
  studentId,
  studentName,
  canCopy,
  onClose,
}: {
  studentId: string;
  studentName: string;
  /** Copying the parent message is an admin tool. */
  canCopy: boolean;
  onClose: () => void;
}) {
  const manualRef = useRef<HTMLTextAreaElement>(null);
  const [load, setLoad] = useState<LoadState>({ state: "loading" });
  const [copy, setCopy] = useState<CopyState>("idle");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getStudentOpinionsAction({ studentId })
      .catch(() => ({ status: "error" as const, message: "Nema veze sa serverom." }))
      .then((result) => {
        if (!active) return;
        setLoad(
          result.status === "ok"
            ? { state: "ready", sections: messageSections(result.bodies) }
            : { state: "error", message: result.message },
        );
      });
    return () => {
      active = false;
    };
  }, [studentId, attempt]);

  useEffect(() => {
    if (copy === "manual") manualRef.current?.select();
  }, [copy]);

  const message = load.state === "ready" ? parentMessage(load.sections) : "";

  async function copyMessage() {
    try {
      // Requires a secure context (localhost or https); otherwise fall back.
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(message);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  function retry() {
    setLoad({ state: "loading" });
    setAttempt((n) => n + 1);
  }

  return (
    <Modal
      title={studentName}
      subtitle="Poslednja sačuvana mišljenja"
      onClose={onClose}
      footer={
        canCopy && load.state === "ready" && load.sections.length > 0 ? (
          <>
            <button type="button" onClick={copyMessage} className={BUTTON.primary}>
              Kopiraj poruku za roditelja
            </button>
            {copy === "copied" ? (
              <span role="status" className={`text-sm font-medium ${TONE.ok}`}>
                Poruka je kopirana
              </span>
            ) : null}
          </>
        ) : null
      }
    >
      {load.state === "loading" ? <p className="text-sm text-zinc-500">Učitavanje mišljenja…</p> : null}

      {load.state === "error" ? (
        <div role="alert" className={`${ALERT.error} flex flex-col items-start gap-3`}>
          <p>{load.message}</p>
          <button type="button" onClick={retry} className={BUTTON.secondary}>
            Pokušaj ponovo
          </button>
        </div>
      ) : null}

      {load.state === "ready" && load.sections.length === 0 ? (
        <p className="text-zinc-600">Još nema sačuvanih mišljenja</p>
      ) : null}

      {load.state === "ready"
        ? load.sections.map((s) => (
            <section key={s.category} data-section={s.category}>
              <h3 className="mb-1 text-sm font-semibold text-zinc-700">{s.title}</h3>
              <p className="whitespace-pre-wrap leading-relaxed">{s.body}</p>
            </section>
          ))
        : null}

      {copy === "manual" ? (
        <div className="flex flex-col gap-2">
          <p role="alert" className={ALERT.warn}>
            Automatsko kopiranje nije uspelo. Tekst ispod je označen — kopirajte ga ručno (Ctrl+C, ili dugim
            pritiskom na telefonu).
          </p>
          <textarea
            ref={manualRef}
            readOnly
            value={message}
            rows={Math.min(14, message.split("\n").length + 1)}
            aria-label="Poruka za roditelja"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md border border-zinc-300 bg-zinc-50 p-3 text-base text-zinc-900"
          />
        </div>
      ) : null}
    </Modal>
  );
}

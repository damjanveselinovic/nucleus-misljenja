"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { randomUuid } from "@/lib/client-utils";
import {
  MAX_GROUP_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  type RosterReport,
  type SubmitReportInput,
} from "@/lib/reports/types";
import { CATEGORIES, type Assignment, type CategoryKey, type Student, type Teacher } from "@/lib/students/types";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, Modal, closeDialog } from "./modal";
import { submitReportAction } from "./report-actions";

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<CategoryKey, string>;

const INPUT =
  "h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";
const LABEL = "text-sm font-medium text-zinc-700 dark:text-zinc-300";

/** Omit that keeps each member of a union separate. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

type SendState = { state: "editing"; error: string | null } | { state: "sending" } | { state: "sent" };

/**
 * Submission flow shared by both report forms:
 * - only one request at a time (ref guard, so even a double click in the same
 *   frame sends once);
 * - on failure the form keeps its data and shows the error;
 * - the request ID stays the same while the data is unchanged, so retrying
 *   after an unclear network failure cannot create a duplicate report.
 */
function useReportSubmission(onSubmitted: (report: RosterReport) => void) {
  const [send, setSend] = useState<SendState>({ state: "editing", error: null });
  const inFlight = useRef(false);
  const requestId = useRef<string | null>(null);

  function dataChanged() {
    requestId.current = null;
  }

  async function submit(input: DistributiveOmit<SubmitReportInput, "requestId">) {
    if (inFlight.current) return;
    inFlight.current = true;
    requestId.current ??= randomUuid();
    setSend({ state: "sending" });
    try {
      const result = await submitReportAction({ ...input, requestId: requestId.current } as SubmitReportInput);
      if (result.status === "ok") {
        setSend({ state: "sent" });
        onSubmitted(result.report);
      } else {
        setSend({ state: "editing", error: result.message });
      }
    } catch {
      setSend({ state: "editing", error: "Prijava nije poslata: nema veze sa serverom. Podaci su sačuvani u formi." });
    } finally {
      inFlight.current = false;
    }
  }

  return { send, submit, dataChanged, fail: (error: string) => setSend({ state: "editing", error }) };
}

function SentMessage() {
  return (
    <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
      Prijava je poslata
    </p>
  );
}

function FormActions({ sending, sent }: { sending: boolean; sent: boolean }) {
  if (sent) {
    return (
      <button type="button" className={BUTTON_PRIMARY} onClick={(e) => closeDialog(e.currentTarget)}>
        Zatvori
      </button>
    );
  }
  return (
    <>
      <button type="submit" className={BUTTON_PRIMARY} disabled={sending} aria-busy={sending}>
        {sending ? "Slanje…" : "Pošalji prijavu"}
      </button>
      <button type="button" className={BUTTON_SECONDARY} onClick={(e) => closeDialog(e.currentTarget)}>
        Otkaži
      </button>
    </>
  );
}

function ErrorText({ send }: { send: SendState }) {
  return send.state === "editing" && send.error ? (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {send.error}
    </p>
  ) : null;
}

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className={LABEL}>
        {label}
        {hint ? <span className="font-normal text-zinc-500"> {hint}</span> : null}
      </label>
      {children}
    </div>
  );
}

function NoteField({ id, value, onChange, disabled }: { id: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <Field label="Napomena" hint="(opciono)" htmlFor={id}>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        rows={3}
        disabled={disabled}
        className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      />
    </Field>
  );
}

/** "Nedostaje učenik": a student who should be on this teacher's list but is not. */
export function MissingStudentForm({
  teacher,
  onClose,
  onSubmitted,
}: {
  teacher: Teacher;
  onClose: () => void;
  onSubmitted: (report: RosterReport) => void;
}) {
  const id = useId();
  const { send, submit, dataChanged, fail } = useReportSubmission(onSubmitted);
  const single = teacher.categories.length === 1;
  const [values, setValues] = useState({
    firstName: "",
    lastName: "",
    category: (single ? teacher.categories[0] : "") as CategoryKey | "",
    group: "",
    note: "",
  });
  const sending = send.state === "sending";
  const set = (patch: Partial<typeof values>) => {
    dataChanged();
    setValues((v) => ({ ...v, ...patch }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!values.firstName.trim() || !values.lastName.trim()) return fail("Unesite ime i prezime učenika.");
    if (!values.category) return fail("Izaberite kategoriju.");
    void submit({
      kind: "nedostaje",
      teacherKey: teacher.key,
      category: values.category,
      firstName: values.firstName,
      lastName: values.lastName,
      group: values.group,
      note: values.note,
    });
  }

  return (
    <Modal title="Nedostaje učenik" subtitle={`Nastavnik: ${teacher.name}`} onClose={onClose}>
      {send.state === "sent" ? (
        <>
          <SentMessage />
          <div className="flex gap-3">
            <FormActions sending={false} sent />
          </div>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Prijava je zahtev za proveru. Spisak i mišljenja se ne menjaju dok administrator ne ispravi Excel.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ime" htmlFor={`${id}-first`}>
              <input id={`${id}-first`} className={INPUT} value={values.firstName} maxLength={MAX_NAME_LENGTH} required
                disabled={sending} autoComplete="off" onChange={(e) => set({ firstName: e.target.value })} />
            </Field>
            <Field label="Prezime" htmlFor={`${id}-last`}>
              <input id={`${id}-last`} className={INPUT} value={values.lastName} maxLength={MAX_NAME_LENGTH} required
                disabled={sending} autoComplete="off" onChange={(e) => set({ lastName: e.target.value })} />
            </Field>
          </div>
          {single ? (
            <p className="text-sm">
              <span className={LABEL}>Kategorija:</span> {CATEGORY_LABEL[teacher.categories[0]]}
            </p>
          ) : (
            <Field label="Kategorija" htmlFor={`${id}-cat`}>
              <select id={`${id}-cat`} className={INPUT} value={values.category} required disabled={sending}
                onChange={(e) => set({ category: e.target.value as CategoryKey })}>
                <option value="">Izaberite kategoriju</option>
                {teacher.categories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Grupa" hint="(opciono)" htmlFor={`${id}-group`}>
            <input id={`${id}-group`} className={`${INPUT} sm:w-40`} value={values.group} maxLength={MAX_GROUP_LENGTH}
              disabled={sending} autoComplete="off" onChange={(e) => set({ group: e.target.value })} />
          </Field>
          <NoteField id={`${id}-note`} value={values.note} onChange={(note) => set({ note })} disabled={sending} />
          <ErrorText send={send} />
          <div className="flex flex-wrap gap-3">
            <FormActions sending={sending} sent={false} />
          </div>
        </form>
      )}
    </Modal>
  );
}

/** "Višak": a student on this teacher's list who should not be there. */
export function ExtraStudentForm({
  teacher,
  student,
  assignments,
  onClose,
  onSubmitted,
}: {
  teacher: Teacher;
  student: Student;
  /** This teacher's assignments for the student (one or more categories). */
  assignments: Assignment[];
  onClose: () => void;
  onSubmitted: (report: RosterReport) => void;
}) {
  const id = useId();
  const { send, submit, dataChanged, fail } = useReportSubmission(onSubmitted);
  const single = assignments.length === 1;
  // With two categories there is no default: the teacher must choose.
  const [category, setCategory] = useState<CategoryKey | "">(single ? assignments[0].category : "");
  const [note, setNote] = useState("");
  const sending = send.state === "sending";

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!category) return fail("Izaberite kategoriju na koju se prijava odnosi.");
    void submit({ kind: "visak", teacherKey: teacher.key, category, studentId: student.id, note });
  }

  return (
    <Modal
      title="Prijavi da je učenik višak"
      subtitle={`Nastavnik: ${teacher.name}`}
      onClose={onClose}
    >
      {send.state === "sent" ? (
        <>
          <SentMessage />
          <div className="flex gap-3">
            <FormActions sending={false} sent />
          </div>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-zinc-50 px-4 py-3 text-sm dark:bg-zinc-950">
            <dt className="text-zinc-500">Učenik</dt>
            <dd className="font-medium">
              {student.firstName} {student.lastName}
            </dd>
            <dt className="text-zinc-500">ID</dt>
            <dd>{student.id}</dd>
            <dt className="text-zinc-500">Grupa</dt>
            <dd>{student.group || "—"}</dd>
          </dl>
          {single ? (
            <p className="text-sm">
              <span className={LABEL}>Kategorija:</span> {CATEGORY_LABEL[assignments[0].category]}
            </p>
          ) : (
            <fieldset className="flex flex-col gap-2" disabled={sending}>
              <legend className={`${LABEL} mb-1`}>Na koju kategoriju se prijava odnosi?</legend>
              {assignments.map((a) => (
                <label key={a.category} className="flex items-center gap-2 text-base">
                  <input
                    type="radio"
                    name={`${id}-cat`}
                    value={a.category}
                    checked={category === a.category}
                    onChange={() => {
                      dataChanged();
                      setCategory(a.category);
                    }}
                    className="size-4"
                  />
                  {CATEGORY_LABEL[a.category]}
                </label>
              ))}
            </fieldset>
          )}
          <NoteField
            id={`${id}-note`}
            value={note}
            onChange={(v) => {
              dataChanged();
              setNote(v);
            }}
            disabled={sending}
          />
          <ErrorText send={send} />
          <div className="flex flex-wrap gap-3">
            <FormActions sending={sending} sent={false} />
          </div>
        </form>
      )}
    </Modal>
  );
}

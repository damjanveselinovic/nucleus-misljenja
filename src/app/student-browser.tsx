"use client";

import { useCallback, useEffect, useId, useMemo, useState, useTransition } from "react";
import type { SavedOpinion } from "@/lib/opinions/types";
import { countOpen, sortReports, type RosterReport } from "@/lib/reports/types";
import { matchesTokens, nameHaystacks, queryTokens } from "@/lib/students/search";
import {
  CATEGORIES,
  SUBJECT_LABELS,
  type Assignment,
  type CategoryKey,
  type Student,
  type Teacher,
} from "@/lib/students/types";
import { saveOpinionAction } from "./actions";
import { logoutAction } from "./auth-actions";
import { DownloadErrorAlert, DownloadTableButton, useTableDownload } from "./download-table-button";
import { OpinionField } from "./opinion-field";
import { OpinionStore } from "./opinion-store";
import { ExtraStudentForm, MissingStudentForm } from "./report-forms";
import { ReportsPanel } from "./reports-panel";
import { StudentPreview } from "./student-preview";

export type OpinionsProp =
  | { available: true; initial: Record<string, SavedOpinion> }
  | { available: false; message: string };

/** Report list for the admin; teachers always get `{ available: false }`. */
export type ReportsProp = { available: true; initial: RosterReport[] } | { available: false };

export type Role = "teacher" | "admin";

const ROLE_LABEL: Record<Role, string> = { teacher: "Nastavnik", admin: "Administrator" };

type OpenDialog = { kind: "missing" } | { kind: "extra"; studentId: string } | { kind: "reports" } | null;

const ALL = "";

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<
  CategoryKey,
  string
>;

const CATEGORY_STYLE: Record<CategoryKey, string> = {
  matematika: "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950 dark:text-sky-200 dark:ring-sky-800",
  srpski: "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-800",
  kombinovani:
    "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800",
};

/** "1 učenik", "2 učenika", "11 učenika", "21 učenik", ... */
function studentsLabel(count: number): string {
  return count % 10 === 1 && count % 100 !== 11 ? "učenik" : "učenika";
}

function teacherOptionLabel(teacher: Teacher): string {
  const categories = teacher.categories.map((c) => CATEGORY_LABEL[c].toLowerCase()).join(", ");
  return `${teacher.name} · ${categories} (${teacher.studentCount})`;
}

function assignmentLabel(assignment: Assignment): string {
  const label = CATEGORY_LABEL[assignment.category];
  if (assignment.category !== "kombinovani") return label;
  return `${label} · ${assignment.subjects.map((s) => SUBJECT_LABELS[s].toLowerCase()).join(", ")}`;
}

/** Keeps the current search and teacher in the URL so a refresh keeps them. */
function syncUrl(query: string, teacherKey: string) {
  const url = new URL(window.location.href);
  if (query.trim()) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  if (teacherKey) url.searchParams.set("nastavnik", teacherKey);
  else url.searchParams.delete("nastavnik");
  window.history.replaceState(window.history.state, "", url);
}

export function StudentBrowser({
  students,
  teachers,
  initialQuery,
  initialTeacherKey,
  opinions,
  reports,
  role,
}: {
  students: Student[];
  teachers: Teacher[];
  initialQuery: string;
  initialTeacherKey: string;
  opinions: OpinionsProp;
  reports: ReportsProp;
  /** UI only; the server enforces the same rules in every action and route. */
  role: Role;
}) {
  const isAdmin = role === "admin";
  // Any signed-in role can send roster reports while the database is reachable.
  const canReport = opinions.available;
  const searchId = useId();
  const teacherId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [teacherKey, setTeacherKey] = useState(() =>
    teachers.some((t) => t.key === initialTeacherKey) ? initialTeacherKey : ALL,
  );

  // One store for the whole page: drafts and pending autosaves survive rows
  // disappearing from the filtered list.
  const [store] = useState(
    () => new OpinionStore(opinions.available ? opinions.initial : {}, saveOpinionAction),
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (store.hasUnsaved()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [store]);

  const index = useMemo(
    () => students.map((student) => ({ student, haystacks: nameHaystacks(student.firstName, student.lastName) })),
    [students],
  );

  const selectedTeacher = teachers.find((t) => t.key === teacherKey);
  // Preview is addressed by student ID (column A), never by name.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewStudent = previewId ? students.find((s) => s.id === previewId) : undefined;

  const download = useTableDownload();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  // Reports of the active period; kept here so the open count stays current
  // after a teacher submits one and after one is resolved.
  const [reportList, setReportList] = useState(() => (reports.available ? reports.initial : []));
  const replaceReports = useCallback((list: RosterReport[]) => setReportList(sortReports(list)), []);
  const upsertReport = useCallback(
    (report: RosterReport) =>
      setReportList((list) => sortReports([report, ...list.filter((r) => r.id !== report.id)])),
    [],
  );
  const openReports = countOpen(reportList);

  const [loggingOut, startLogout] = useTransition();
  function logout() {
    if (store.hasUnsaved() && !window.confirm("Imate nesačuvana mišljenja. Da li ipak želite da se odjavite?")) return;
    startLogout(async () => {
      try {
        await logoutAction(); // the cookie change re-renders the page as the login screen
      } catch {
        window.alert("Odjava nije uspela. Pokušajte ponovo.");
      }
    });
  }
  const extraStudent = dialog?.kind === "extra" ? students.find((s) => s.id === dialog.studentId) : undefined;

  const scoped = useMemo(
    () =>
      teacherKey === ALL
        ? index
        : index.filter(({ student }) => student.assignments.some((a) => a.teacherKey === teacherKey)),
    [index, teacherKey],
  );

  const tokens = queryTokens(query);
  const results = tokens.length ? scoped.filter(({ haystacks }) => matchesTokens(haystacks, tokens)) : scoped;

  function changeQuery(value: string) {
    setQuery(value);
    syncUrl(value, teacherKey);
  }

  function changeTeacher(value: string) {
    setTeacherKey(value);
    syncUrl(query, value);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Top right on wider screens, above the search on phones. Admin tools only
          in "Svi učenici"; the export always covers the whole list. */}
      <div className="flex flex-wrap items-center gap-2 sm:absolute sm:right-6 sm:top-10">
        {!selectedTeacher && isAdmin && reports.available ? (
          <button
            type="button"
            onClick={() => setDialog({ kind: "reports" })}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 shadow-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Prijave spiska
            <span
              data-open-reports={openReports}
              aria-label={`otvorenih: ${openReports}`}
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                openReports
                  ? "bg-amber-200 text-amber-950 dark:bg-amber-700 dark:text-amber-50"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {openReports}
            </span>
          </button>
        ) : null}
        {!selectedTeacher && isAdmin ? (
          <DownloadTableButton status={download.status} onClick={download.download} />
        ) : null}
        <span data-role={role} className="text-xs text-zinc-500 sm:ml-2">
          {ROLE_LABEL[role]}
        </span>
        <button
          type="button"
          onClick={logout}
          disabled={loggingOut}
          className="inline-flex h-9 items-center rounded-md px-2 text-sm font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-60 dark:text-zinc-300"
        >
          {loggingOut ? "Odjava…" : "Odjavi se"}
        </button>
      </div>
      {!selectedTeacher && isAdmin ? <DownloadErrorAlert status={download.status} onDismiss={download.dismiss} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label htmlFor={searchId} className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Pretraži učenike
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            placeholder="Ime ili prezime"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-12 w-full rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 shadow-sm outline-none placeholder:text-zinc-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:w-80">
          <label htmlFor={teacherId} className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Nastavnik
          </label>
          <select
            id={teacherId}
            value={teacherKey}
            onChange={(e) => changeTeacher(e.target.value)}
            className="h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-sm outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value={ALL}>Svi učenici ({students.length})</option>
            {teachers.map((teacher) => (
              <option key={teacher.key} value={teacher.key}>
                {teacherOptionLabel(teacher)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">
          {tokens.length ? (
            <>
              Pronađeno <strong className="text-zinc-900 dark:text-zinc-100">{results.length}</strong> od{" "}
              {scoped.length} {studentsLabel(scoped.length)}
            </>
          ) : (
            <>
              <strong className="text-zinc-900 dark:text-zinc-100">{results.length}</strong>{" "}
              {studentsLabel(results.length)}
            </>
          )}
          {selectedTeacher ? <> · nastavnik: {selectedTeacher.name}</> : null}
        </p>
        {selectedTeacher && canReport ? (
          <button
            type="button"
            onClick={() => setDialog({ kind: "missing" })}
            className="inline-flex h-9 items-center rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Nedostaje učenik
          </button>
        ) : null}
      </div>

      {selectedTeacher && !opinions.available ? (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          Unos mišljenja trenutno nije moguć: {opinions.message}
        </p>
      ) : null}

      {results.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center dark:border-zinc-700">
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            {tokens.length ? `Nema učenika koji odgovaraju pretrazi „${query.trim()}”.` : "Nema učenika u ovom spisku."}
          </p>
          {tokens.length && selectedTeacher ? (
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Pretraga je ograničena na učenike nastavnika {selectedTeacher.name}.
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {tokens.length ? (
              <button
                type="button"
                onClick={() => changeQuery("")}
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Obriši pretragu
              </button>
            ) : null}
            {selectedTeacher ? (
              <button
                type="button"
                onClick={() => changeTeacher(ALL)}
                className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Prikaži sve učenike
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {results.map(({ student }) => (
            <StudentRow
              key={student.id}
              student={student}
              assignments={
                selectedTeacher ? student.assignments.filter((a) => a.teacherKey === selectedTeacher.key) : []
              }
              store={opinions.available && selectedTeacher ? store : null}
              onOpenPreview={selectedTeacher ? undefined : setPreviewId}
              onReportExtra={
                selectedTeacher && canReport
                  ? () => setDialog({ kind: "extra", studentId: student.id })
                  : undefined
              }
            />
          ))}
        </ul>
      )}

      {previewStudent ? (
        <StudentPreview
          key={previewStudent.id}
          studentId={previewStudent.id}
          studentName={`${previewStudent.firstName} ${previewStudent.lastName}`}
          canCopy={isAdmin}
          onClose={() => setPreviewId(null)}
        />
      ) : null}

      {dialog?.kind === "missing" && selectedTeacher ? (
        <MissingStudentForm teacher={selectedTeacher} onClose={closeDialog} onSubmitted={upsertReport} />
      ) : null}
      {dialog?.kind === "extra" && selectedTeacher && extraStudent ? (
        <ExtraStudentForm
          key={extraStudent.id}
          teacher={selectedTeacher}
          student={extraStudent}
          assignments={extraStudent.assignments.filter((a) => a.teacherKey === selectedTeacher.key)}
          onClose={closeDialog}
          onSubmitted={upsertReport}
        />
      ) : null}
      {dialog?.kind === "reports" ? (
        <ReportsPanel
          reports={reportList}
          onReportsLoaded={replaceReports}
          onReportUpdated={upsertReport}
          onClose={closeDialog}
        />
      ) : null}
    </div>
  );
}

function StudentRow({
  student,
  assignments,
  store,
  onOpenPreview,
  onReportExtra,
}: {
  student: Student;
  assignments: Assignment[];
  /** Set when a teacher is selected and the database is available. */
  store: OpinionStore | null;
  /** Set in the "Svi učenici" view: the name opens the opinion preview. */
  onOpenPreview?: (studentId: string) => void;
  /** Set in a teacher's view: opens the "višak" report for this student. */
  onReportExtra?: () => void;
}) {
  const studentName = `${student.firstName} ${student.lastName}`;
  return (
    // Desktop: name column on the left, opinion fields on the right.
    // Phone: opinion fields below the name.
    <li data-student-id={student.id} className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-start md:gap-6">
      <div className="flex min-w-0 flex-col gap-1.5 md:w-64 md:shrink-0">
        {onOpenPreview ? (
          <button
            type="button"
            onClick={() => onOpenPreview(student.id)}
            className="self-start rounded text-left text-base text-zinc-900 underline-offset-4 hover:text-sky-800 hover:underline focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-zinc-100 dark:hover:text-sky-300"
          >
            {student.firstName} <span className="font-semibold">{student.lastName}</span>
          </button>
        ) : (
          <p className="text-base text-zinc-900 dark:text-zinc-100">
            {student.firstName} <span className="font-semibold">{student.lastName}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            Grupa {student.group || "—"}
          </span>
          {assignments.map((a) => (
            <span key={a.category} className={`rounded px-1.5 py-0.5 font-medium ring-1 ring-inset ${CATEGORY_STYLE[a.category]}`}>
              {assignmentLabel(a)}
            </span>
          ))}
        </div>
        {onReportExtra ? (
          <button
            type="button"
            onClick={onReportExtra}
            className="self-start text-xs text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            Prijavi da je učenik višak
          </button>
        ) : null}
      </div>
      {store && assignments.length > 0 ? (
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {assignments.map((a) => (
            <OpinionField
              key={a.category}
              store={store}
              opinionRef={{ studentId: student.id, category: a.category }}
              label={assignmentLabel(a)}
              teacherKey={a.teacherKey}
              studentName={studentName}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
}

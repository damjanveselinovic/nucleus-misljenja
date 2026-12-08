"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { SavedOpinion } from "@/lib/opinions/types";
import { countOpen, sortReports, type RosterReport } from "@/lib/reports/types";
import { TERMS, groupRank, passingGroups, sortGroups } from "@/lib/students/groups";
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
import { AppFrame, AppHeader, type Role } from "./app-header";
import { DownloadErrorAlert, DownloadTableButton, useTableDownload } from "./download-table-button";
import { GroupFilter, type FilterSelection } from "./group-filter";
import { SendNoteButton } from "./note-form";
import { AdminNotes } from "./notes-admin";
import { OpinionField } from "./opinion-field";
import { OpinionStore } from "./opinion-store";
import { ExtraStudentForm, MissingStudentForm } from "./report-forms";
import { ReportsPanel } from "./reports-panel";
import { StudentPreview } from "./student-preview";
import { BUTTON, CATEGORY_CHIP, CHIP, INPUT, LABEL } from "./ui";

export type OpinionsProp =
  | { available: true; initial: Record<string, SavedOpinion> }
  | { available: false; message: string };

/** Report list for the admin; teachers always get `{ available: false }`. */
export type ReportsProp = { available: true; initial: RosterReport[] } | { available: false };

type OpenDialog = { kind: "missing" } | { kind: "extra"; studentId: string } | { kind: "reports" } | null;

const ALL = "";

const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<
  CategoryKey,
  string
>;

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

/** Keeps search, teacher, groups and terms in the URL so a refresh keeps them. */
function syncUrl(query: string, teacherKey: string, filter: FilterSelection) {
  const { groups, terms } = filter;
  const url = new URL(window.location.href);
  if (query.trim()) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  if (teacherKey) url.searchParams.set("nastavnik", teacherKey);
  else url.searchParams.delete("nastavnik");
  if (groups.size) url.searchParams.set("grupe", sortGroups(groups).join(","));
  else url.searchParams.delete("grupe");
  if (terms.size) url.searchParams.set("termin", TERMS.filter((t) => terms.has(t.key)).map((t) => t.key).join(","));
  else url.searchParams.delete("termin");
  window.history.replaceState(window.history.state, "", url);
}

export function StudentBrowser({
  students,
  teachers,
  initialQuery,
  initialTeacherKey,
  initialGroups,
  initialTerms,
  opinions,
  reports,
  role,
  periodLabel,
  isTestPeriod,
}: {
  students: Student[];
  teachers: Teacher[];
  initialQuery: string;
  initialTeacherKey: string;
  initialGroups: string[];
  initialTerms: string[];
  opinions: OpinionsProp;
  reports: ReportsProp;
  /** UI only; the server enforces the same rules in every action and route. */
  role: Role;
  periodLabel: string;
  isTestPeriod: boolean;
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

  // `students` arrive sorted by surname, then name (server); `nameOrder` keeps
  // that order as the tie-breaker within a group.
  const index = useMemo(
    () =>
      students.map((student, nameOrder) => ({
        student,
        nameOrder,
        haystacks: nameHaystacks(student.firstName, student.lastName),
      })),
    [students],
  );

  // Every group found in column G, in list order; the same for every teacher.
  const groupOptions = useMemo(() => sortGroups(students.flatMap((s) => s.groups)), [students]);
  const groupRankOf = useMemo(() => new Map(groupOptions.map((g, i) => [g, i])), [groupOptions]);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(
    () => new Set(initialGroups.filter((g) => groupOptions.includes(g))),
  );
  const [selectedTerms, setSelectedTerms] = useState<Set<string>>(
    () => new Set(initialTerms.filter((t) => TERMS.some((term) => term.key === t))),
  );
  // Groups passing "Termin" AND "Grupe" together; null = no filter.
  const passing = useMemo(
    () => passingGroups(groupOptions, selectedGroups, selectedTerms),
    [groupOptions, selectedGroups, selectedTerms],
  );
  const filter: FilterSelection = { groups: selectedGroups, terms: selectedTerms };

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

  const confirmLogout = () =>
    !store.hasUnsaved() || window.confirm("Imate nesačuvana mišljenja. Da li ipak želite da se odjavite?");
  const extraStudent = dialog?.kind === "extra" ? students.find((s) => s.id === dialog.studentId) : undefined;

  const scoped = useMemo(
    () =>
      teacherKey === ALL
        ? index
        : index.filter(({ student }) => student.assignments.some((a) => a.teacherKey === teacherKey)),
    [index, teacherKey],
  );

  const tokens = useMemo(() => queryTokens(query), [query]);
  const groupFilterActive = passing !== null;
  const filtering = tokens.length > 0 || groupFilterActive;
  // Name search, teacher, term and group filter combine; a student with
  // several groups matches if any of them passes and still appears once.
  // Order: first passing group S1…S12, N1…N12, others; then surname, name.
  const results = useMemo(() => {
    const matching = scoped.filter(
      ({ student, haystacks }) =>
        (tokens.length === 0 || matchesTokens(haystacks, tokens)) &&
        (passing === null || student.groups.some((g) => passing.has(g))),
    );
    return matching
      .map((item) => ({ item, rank: groupRank(item.student.groups, groupRankOf, passing ?? undefined) }))
      .sort((a, b) => a.rank - b.rank || a.item.nameOrder - b.item.nameOrder)
      .map(({ item }) => item);
  }, [scoped, tokens, passing, groupRankOf]);

  function changeQuery(value: string) {
    setQuery(value);
    syncUrl(value, teacherKey, filter);
  }

  function changeTeacher(value: string) {
    setTeacherKey(value);
    syncUrl(query, value, filter);
  }

  function changeFilter(next: FilterSelection) {
    setSelectedGroups(next.groups);
    setSelectedTerms(next.terms);
    syncUrl(query, teacherKey, next);
  }

  return (
    <AppFrame>
      <AppHeader
        role={role}
        periodLabel={periodLabel}
        isTestPeriod={isTestPeriod}
        confirmLogout={confirmLogout}
        sideTool={
          isAdmin ? (
            <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-start sm:gap-2">
              {reports.available ? (
                <button type="button" onClick={() => setDialog({ kind: "reports" })} className={BUTTON.secondary}>
                  Prijave spiska
                  <span
                    data-open-reports={openReports}
                    aria-label={`otvorenih: ${openReports}`}
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                      openReports ? "bg-amber-200 text-amber-950" : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {openReports}
                  </span>
                </button>
              ) : null}
              <AdminNotes />
            </div>
          ) : (
            // Teachers only; the chosen teacher (if any) is the default name.
            <SendNoteButton teachers={teachers} currentTeacherKey={teacherKey} />
          )
        }
        // The export always covers the whole list, regardless of search or teacher.
        primaryAction={isAdmin ? <DownloadTableButton status={download.status} onClick={download.download} /> : null}
      />
      {isAdmin ? <DownloadErrorAlert status={download.status} onDismiss={download.dismiss} /> : null}

      <section aria-label="Pretraga" className="grid gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-[minmax(0,1fr)_20rem] sm:p-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={searchId} className={LABEL}>
            Pretraži učenike
          </label>
          <div className="flex gap-2">
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              placeholder="Ime ili prezime"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              className={`${INPUT} min-w-0 flex-1`}
            />
            <GroupFilter
              options={groupOptions}
              selected={selectedGroups}
              selectedTerms={selectedTerms}
              onChange={changeFilter}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={teacherId} className={LABEL}>
            Nastavnik
          </label>
          <select id={teacherId} value={teacherKey} onChange={(e) => changeTeacher(e.target.value)} className={INPUT}>
            <option value={ALL}>Svi učenici ({students.length})</option>
            {teachers.map((teacher) => (
              <option key={teacher.key} value={teacher.key}>
                {teacherOptionLabel(teacher)}
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="-mb-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm text-zinc-600">
          {filtering ? (
            <>
              Prikazano <strong data-visible-count className="font-semibold text-zinc-900">{results.length}</strong> od{" "}
              {scoped.length} {studentsLabel(scoped.length)}
            </>
          ) : (
            <>
              <strong data-visible-count className="font-semibold text-zinc-900">{results.length}</strong>{" "}
              {studentsLabel(results.length)}
            </>
          )}
          {selectedTeacher ? <> · nastavnik: {selectedTeacher.name}</> : null}
          {selectedTerms.size ? (
            <> · termin: {TERMS.filter((t) => selectedTerms.has(t.key)).map((t) => t.label).join(", ")}</>
          ) : null}
          {selectedGroups.size ? <> · grupe: {sortGroups(selectedGroups).join(", ")}</> : null}
        </p>
        {selectedTeacher && canReport ? (
          <button type="button" onClick={() => setDialog({ kind: "missing" })} className={BUTTON.secondary}>
            Nedostaje učenik
          </button>
        ) : null}
      </div>

      {selectedTeacher && !opinions.available ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          Unos mišljenja trenutno nije moguć: {opinions.message}
        </p>
      ) : null}

      {results.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center">
          <p className="font-medium text-zinc-900">
            {tokens.length
              ? `Nema učenika koji odgovaraju pretrazi „${query.trim()}”${groupFilterActive ? " uz izabrani filter" : ""}.`
              : groupFilterActive
                ? "Nema učenika za izabrani termin i grupe."
                : "Nema učenika u ovom spisku."}
          </p>
          {tokens.length && selectedTeacher ? (
            <p className="mt-1 text-sm text-zinc-600">Pretraga je ograničena na učenike nastavnika {selectedTeacher.name}.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {tokens.length ? (
              <button type="button" onClick={() => changeQuery("")} className={BUTTON.secondary}>
                Obriši pretragu
              </button>
            ) : null}
            {groupFilterActive ? (
              <button
                type="button"
                onClick={() => changeFilter({ groups: new Set(), terms: new Set() })}
                className={BUTTON.secondary}
              >
                Poništi filter
              </button>
            ) : null}
            {selectedTeacher ? (
              <button type="button" onClick={() => changeTeacher(ALL)} className={BUTTON.secondary}>
                Prikaži sve učenike
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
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
                selectedTeacher && canReport ? () => setDialog({ kind: "extra", studentId: student.id }) : undefined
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
    </AppFrame>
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
  const name = (
    <>
      {student.firstName} <span className="font-semibold">{student.lastName}</span>
    </>
  );
  const hasFields = store !== null && assignments.length > 0;

  return (
    // Laptop: name column left, opinion fields right. Phone: fields below the name.
    // "Prijavi višak" sits at the bottom of the student's container.
    <li
      data-student-id={student.id}
      className={`grid gap-3 px-4 ${hasFields ? "py-4 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-x-6" : "py-2.5"}`}
    >
      {/* Without opinion fields (Svi učenici) name and chips share one line to keep the long list compact. */}
      <div
        className={`flex min-w-0 ${hasFields ? "flex-col items-start gap-1.5" : "flex-wrap items-center gap-x-3 gap-y-1"}`}
      >
        {onOpenPreview ? (
          <button
            type="button"
            onClick={() => onOpenPreview(student.id)}
            className="rounded-sm text-left text-[15px] leading-snug text-zinc-900 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
          >
            {name}
          </button>
        ) : (
          <p className="text-[15px] leading-snug text-zinc-900">{name}</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={CHIP}>Grupa {student.group || "—"}</span>
          {assignments.map((a) => (
            <span key={a.category} className={CATEGORY_CHIP}>
              {assignmentLabel(a)}
            </span>
          ))}
        </div>
      </div>

      {hasFields ? (
        <div className="flex min-w-0 flex-col gap-5">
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

      {onReportExtra ? (
        <div className="flex justify-end border-t border-zinc-100 pt-2 md:col-span-2">
          <button type="button" onClick={onReportExtra} className={BUTTON.quiet}>
            Prijavi višak
          </button>
        </div>
      ) : null}
    </li>
  );
}

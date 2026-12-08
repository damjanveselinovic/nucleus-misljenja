import { connection } from "next/server";
import { accessConfig, getSession } from "@/lib/auth/session";
import { getOpinionPeriod, type OpinionPeriod } from "@/lib/opinions/period";
import { loadCurrentOpinions } from "@/lib/opinions/repository";
import { listReports } from "@/lib/reports/repository";
import { loadRoster } from "@/lib/students/load";
import { LoginForm } from "./login-form";
import { StudentBrowser, type OpinionsProp, type ReportsProp } from "./student-browser";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

async function loadOpinions(period: OpinionPeriod): Promise<OpinionsProp> {
  try {
    return { available: true, initial: await loadCurrentOpinions(period.id) };
  } catch (error) {
    // Never echo the error itself: it may describe the connection.
    console.error("[opinions] load failed:", error instanceof Error ? error.message : error);
    return {
      available: false,
      message: process.env.DATABASE_URL
        ? "baza mišljenja nije dostupna. Proverite vezu i osvežite stranicu."
        : "DATABASE_URL nije podešen u .env.local.",
    };
  }
}

async function loadReports(period: OpinionPeriod): Promise<ReportsProp> {
  try {
    return { available: true, initial: await listReports(period.id) };
  } catch (error) {
    console.error("[reports] load failed:", error instanceof Error ? error.message : error);
    return { available: false };
  }
}

/**
 * Checks the session first; only then reads the workbook, current opinions and
 * (for the admin) roster reports, and hands them to the client UI.
 */
export async function StudentDirectory({ searchParams }: { searchParams: SearchParams }) {
  // Request time only: neither the workbook nor the database is read during the build.
  await connection();

  const config = accessConfig();
  if (!config.ok) {
    return (
      <Notice title="Pristup nije podešen.">
        <p>{config.reason} Dok to nije ispravljeno, podaci nisu dostupni.</p>
      </Notice>
    );
  }
  let session;
  try {
    session = await getSession();
  } catch (error) {
    console.error("[auth] session check failed:", error instanceof Error ? error.message : error);
    return (
      <Notice title="Prijava trenutno nije moguća.">
        <p>Server ne može da proveri prijavu (baza nije dostupna). Pokušajte ponovo za nekoliko trenutaka.</p>
      </Notice>
    );
  }
  if (!session) return <LoginForm />;

  const isAdmin = session.role === "admin";
  const period = getOpinionPeriod();
  const [result, opinions, reports, params] = await Promise.all([
    loadRoster(),
    loadOpinions(period),
    // Reports are admin-only: teachers never receive the list.
    isAdmin ? loadReports(period) : Promise.resolve<ReportsProp>({ available: false }),
    searchParams,
  ]);

  if (result.status === "missing") {
    return (
      <Notice title="Excel fajl sa spiskom učenika nije pronađen.">
        <p>
          Za lokalni razvoj postavite fajl na putanju{" "}
          <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.9em] dark:bg-white/10">
            {result.relativePath}
          </code>{" "}
          (u korenu projekta, list „List1”) i osvežite stranicu. Folder <code>data/private/</code> se ne čuva u gitu.
        </p>
      </Notice>
    );
  }

  if (result.status === "error") {
    return (
      <Notice title="Spisak učenika nije moguće učitati.">
        <p>{result.message}</p>
      </Notice>
    );
  }

  const { students, teachers, warnings } = result.roster;
  if (warnings.length) console.warn(`[nukleus-mis] Upozorenja pri čitanju Excela:\n${warnings.join("\n")}`);

  return (
    <>
      <p className="-mt-3 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        Mišljenja za period: <strong className="text-zinc-900 dark:text-zinc-100">{period.label}</strong>
        {period.isOverride ? (
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
            PROBNI PERIOD (OPINION_PERIOD)
          </span>
        ) : null}
      </p>
      {process.env.NODE_ENV !== "production" && warnings.length > 0 ? (
        <details className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <summary className="cursor-pointer font-medium">Upozorenja pri čitanju Excela ({warnings.length})</summary>
          <ul className="mt-2 list-disc pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <StudentBrowser
        students={students}
        teachers={teachers}
        initialQuery={firstParam(params.q)}
        initialTeacherKey={firstParam(params.nastavnik)}
        opinions={opinions}
        reports={reports}
        role={session.role}
      />
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      <p className="mb-1 font-semibold">{title}</p>
      {children}
    </div>
  );
}

import { connection } from "next/server";
import { accessConfig, getSession } from "@/lib/auth/session";
import { getOpinionPeriod, type OpinionPeriod } from "@/lib/opinions/period";
import { loadCurrentOpinions } from "@/lib/opinions/repository";
import { listReports } from "@/lib/reports/repository";
import { loadRoster } from "@/lib/students/load";
import { AppFrame, AppHeader } from "./app-header";
import { CenteredScreen, LoginScreen } from "./login-screen";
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
      <CenteredScreen title="Nukleus Mis">
        <Notice title="Pristup nije podešen.">
          <p>{config.reason} Dok to nije ispravljeno, podaci nisu dostupni.</p>
        </Notice>
      </CenteredScreen>
    );
  }
  let session;
  try {
    session = await getSession();
  } catch (error) {
    console.error("[auth] session check failed:", error instanceof Error ? error.message : error);
    return (
      <CenteredScreen title="Nukleus Mis">
        <Notice title="Prijava trenutno nije moguća.">
          <p>Server ne može da proveri prijavu (baza nije dostupna). Pokušajte ponovo za nekoliko trenutaka.</p>
        </Notice>
      </CenteredScreen>
    );
  }
  if (!session) return <LoginScreen />;

  const isAdmin = session.role === "admin";
  const period = getOpinionPeriod();
  const [result, opinions, reports, params] = await Promise.all([
    loadRoster(),
    loadOpinions(period),
    // Reports are admin-only: teachers never receive the list.
    isAdmin ? loadReports(period) : Promise.resolve<ReportsProp>({ available: false }),
    searchParams,
  ]);

  const header = <AppHeader role={session.role} periodLabel={period.label} isTestPeriod={period.isOverride} />;

  if (result.status === "missing") {
    return (
      <AppFrame>
        {header}
        <Notice title="Excel šablon sa spiskom učenika nije pronađen.">
          <p>{result.message}</p>
        </Notice>
      </AppFrame>
    );
  }

  if (result.status === "error") {
    return (
      <AppFrame>
        {header}
        <Notice title="Spisak učenika nije moguće učitati.">
          <p>{result.message}</p>
        </Notice>
      </AppFrame>
    );
  }

  const { students, teachers, warnings } = result.roster;
  if (warnings.length) console.warn(`[nukleus-mis] Upozorenja pri čitanju Excela:\n${warnings.join("\n")}`);

  return (
    <>
      {process.env.NODE_ENV !== "production" && warnings.length > 0 ? (
        <details className="mx-auto mt-4 w-full max-w-6xl rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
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
        initialGroups={firstParam(params.grupe).split(",").map((g) => g.trim().toUpperCase()).filter(Boolean)}
        initialTerms={firstParam(params.termin).split(",").map((t) => t.trim()).filter(Boolean)}
        opinions={opinions}
        reports={reports}
        role={session.role}
        periodLabel={period.label}
        isTestPeriod={period.isOverride}
      />
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="alert" className="w-full rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="mb-1 font-semibold">{title}</p>
      {children}
    </div>
  );
}

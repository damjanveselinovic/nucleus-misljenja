import { connection } from "next/server";
import { getSession } from "@/lib/auth/session";
import { buildFilledWorkbook } from "@/lib/export/filled-workbook";
import { getOpinionPeriod } from "@/lib/opinions/period";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * GET /api/tabela — the full filled workbook for the active period.
 * Always built per request from the current template and database; never cached.
 */
export async function GET() {
  // Outside the try: during the build this stops prerendering, and that
  // signal must reach Next.js rather than be handled as an export error.
  await connection();
  try {
    // Admin only, checked here as well: the route is reachable directly.
    const session = await getSession();
    if (!session) {
      return Response.json({ message: "Prijava je istekla ili ne postoji. Prijavite se ponovo." }, { status: 401, headers: NO_STORE });
    }
    if (session.role !== "admin") {
      return Response.json({ message: "Preuzimanje tabele je dostupno samo administratoru." }, { status: 403, headers: NO_STORE });
    }
    const result = await buildFilledWorkbook(getOpinionPeriod());
    if (result.status === "unavailable") {
      return Response.json({ message: result.message }, { status: 503, headers: NO_STORE });
    }
    if (result.status === "invalid") {
      return Response.json({ message: result.message, problems: result.problems }, { status: 409, headers: NO_STORE });
    }
    return new Response(result.data, {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${result.fileName}"`,
        "X-Opinions-Written": String(result.written),
      },
    });
  } catch (error) {
    // Never echo the error itself: database errors may describe the connection.
    console.error("[export] failed:", error instanceof Error ? error.message : error);
    return Response.json(
      { message: "Tabela trenutno ne može da se napravi (greška servera ili baze). Pokušajte ponovo." },
      { status: 500, headers: NO_STORE },
    );
  }
}

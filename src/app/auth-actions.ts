"use server";

import { logIn, logOut } from "@/lib/auth/session";

export type LoginFormState = { status: "idle" } | { status: "error"; message: string };

/**
 * Login form action. On success the session cookie is set, which makes
 * Next.js re-render the current page with the signed-in view.
 */
export async function loginAction(_prev: LoginFormState, formData: FormData): Promise<LoginFormState> {
  const code = formData.get("code");
  if (typeof code !== "string" || !code || code.length > 200) {
    return { status: "error", message: "Unesite pristupni kod." };
  }
  try {
    const result = await logIn(code);
    return result.status === "ok" ? { status: "idle" } : { status: "error", message: result.message };
  } catch (error) {
    // Never echo the error itself: it may describe the database connection.
    console.error("[auth] login failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Prijava trenutno nije moguća (greška servera). Pokušajte ponovo." };
  }
}

export async function logoutAction(): Promise<void> {
  try {
    await logOut();
  } catch (error) {
    console.error("[auth] logout failed:", error instanceof Error ? error.message : error);
    throw new Error("Odjava nije uspela. Pokušajte ponovo.");
  }
}

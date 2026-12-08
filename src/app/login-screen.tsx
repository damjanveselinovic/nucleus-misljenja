import type { ReactNode } from "react";
import { LoginForm } from "./login-form";
import { Logo } from "./logo";

/**
 * Full-screen centred block with the logo on top. Used for the login form and
 * for messages shown before sign-in (e.g. access not configured).
 */
export function CenteredScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh w-full items-center justify-center px-5 py-10">
      <div className="flex w-full max-w-sm flex-col items-center gap-10">
        <h1 className="sr-only">{title}</h1>
        <Logo priority className="h-auto w-60 max-w-full sm:w-72" />
        {children}
      </div>
    </main>
  );
}

export function LoginScreen() {
  return (
    <CenteredScreen title="Prijava">
      <LoginForm />
    </CenteredScreen>
  );
}

"use client";

import { useActionState, useId } from "react";
import { loginAction, type LoginFormState } from "./auth-actions";
import { ALERT, BUTTON, LABEL } from "./ui";

/** The single login form: one access code decides the role. */
export function LoginForm() {
  const id = useId();
  const [state, formAction, pending] = useActionState<LoginFormState, FormData>(loginAction, { status: "idle" });
  const hasError = state.status === "error";

  return (
    <form action={formAction} className="flex w-full flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className={LABEL}>
          Pristupni kod
        </label>
        <input
          id={id}
          name="code"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          maxLength={200}
          disabled={pending}
          aria-invalid={hasError}
          aria-describedby={hasError ? `${id}-error` : undefined}
          className={`h-12 w-full rounded-md border bg-white px-4 text-base text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-900/10 disabled:bg-zinc-50 ${
            hasError ? "border-red-400 focus:border-red-600" : "border-zinc-300 hover:border-zinc-400 focus:border-zinc-900"
          }`}
        />
      </div>
      {hasError ? (
        <p id={`${id}-error`} role="alert" className={ALERT.error}>
          {state.message}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={BUTTON.large}>
        {pending ? "Provera…" : "Uđi"}
      </button>
    </form>
  );
}

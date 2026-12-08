"use client";

import { useActionState, useId } from "react";
import { loginAction, type LoginFormState } from "./auth-actions";

/** The single login screen: one access code decides the role. */
export function LoginForm() {
  const id = useId();
  const [state, formAction, pending] = useActionState<LoginFormState, FormData>(loginAction, { status: "idle" });

  return (
    <form action={formAction} className="flex max-w-sm flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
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
          aria-describedby={state.status === "error" ? `${id}-error` : undefined}
          className="h-12 w-full rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        />
      </div>
      {state.status === "error" ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 items-center justify-center rounded-md border border-sky-700 bg-sky-700 px-4 text-base font-medium text-white hover:bg-sky-800 disabled:cursor-wait disabled:opacity-70 dark:border-sky-500 dark:bg-sky-600"
      >
        {pending ? "Provera…" : "Uđi"}
      </button>
    </form>
  );
}

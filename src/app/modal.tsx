"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { BUTTON } from "./ui";

/**
 * Native modal <dialog>: focus trap, Escape and backdrop click close it.
 * Mount it to open; `onClose` runs on every way of closing.
 */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "md",
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current.close();
      }}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100%-2rem)] ${size === "lg" ? "max-w-3xl" : "max-w-xl"} rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-zinc-900/30`}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-zinc-900">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={() => ref.current?.close()} className={`${BUTTON.quiet} -mr-2 -mt-1`}>
            Zatvori
          </button>
        </header>
        <div className="flex flex-col gap-4 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <footer className="flex flex-wrap items-center gap-3 border-t border-zinc-200 bg-zinc-50 px-5 py-3">{footer}</footer>
        ) : null}
      </div>
    </dialog>
  );
}

/** Closes the nearest open dialog (for "Otkaži"/"Zatvori" buttons inside a Modal). */
export function closeDialog(element: HTMLElement) {
  element.closest("dialog")?.close();
}

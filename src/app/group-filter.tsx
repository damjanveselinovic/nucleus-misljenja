"use client";

import { useEffect, useId, useRef, useState } from "react";
import { TERMS } from "@/lib/students/groups";
import { BUTTON } from "./ui";

function FilterIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-4">
      <path d="M3 4.5h14l-5.5 6.5v4.5l-3 1.5v-6L3 4.5Z" strokeLinejoin="round" />
    </svg>
  );
}

export interface FilterSelection {
  groups: Set<string>;
  terms: Set<string>;
}

/**
 * Filter button next to the search field. Opens a menu with "Termin" (class
 * times) above the individual groups; several of each may be selected, and
 * "Poništi filter" clears both. The options are the same for every teacher
 * and the groups come in list order.
 */
export function GroupFilter({
  options,
  selected,
  selectedTerms,
  onChange,
}: {
  /** All groups found in column G, already in list order. */
  options: string[];
  selected: ReadonlySet<string>;
  selectedTerms: ReadonlySet<string>;
  onChange: (next: FilterSelection) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const count = selected.size + selectedTerms.size;

  // Close on outside click and on Escape (focus returns to the button).
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(set: ReadonlySet<string>, value: string): Set<string> {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  }
  const toggleGroup = (g: string) => onChange({ groups: toggle(selected, g), terms: new Set(selectedTerms) });
  const toggleTerm = (t: string) => onChange({ groups: new Set(selected), terms: toggle(selectedTerms, t) });

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={count ? `Filter po terminu i grupama, izabrano: ${count}` : "Filter po terminu i grupama"}
        onClick={() => setOpen((o) => !o)}
        className={`${BUTTON.secondary} h-10 ${count ? "border-zinc-900" : ""}`}
      >
        <FilterIcon />
        <span className="hidden sm:inline">Filter</span>
        {count ? (
          <span data-group-count={count} className="inline-flex min-w-5 items-center justify-center rounded-full bg-zinc-900 px-1.5 text-xs font-semibold tabular-nums text-white">
            {count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={menuId}
          role="group"
          aria-label="Filter"
          className="absolute right-0 top-full z-20 mt-2 flex w-[min(22rem,calc(100vw-3rem))] flex-col rounded-lg border border-zinc-200 bg-white shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2">
            <p className="text-sm font-semibold text-zinc-900">
              Filter {count ? <span className="font-normal text-zinc-500">· izabrano {count}</span> : null}
            </p>
            <button
              type="button"
              onClick={() => onChange({ groups: new Set(), terms: new Set() })}
              disabled={!count}
              className={BUTTON.quiet}
            >
              Poništi filter
            </button>
          </div>
          <div className="max-h-[min(26rem,60dvh)] overflow-y-auto">
            <fieldset className="border-b border-zinc-200 p-2">
              <legend className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Termin</legend>
              <ul className="mt-1 grid gap-1">
                {TERMS.map((term) => (
                  <li key={term.key}>
                    <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm text-zinc-900 hover:bg-zinc-100 has-[:checked]:bg-zinc-100 has-[:checked]:font-semibold">
                      <input
                        type="checkbox"
                        checked={selectedTerms.has(term.key)}
                        onChange={() => toggleTerm(term.key)}
                        className="size-4 shrink-0 accent-zinc-900"
                      />
                      <span>
                        {term.label} <span className="font-normal text-zinc-500">· {term.range}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <fieldset className="p-2">
              <legend className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Grupe</legend>
              <ul className="mt-1 grid grid-cols-3 gap-1 sm:grid-cols-4">
                {options.map((group) => (
                  <li key={group}>
                    <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-zinc-900 hover:bg-zinc-100 has-[:checked]:bg-zinc-100 has-[:checked]:font-semibold">
                      <input
                        type="checkbox"
                        checked={selected.has(group)}
                        onChange={() => toggleGroup(group)}
                        className="size-4 accent-zinc-900"
                      />
                      {group}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>
          <div className="flex justify-end border-t border-zinc-200 px-3 py-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              className={BUTTON.primary}
            >
              Gotovo
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

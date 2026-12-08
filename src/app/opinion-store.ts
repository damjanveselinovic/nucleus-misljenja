/**
 * Client-side state for opinion fields. Lives above the student list so that
 * drafts, autosave timers and in-flight saves survive rows being filtered out
 * by search or by switching teacher.
 */
import {
  normalizeBody,
  opinionKey,
  type SavedOpinion,
  type SaveOpinionInput,
  type SaveOpinionResult,
} from "@/lib/opinions/types";
import { randomUuid } from "@/lib/client-utils";
import type { CategoryKey } from "@/lib/students/types";

export const AUTOSAVE_DELAY_MS = 1000;

export type SaveStatus =
  | "idle" // nothing typed, nothing saved
  | "dirty" // unsaved changes, autosave scheduled
  | "saving"
  | "saved"
  | "unchanged" // save requested, text equals the saved version
  | "empty" // field is empty; nothing is saved or deleted
  | "error" // save failed; text kept, retry offered
  | "conflict"; // someone saved a newer version; text kept

export interface OpinionEntry {
  /** Latest version known to this window. */
  saved: SavedOpinion | null;
  draft: string;
  /** Field is editable: no opinion yet, or "Izmeni" was confirmed. */
  editing: boolean;
  confirmingEdit: boolean;
  /** One edit session = one version; autosaves within it refine that version. */
  editSession: string | null;
  teacherKey: string | null;
  status: SaveStatus;
  message: string | null;
  /** The newer version that caused a conflict. */
  conflict: SavedOpinion | null;
}

export interface OpinionRef {
  studentId: string;
  category: CategoryKey;
}

type SaveFn = (input: SaveOpinionInput) => Promise<SaveOpinionResult>;

const newEditSession = randomUuid;

const UNSAVED: ReadonlySet<SaveStatus> = new Set(["dirty", "saving", "error", "conflict"]);

export class OpinionStore {
  private entries = new Map<string, OpinionEntry>();
  private listeners = new Set<() => void>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private inFlight = new Set<string>();
  private rerun = new Set<string>();

  constructor(
    private readonly initial: Record<string, SavedOpinion>,
    private readonly save: SaveFn,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get = (ref: OpinionRef): OpinionEntry => {
    const key = opinionKey(ref.studentId, ref.category);
    let entry = this.entries.get(key);
    if (!entry) {
      const saved = this.initial[key] ?? null;
      entry = {
        saved,
        draft: saved?.body ?? "",
        editing: !saved,
        confirmingEdit: false,
        editSession: null,
        teacherKey: null,
        status: saved ? "saved" : "idle",
        message: null,
        conflict: null,
      };
      this.entries.set(key, entry);
    }
    return entry;
  };

  hasUnsaved(): boolean {
    return [...this.entries.values()].some((e) => UNSAVED.has(e.status));
  }

  setDraft(ref: OpinionRef, draft: string, teacherKey: string) {
    const entry = this.get(ref);
    if (!entry.editing) return;
    const base = { draft, teacherKey, editSession: entry.editSession ?? newEditSession() };
    if (entry.status === "conflict") {
      // Keep the conflict visible; nothing autosaves until the user decides.
      this.update(ref, base);
      return;
    }
    const body = normalizeBody(draft);
    if (!body) {
      this.clearTimer(ref);
      this.update(ref, { ...base, status: "empty", message: null });
    } else if (entry.saved && body === entry.saved.body) {
      this.clearTimer(ref);
      this.update(ref, { ...base, status: "saved", message: null });
    } else {
      this.update(ref, { ...base, status: "dirty", message: null });
      this.schedule(ref);
    }
  }

  /** "Sačuvaj" button and "Pokušaj ponovo": same path as autosave, now. */
  saveNow(ref: OpinionRef) {
    this.clearTimer(ref);
    void this.run(ref);
  }

  requestEdit(ref: OpinionRef) {
    this.update(ref, { confirmingEdit: true });
  }

  cancelEdit(ref: OpinionRef) {
    this.update(ref, { confirmingEdit: false });
  }

  /** Opens an existing opinion for editing; the next save creates a new version. */
  confirmEdit(ref: OpinionRef, teacherKey: string) {
    const entry = this.get(ref);
    this.update(ref, {
      editing: true,
      confirmingEdit: false,
      editSession: newEditSession(),
      teacherKey,
      draft: entry.saved?.body ?? entry.draft,
      status: entry.saved ? "saved" : "idle",
      message: null,
    });
  }

  /** Conflict: save my text as a new version on top of the newer one. */
  keepMine(ref: OpinionRef) {
    const entry = this.get(ref);
    this.update(ref, {
      saved: entry.conflict ?? entry.saved,
      conflict: null,
      editSession: newEditSession(),
      status: "dirty",
      message: null,
    });
    this.saveNow(ref);
  }

  /** Conflict: discard my text and show the newer version. */
  takeTheirs(ref: OpinionRef) {
    const entry = this.get(ref);
    const latest = entry.conflict ?? entry.saved;
    this.clearTimer(ref);
    this.update(ref, {
      saved: latest,
      conflict: null,
      draft: latest?.body ?? "",
      editing: !latest,
      editSession: null,
      status: latest ? "saved" : "idle",
      message: null,
    });
  }

  private async run(ref: OpinionRef) {
    const key = opinionKey(ref.studentId, ref.category);
    if (this.inFlight.has(key)) {
      this.rerun.add(key);
      return;
    }
    const entry = this.get(ref);
    if (!entry.editing || entry.status === "conflict") return;

    const body = normalizeBody(entry.draft);
    if (!body) {
      this.update(ref, { status: "empty", message: null });
      return;
    }
    if (entry.saved && body === entry.saved.body) {
      this.update(ref, { status: "unchanged", message: null });
      return;
    }
    if (!entry.teacherKey || !entry.editSession) return;

    this.inFlight.add(key);
    this.update(ref, { status: "saving", message: null });
    let result: SaveOpinionResult;
    try {
      result = await this.save({
        studentId: ref.studentId,
        category: ref.category,
        teacherKey: entry.teacherKey,
        body,
        expectedRevision: entry.saved?.revision ?? 0,
        editSession: entry.editSession,
      });
    } catch {
      result = { status: "error", message: "Nema veze sa serverom." };
    } finally {
      this.inFlight.delete(key);
    }

    const now = this.get(ref);
    switch (result.status) {
      case "saved":
      case "unchanged": {
        const stillDirty = normalizeBody(now.draft) !== result.opinion.body;
        this.update(ref, {
          saved: result.opinion,
          status: stillDirty ? "dirty" : result.status,
          message: null,
        });
        if (stillDirty && this.rerun.delete(key)) void this.run(ref);
        return;
      }
      case "conflict":
        this.rerun.delete(key);
        this.clearTimer(ref);
        this.update(ref, { status: "conflict", conflict: result.latest, message: null });
        return;
      default:
        this.rerun.delete(key);
        this.update(ref, { status: "error", message: result.message });
    }
  }

  private schedule(ref: OpinionRef) {
    this.clearTimer(ref);
    const key = opinionKey(ref.studentId, ref.category);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        void this.run(ref);
      }, AUTOSAVE_DELAY_MS),
    );
  }

  private clearTimer(ref: OpinionRef) {
    const key = opinionKey(ref.studentId, ref.category);
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
  }

  private update(ref: OpinionRef, patch: Partial<OpinionEntry>) {
    const key = opinionKey(ref.studentId, ref.category);
    this.entries.set(key, { ...this.get(ref), ...patch });
    for (const listener of this.listeners) listener();
  }
}

"use client";

import Dexie, { type Table } from "dexie";
import type { WorkoutDraft } from "@/lib/domain/workout";

/**
 * The workout being logged, kept in the browser's IndexedDB so it survives a
 * closed tab, a crash or no signal (§14, §28). `synced_at` records when the
 * server last had this version.
 */
export interface StoredDraft {
  id: string;
  user_id: string;
  draft: WorkoutDraft;
  synced_at: string | null;
}

class LocalDb extends Dexie {
  workoutDrafts!: Table<StoredDraft, string>;

  constructor() {
    super("getjacked");
    this.version(1).stores({ workoutDrafts: "id, user_id" });
  }
}

let db: LocalDb | null = null;
function local(): LocalDb | null {
  if (typeof indexedDB === "undefined") return null;
  db ??= new LocalDb();
  return db;
}

/** The signed-in owner's unfinished workout on this device, if any (newest first). */
export async function loadDraft(userId: string): Promise<StoredDraft | null> {
  const rows = (await local()?.workoutDrafts.where("user_id").equals(userId).toArray()) ?? [];
  rows.sort((a, b) => b.draft.updated_at.localeCompare(a.draft.updated_at));
  return rows[0] ?? null;
}

export async function saveDraft(row: StoredDraft): Promise<void> {
  await local()?.workoutDrafts.put(row);
}

export async function markSynced(id: string, updatedAt: string): Promise<void> {
  const store = local();
  if (!store) return;
  await store.transaction("rw", store.workoutDrafts, async () => {
    const row = await store.workoutDrafts.get(id);
    // Only mark synced if nothing changed while the save was on its way.
    if (row && row.draft.updated_at === updatedAt) await store.workoutDrafts.put({ ...row, synced_at: updatedAt });
  });
}

export async function removeDraft(id: string): Promise<void> {
  await local()?.workoutDrafts.delete(id);
}

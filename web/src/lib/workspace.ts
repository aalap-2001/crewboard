import { collection, doc, getDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { setBoardMembers } from "./firestore";
import { WORKSPACE_ID } from "./items";
import { STEP } from "./position";
import { DEFAULT_COLUMNS, type BoardDoc } from "./types";

/** Stands in for the workspace where screens look boards up by id (it isn't in any board list). */
export const WORKSPACE_STUB = { id: WORKSPACE_ID, name: "Tickets", description: "", memberIds: [], labels: [] } as unknown as BoardDoc;

/**
 * Epics, features, stories and bugs live in one shared workspace that has no place on the Boards
 * page: it is a hidden board that every active person belongs to, with the four statuses
 * To Do, In Progress, Testing and Done.
 */
export async function ensureWorkspace(uid: string, memberIds: string[]) {
  const ref = doc(db, "boards", WORKSPACE_ID);
  if ((await getDoc(ref)).exists()) return;
  const batch = writeBatch(db);
  batch.set(ref, {
    name: "Tickets",
    description: "Shared workspace for epics, features, stories and bugs.",
    memberIds: Array.from(new Set([uid, ...memberIds])).slice(0, 100),
    labels: [],
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  DEFAULT_COLUMNS.forEach((c, i) =>
    batch.set(doc(collection(db, "boards", WORKSPACE_ID, "columns")), { name: c.name, isDone: c.isDone, position: (i + 1) * STEP, createdAt: serverTimestamp() })
  );
  await batch.commit();
}

/** Adds anyone who isn't in the workspace yet, so everyone can see its items. */
export async function syncWorkspaceMembers(uid: string, activeIds: string[]) {
  const s = await getDoc(doc(db, "boards", WORKSPACE_ID));
  if (!s.exists()) return;
  const current = (s.data().memberIds ?? []) as string[];
  const missing = activeIds.filter((id) => !current.includes(id));
  if (!missing.length) return;
  await setBoardMembers(uid, WORKSPACE_ID, [...current, ...missing].slice(0, 100), true);
}

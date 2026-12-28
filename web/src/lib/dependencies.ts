import type { ColumnDoc, TaskDoc } from "./types";

export const MAX_DEPENDENCIES = 20;

const isDone = (t: TaskDoc, columns: Map<string, ColumnDoc>) => t.done || !!columns.get(t.columnId)?.isDone;

/** The tasks this one is waiting on, still open. */
export function blockersOf(task: TaskDoc, byId: Map<string, TaskDoc>, columns: Map<string, ColumnDoc>): TaskDoc[] {
  return (task.dependsOn ?? [])
    .map((id) => byId.get(id))
    .filter((t): t is TaskDoc => !!t && !t.deleted && !isDone(t, columns));
}

/** Tasks that wait on this one. */
export const dependentsOf = (taskId: string, tasks: TaskDoc[]) => tasks.filter((t) => !t.deleted && (t.dependsOn ?? []).includes(taskId));

/** True when `candidateId` already waits on `taskId`, directly or through others: depending on it would make a loop. */
export function wouldLoop(taskId: string, candidateId: string, byId: Map<string, TaskDoc>): boolean {
  const seen = new Set<string>();
  const stack = [candidateId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of byId.get(id)?.dependsOn ?? []) stack.push(d);
  }
  return false;
}

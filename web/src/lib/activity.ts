import type { ActivityChange, TaskDoc } from "./types";

function setDiff(before: string[] = [], after: string[] = []) {
  const b = new Set(before);
  const a = new Set(after);
  return { added: after.filter((x) => !b.has(x)), removed: before.filter((x) => !a.has(x)) };
}

/** Short plain-text excerpt of a comment for the activity log (mentions shown as @Name). */
export function commentSnippet(body: string): string {
  const plain = body.replace(/@\[([^\]]+)\]\(user:[^)]+\)/g, "@$1").replace(/\s+/g, " ").trim();
  return plain.length > 120 ? plain.slice(0, 117) + "…" : plain;
}

/**
 * Human-meaningful differences between two versions of a task (same rules as the original
 * server-side log). Ignores bookkeeping: position, updatedAt/By, memberIds, commentCount, done, mentions.
 */
export function diffTask(b: TaskDoc, a: TaskDoc): ActivityChange[] {
  const out: ActivityChange[] = [];
  if (b.title !== a.title) out.push({ field: "title", from: b.title, to: a.title });
  if (b.columnId !== a.columnId) out.push({ field: "column", from: b.columnId, to: a.columnId });
  if ((b.itemType ?? "task") !== (a.itemType ?? "task")) out.push({ field: "itemType", from: b.itemType ?? "task", to: a.itemType ?? "task" });
  if ((b.parentId ?? null) !== (a.parentId ?? null)) out.push({ field: "parent", from: b.parentId ?? null, to: a.parentId ?? null });
  if ((b.ownerId ?? b.createdBy) !== (a.ownerId ?? a.createdBy)) out.push({ field: "owner", from: b.ownerId ?? b.createdBy, to: a.ownerId ?? a.createdBy });
  if ((b.productId ?? null) !== (a.productId ?? null)) out.push({ field: "product", from: b.productId ?? null, to: a.productId ?? null });
  if (b.priority !== a.priority) out.push({ field: "priority", from: b.priority, to: a.priority });
  if ((b.dueDate ?? null) !== (a.dueDate ?? null)) out.push({ field: "dueDate", from: b.dueDate ?? null, to: a.dueDate ?? null });
  if ((b.startDate ?? null) !== (a.startDate ?? null)) out.push({ field: "startDate", from: b.startDate ?? null, to: a.startDate ?? null });
  const deps = setDiff(b.dependsOn ?? [], a.dependsOn ?? []);
  if (deps.added.length || deps.removed.length) out.push({ field: "dependsOn", ...deps });
  if ((b.description ?? "") !== (a.description ?? "")) {
    out.push({ field: "description", action: !b.description?.trim() ? "added" : !a.description?.trim() ? "removed" : undefined });
  }

  const assignees = setDiff(b.assigneeIds, a.assigneeIds);
  if (assignees.added.length || assignees.removed.length) out.push({ field: "assignees", ...assignees });

  const labels = setDiff(b.labelIds, a.labelIds);
  if (labels.added.length || labels.removed.length) out.push({ field: "labels", ...labels });

  const bItems = new Map((b.checklist ?? []).map((i) => [i.id, i]));
  const aItems = new Map((a.checklist ?? []).map((i) => [i.id, i]));
  for (const [id, item] of aItems) {
    const prev = bItems.get(id);
    if (!prev) {
      out.push({ field: "checklist", action: "added", text: item.text });
      if (item.assigneeId) out.push({ field: "checklist", action: "assigned", text: item.text, to: item.assigneeId });
    }
    else {
      if (prev.text !== item.text) out.push({ field: "checklist", action: "renamed", from: prev.text, text: item.text });
      if (prev.done !== item.done) out.push({ field: "checklist", action: item.done ? "checked" : "unchecked", text: item.text });
      if ((prev.assigneeId ?? null) !== (item.assigneeId ?? null)) {
        out.push({ field: "checklist", action: item.assigneeId ? "assigned" : "unassigned", text: item.text, from: prev.assigneeId ?? null, to: item.assigneeId ?? null });
      }
    }
  }
  for (const [id, item] of bItems) if (!aItems.has(id)) out.push({ field: "checklist", action: "removed", text: item.text });

  const bUc = new Map((b.useCases ?? []).map((u) => [u.id, u]));
  const aUc = new Map((a.useCases ?? []).map((u) => [u.id, u]));
  for (const [id, u] of aUc) {
    const prev = bUc.get(id);
    if (!prev) out.push({ field: "useCases", action: "added", text: u.title });
    else if (prev.title !== u.title || prev.details !== u.details) out.push({ field: "useCases", action: "edited", text: u.title });
  }
  for (const [id, u] of bUc) if (!aUc.has(id)) out.push({ field: "useCases", action: "removed", text: u.title });

  const bAtt = new Map((b.attachments ?? []).map((x) => [x.id, x]));
  const aAtt = new Map((a.attachments ?? []).map((x) => [x.id, x]));
  const attAdded = [...aAtt.values()].filter((x) => !bAtt.has(x.id)).map((x) => x.title || x.url);
  const attRemoved = [...bAtt.values()].filter((x) => !aAtt.has(x.id)).map((x) => x.title || x.url);
  if (attAdded.length || attRemoved.length) out.push({ field: "attachments", added: attAdded, removed: attRemoved });

  return out.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as ActivityChange);
}

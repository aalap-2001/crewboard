import type { BoardDoc, ColumnDoc, Priority, TaskDoc, UserDoc } from "./types";
import { PRIORITY_LABELS } from "./types";
import { createTasks, type TaskSeed } from "./firestore";
import { endPosition } from "./position";

/** Column headers shared by the download and the upload, in this order. */
export const EXCEL_HEADERS = [
  "Title",
  "List",
  "Priority",
  "Due date",
  "Owners",
  "Labels",
  "Description",
  "Checklist",
  "Links",
  "Created",
  "Last updated",
] as const;

const MAX_ROWS = 500;

function safeFileName(name: string) {
  return name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "board";
}

/** Excel stores wall-clock values: write calendar dates as UTC midnight, timestamps as local time. */
function excelDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function excelLocalTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
}

function plainDescription(md: string) {
  // Mentions are stored as @[Name](user:uid); show them as @Name in Excel.
  return md.replace(/@\[([^\]]+)\]\(user:[^)]+\)/g, "@$1");
}

/** Downloads every task on the board as an .xlsx file (one row per task). */
export async function downloadBoardXlsx(board: BoardDoc, columns: ColumnDoc[], tasks: TaskDoc[], usersById: Map<string, UserDoc>) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const colIndex = new Map(columns.map((c, i) => [c.id, i]));
  const colName = new Map(columns.map((c) => [c.id, c.name]));
  const labelName = new Map(board.labels.map((l) => [l.id, l.name]));
  const sorted = tasks.filter((t) => !t.deleted).sort(
    (a, b) => (colIndex.get(a.columnId) ?? 99) - (colIndex.get(b.columnId) ?? 99) || a.position - b.position
  );

  const header = EXCEL_HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const }));
  const rows = sorted.map((t) => [
    { value: t.title, type: String },
    { value: colName.get(t.columnId) ?? "", type: String },
    { value: PRIORITY_LABELS[t.priority], type: String },
    t.dueDate ? { value: excelDate(t.dueDate), type: Date, format: "yyyy-mm-dd" } : null,
    { value: t.assigneeIds.map((id) => usersById.get(id)?.email ?? "").filter(Boolean).join(", "), type: String },
    { value: t.labelIds.map((id) => labelName.get(id) ?? "").filter(Boolean).join(", "), type: String },
    { value: plainDescription(t.description), type: String, wrap: true },
    { value: t.checklist.map((c) => `${c.done ? "[x]" : "[ ]"} ${c.text}`).join("\n"), type: String, wrap: true },
    { value: t.attachments.map((a) => (a.title && a.title !== a.url ? `${a.title} | ${a.url}` : a.url)).join("\n"), type: String, wrap: true },
    t.createdAt ? { value: excelLocalTime(t.createdAt.toDate()), type: Date, format: "yyyy-mm-dd hh:mm" } : null,
    t.updatedAt ? { value: excelLocalTime(t.updatedAt.toDate()), type: Date, format: "yyyy-mm-dd hh:mm" } : null,
  ]);

  await writeXlsxFile([header, ...rows], {
    sheet: "Tasks",
    stickyRowsCount: 1,
    columns: [{ width: 40 }, { width: 16 }, { width: 10 }, { width: 12 }, { width: 30 }, { width: 22 }, { width: 50 }, { width: 36 }, { width: 36 }, { width: 17 }, { width: 17 }],
  }).toFile(`${safeFileName(board.name)} - Crewboard.xlsx`);
}

export interface ImportPlan {
  seeds: TaskSeed[];
  warnings: string[];
  skipped: number;
}

const str = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();
const splitList = (v: unknown) => str(v).split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const norm = (s: string) => s.trim().toLowerCase();

function toISODate(v: unknown): string | null | "invalid" {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    // Excel dates come back as UTC midnight (sometimes a millisecond off), so round to the day.
    v = new Date(Math.round(v.getTime() / 86_400_000) * 86_400_000);
    const d = v as Date;
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  const s = str(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // DD/MM/YYYY
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "invalid";
}

function toPriority(v: unknown): Priority {
  const s = norm(str(v));
  const hit = (Object.keys(PRIORITY_LABELS) as Priority[]).find((p) => p === s || norm(PRIORITY_LABELS[p]) === s);
  return hit ?? "medium";
}

let idCounter = 0;
const newLocalId = () => `${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Reads an .xlsx in the download's format and works out which tasks to add.
 * Nothing is written yet — the caller shows the summary, then calls importTasks().
 */
export async function planXlsxImport(
  file: File,
  board: BoardDoc,
  columns: ColumnDoc[],
  tasks: TaskDoc[],
  members: UserDoc[]
): Promise<ImportPlan> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as unknown[][];
  if (!rows.length) return { seeds: [], warnings: ["The file is empty."], skipped: 0 };

  const head = rows[0].map((h) => norm(str(h)));
  const col = (name: string) => head.indexOf(norm(name));
  const iTitle = col("Title");
  if (iTitle < 0) {
    return { seeds: [], warnings: ["No “Title” column found. Download the board to Excel first and use that file as the template."], skipped: 0 };
  }
  const [iList, iPrio, iDue, iOwners, iLabels, iDesc, iCheck, iLinks] = ["List", "Priority", "Due date", "Owners", "Labels", "Description", "Checklist", "Links"].map(col);

  const listByName = new Map(columns.map((c) => [norm(c.name), c]));
  const fallback = columns.find((c) => !c.isDone) ?? columns[0];
  const memberByKey = new Map<string, UserDoc>();
  members.forEach((m) => {
    memberByKey.set(norm(m.email), m);
    memberByKey.set(norm(m.displayName), m);
  });
  const labelByName = new Map(board.labels.map((l) => [norm(l.name), l.id]));
  const positions = new Map(columns.map((c) => [c.id, tasks.filter((t) => t.columnId === c.id).map((t) => t.position)]));

  const warnings: string[] = [];
  const unknownLists = new Set<string>();
  const unknownOwners = new Set<string>();
  const unknownLabels = new Set<string>();
  const seeds: TaskSeed[] = [];
  let skipped = 0;

  for (const [n, row] of rows.slice(1).entries()) {
    const get = (i: number) => (i >= 0 ? row[i] : null);
    const title = str(get(iTitle));
    if (!title) {
      if (row.some((v) => str(v))) skipped++;
      continue;
    }
    if (seeds.length >= MAX_ROWS) {
      warnings.push(`Only the first ${MAX_ROWS} tasks are added at a time.`);
      break;
    }
    const listName = str(get(iList));
    let list = listName ? listByName.get(norm(listName)) : undefined;
    if (!list) {
      if (listName) unknownLists.add(listName);
      list = fallback;
    }
    const due = toISODate(get(iDue));
    if (due === "invalid") warnings.push(`Row ${n + 2}: couldn't read the due date “${str(get(iDue))}”, left it empty.`);

    const assigneeIds = splitList(get(iOwners)).flatMap((o) => {
      const m = memberByKey.get(norm(o));
      if (!m) unknownOwners.add(o);
      return m ? [m.uid] : [];
    });
    const labelIds = splitList(get(iLabels)).flatMap((l) => {
      const id = labelByName.get(norm(l));
      if (!id) unknownLabels.add(l);
      return id ? [id] : [];
    });
    const checklist = str(get(iCheck))
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = /^(\[( |x|X)\]|✓|☑|☐|-|\*)\s*(.*)$/.exec(line);
        const done = !!m && (/x/i.test(m[2] ?? "") || m[1] === "✓" || m[1] === "☑");
        return { id: newLocalId(), text: (m ? m[3] : line).slice(0, 200), done };
      })
      .filter((c) => c.text);
    const attachments = str(get(iLinks))
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .flatMap((line) => {
        const [a, b] = line.includes(" | ") ? line.split(" | ") : [line, line];
        const url = (b ?? a).trim();
        return /^https?:\/\//i.test(url) ? [{ id: newLocalId(), url, title: (a ?? url).trim() }] : [];
      });

    const pos = positions.get(list.id) ?? [];
    const position = endPosition(pos);
    pos.push(position);
    positions.set(list.id, pos);

    seeds.push({
      columnId: list.id,
      columnIsDone: list.isDone,
      position,
      title,
      description: str(get(iDesc)),
      priority: toPriority(get(iPrio)),
      labelIds: [...new Set(labelIds)],
      dueDate: due === "invalid" ? null : due,
      assigneeIds: [...new Set(assigneeIds)],
      checklist,
      attachments,
    });
  }

  if (unknownLists.size) warnings.push(`No list called ${[...unknownLists].map((x) => `“${x}”`).join(", ")} — those tasks go to “${fallback.name}”.`);
  if (unknownOwners.size) warnings.push(`Not on this board, so not assigned: ${[...unknownOwners].join(", ")}.`);
  if (unknownLabels.size) warnings.push(`Labels that don't exist on this board were skipped: ${[...unknownLabels].join(", ")}.`);
  if (skipped) warnings.push(`${skipped} row${skipped === 1 ? "" : "s"} without a title ${skipped === 1 ? "was" : "were"} skipped.`);
  return { seeds, warnings, skipped };
}

export function importTasks(uid: string, board: BoardDoc, plan: ImportPlan) {
  return createTasks(uid, board, plan.seeds);
}

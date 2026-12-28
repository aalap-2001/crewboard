import type { TaskDoc } from "./types";

export const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 0 = best. null = no match. IDs match as typed ("EP-3", "ep3"), a bare number matches that number, names match anywhere. */
export function rankOf(needle: string, digits: boolean, key: string, title: string): number | null {
  const k = normKey(key);
  const n = normKey(needle);
  if (key && n) {
    if (k === n) return 0;
    if (digits && key.endsWith(`-${n}`)) return 1;
    if (k.startsWith(n) && n.length >= 2) return 2;
  }
  const t = title.toLowerCase();
  const q = needle.trim().toLowerCase();
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 4;
  return null;
}

/** Filters items by an ID or part of a name, best match first. An empty search keeps the order it was given. */
export function searchItems<T extends Pick<TaskDoc, "key" | "title">>(items: T[], query: string): T[] {
  const q = query.trim();
  if (!q) return items;
  const digits = /^\d+$/.test(q);
  const ranked: { it: T; r: number; i: number }[] = [];
  items.forEach((it, i) => {
    const r = rankOf(q, digits, it.key ?? "", it.title);
    if (r !== null) ranked.push({ it, r, i });
  });
  return ranked.sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it);
}

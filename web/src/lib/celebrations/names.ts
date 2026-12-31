import { THEMES } from "./themes";
import type { Theme } from "./types";

/**
 * Finds the look for a festival name, whatever the spelling.
 *
 * Festival names reach OneDesk from Excel sheets typed by different people (Sankranti, Sankranthi, Makara Sankranti),
 * in English letters for words from many languages. So names are first "folded" into one sound-alike spelling
 * (capitals, accents, doubled letters, th/dh/bh, w/v, ee/i and so on all disappear), and then compared with
 * the aliases of every look: exact, whole words, contained, and finally a small typo allowance.
 */

/** Words that say nothing about which festival it is. */
const NOISE = new Set(["festival", "celebration", "celebrations", "puja", "pooja", "pujan", "poojai", "pujo", "the", "of", "sri", "shri", "sree", "day", "holiday", "observance", "utsav", "utsavam", "habba", "panduga", "pandaga", "parv", "parb", "maha", "mela"]);

function foldToken(token: string): string {
  let s = token;
  s = s.replace(/w/g, "v");
  s = s.replace(/(.)\1+/g, "$1");
  s = s.replace(/chh/g, "ch").replace(/sh/g, "s").replace(/([kgjtdpbc])h/g, "$1");
  s = s.replace(/e/g, "i").replace(/o/g, "u").replace(/y/g, "i");
  s = s.replace(/(.)\1+/g, "$1");
  s = s.replace(/a$/, "").replace(/h$/, "");
  return s;
}

/** Lowercase, no accents, no punctuation or years: the words of one name. */
function words(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/'/g, "")
    .replace(/\b\d{1,4}\b/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function foldedWords(name: string, dropNoise = true): string[] {
  const ws = words(name);
  const kept = dropNoise ? ws.filter((w) => !NOISE.has(w)) : ws;
  return (kept.length ? kept : ws).map(foldToken).filter(Boolean);
}

/** A name as one spelling-proof key. Used to remember an admin's choice of look for a festival. */
export function nameKey(name: string): string {
  return foldedWords(name).join("");
}

/** The separate festival names inside one cell, for example "Vijayadashami / Dussehra" or "Pongal (Thai Pongal)". */
function segments(name: string): string[] {
  return name
    .split(/[/|;,()]|\s+-\s+|\s+(?:or|and|&)\s+/i)
    .map((s) => s.trim())
    .filter((s) => /[a-z]/i.test(s));
}

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

interface AliasKey {
  theme: Theme;
  tokens: string[];
  joined: string;
}

let INDEX: AliasKey[] | null = null;
function index(): AliasKey[] {
  if (INDEX) return INDEX;
  INDEX = [];
  for (const theme of THEMES) {
    for (const alias of new Set([theme.name, ...theme.aliases])) {
      const tokens = foldedWords(alias);
      if (!tokens.length) continue;
      INDEX.push({ theme, tokens, joined: tokens.join("") });
    }
  }
  return INDEX;
}

function allowed(len: number): number {
  return len >= 9 ? 2 : len >= 5 ? 1 : 0;
}

function contiguous(hay: string[], needle: string[]): boolean {
  if (needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    if (needle.every((n, k) => hay[i + k] === n)) return true;
  }
  return false;
}

/** How well one cell segment matches one alias. 0 is no match. */
function score(tokens: string[], joined: string, alias: AliasKey): number {
  if (joined === alias.joined) return 1000 + alias.joined.length;
  if (contiguous(tokens, alias.tokens)) return 600 + alias.joined.length;
  if (alias.joined.length >= 7 && joined.includes(alias.joined)) return 400 + alias.joined.length;
  const max = allowed(alias.joined.length);
  if (max > 0) {
    const d = distance(joined, alias.joined, max);
    if (d <= max) return 200 + alias.joined.length - d * 20;
    // A typo in one word of a longer name.
    // The words must start alike, so "gandhi" is not read as a misspelt "handi".
    if (alias.tokens.length === 1 && alias.joined.length >= 5) {
      for (const t of tokens) {
        if (t[0] !== alias.joined[0]) continue;
        const dd = distance(t, alias.joined, max);
        if (dd <= max) return 150 + alias.joined.length - dd * 20;
      }
    }
  }
  return 0;
}

export interface LookMatch {
  theme: Theme;
  /** 0 to 1: how sure the match is. Under 0.6 is worth a second look. */
  confidence: number;
}

/** The looks a festival name stands for, best first. One per separate name inside the text; empty if none are known. */
export function matchThemes(name: string): LookMatch[] {
  const found = new Map<string, number>();
  const parts = segments(name);
  for (const part of parts.length ? parts : [name]) {
    const tokens = foldedWords(part);
    if (!tokens.length) continue;
    const joined = tokens.join("");
    let best: { theme: Theme; s: number } | null = null;
    for (const alias of index()) {
      const s = score(tokens, joined, alias);
      if (s > 0 && (!best || s > best.s)) best = { theme: alias.theme, s };
    }
    if (best && (found.get(best.theme.id) ?? 0) < best.s) found.set(best.theme.id, best.s);
  }
  const themeIds = [...found.entries()].sort((a, b) => b[1] - a[1]);
  const byId = new Map(THEMES.map((t) => [t.id, t]));
  return themeIds.map(([id, s]) => ({ theme: byId.get(id)!, confidence: s >= 600 ? 1 : s >= 400 ? 0.8 : 0.55 }));
}

/** Whether two names mean the same holiday: "Sankranthi" and "Sankranti", "Christmas" and "Christmas Day", "Deepavali" and "Diwali". */
export function sameOccasion(a: string, b: string): boolean {
  // Holidays that go by two quite different names.
  const plain = (s: string) => s.replace(/\bmay\s*day\b|\bworkers['’]?s?\s*day\b/i, "Labour Day").replace(/\bx-?mas\b/i, "Christmas");
  [a, b] = [plain(a), plain(b)];
  // "New Year's Eve" is not "New Year's Day".
  if (/\beve\b/i.test(a) !== /\beve\b/i.test(b)) return false;
  const [x, y] = [nameKey(a), nameKey(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, t] = [matchThemes(a)[0], matchThemes(b)[0]];
  if (s && t && s.confidence >= 0.8 && t.confidence >= 0.8) return s.theme.id === t.theme.id;
  const max = allowed(Math.min(x.length, y.length));
  return x[0] === y[0] && distance(x, y, max) <= max;
}

/** The best single look, or null. */
export function matchTheme(name: string): Theme | null {
  return matchThemes(name)[0]?.theme ?? null;
}

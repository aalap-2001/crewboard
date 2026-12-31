import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { collection, getDocs, query, where } from "firebase/firestore";
import { addDaysISO } from "../dates";
import { db } from "../firebase";
import { normalizeSettings, type AnnouncementLite } from "./detect";
import { DEFAULT_SETTINGS, type CelebrationSettings } from "./types";

const ref = () => doc(db, "settings", "celebrations");

/** One read, for the banner at sign-in. A missing or unreadable document means the defaults. */
export async function getCelebrationSettings(): Promise<CelebrationSettings> {
  try {
    const s = await getDoc(ref());
    return s.exists() ? normalizeSettings(s.data()) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function watchCelebrationSettings(onNext: (s: CelebrationSettings) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(ref(), (s) => onNext(s.exists() ? normalizeSettings(s.data()) : DEFAULT_SETTINGS), onError);
}

export function saveCelebrationSettings(uid: string, s: CelebrationSettings) {
  return setDoc(ref(), { ...s, updatedBy: uid, updatedAt: serverTimestamp() });
}

/** Only today's and tomorrow's entries are read (a handful of documents), not the whole calendar. */
export async function getAnnouncementsFor(today: string): Promise<AnnouncementLite[]> {
  const col = collection(db, "announcements");
  const month = Number(today.slice(5, 7));
  const day = Number(today.slice(8, 10));
  const [dated, birthdays] = await Promise.all([
    getDocs(query(col, where("date", "in", [today, addDaysISO(today, 1)]))),
    getDocs(query(col, where("month", "==", month), where("day", "==", day))),
  ]);
  const seen = new Set<string>();
  const out: AnnouncementLite[] = [];
  for (const s of [...dated.docs, ...birthdays.docs]) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const d = s.data();
    out.push({ kind: d.kind, name: String(d.name ?? ""), date: String(d.date ?? ""), month: Number(d.month ?? 0), day: Number(d.day ?? 0) });
  }
  return out;
}

import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, where, addDoc, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";
import { idConverter } from "./firestore";
import type { NoticeDoc } from "./types";

const col = collection(db, "notices").withConverter(idConverter<NoticeDoc>());

export const NOTICE_DEFAULT_HOURS = 24;
/** The database refuses anything longer than this. */
export const NOTICE_MAX_DAYS = 30;

/** Announcements that haven't run out yet, soonest-to-expire first. Re-check `isLive` on a timer so an expired one drops off an open page. */
export function watchNotices(onNext: (n: NoticeDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(query(col, where("expiresAt", ">", Timestamp.now()), orderBy("expiresAt", "asc")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

export const isLive = (n: NoticeDoc, now = Date.now()) => n.expiresAt.toMillis() > now;

export function postNotice(author: { uid: string; displayName: string }, d: { title: string; body: string; expiresAt: Date }) {
  return addDoc(collection(db, "notices"), {
    title: d.title.trim().slice(0, 120),
    body: d.body.trim().slice(0, 2000),
    authorId: author.uid,
    authorName: author.displayName.slice(0, 80),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(d.expiresAt),
  });
}

export const deleteNotice = (id: string) => deleteDoc(doc(db, "notices", id));

/** Admin only: lets a person post announcements (or takes it away). */
export const setCanAnnounce = (uid: string, can: boolean) => updateDoc(doc(db, "users", uid), { canAnnounce: can, updatedAt: serverTimestamp() });

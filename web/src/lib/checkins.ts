import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where, type FirestoreError, type Timestamp, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";

export interface CheckInDoc {
  id: string;
  userId: string;
  /** YYYY-MM-DD, the day of the check-in in the person's own time zone. */
  date: string;
  checkedInAt: Timestamp | null;
}

const col = collection(db, "checkins");

/** Everyone's check-ins for one day, live. */
export function watchCheckIns(date: string, onNext: (c: CheckInDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(
    query(col, where("date", "==", date)),
    (s) => onNext(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckInDoc, "id">) }))),
    onError
  );
}

/** One check-in per person per day: the id is fixed, so a second tap can't add another. */
export function checkIn(uid: string, date: string) {
  return setDoc(doc(col, `${uid}_${date}`), { userId: uid, date, checkedInAt: serverTimestamp() });
}

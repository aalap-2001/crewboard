import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebase";

/**
 * "Yes, still working", said from the email. The alerts script (alerts-script/) reads it before it checks someone out after
 * 9 hours. In Google Chat the same question is answered in the chat itself. `checkInId` is the check-in it was asked about.
 */
export const answerStillWorking = (uid: string, checkInId: string) => setDoc(doc(db, "stillWorking", uid), { checkInId, at: serverTimestamp() });

import { deleteApp, initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, getAuth, sendPasswordResetEmail, signOut, updateProfile } from "firebase/auth";
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type FirestoreError, type Unsubscribe } from "firebase/firestore";
import { auth, db, firebaseConfig } from "./firebase";
import { idConverter } from "./firestore";
import type { InviteDoc, Role } from "./types";
import { appUrl } from "@/auth/AuthProvider";

const invitesCol = collection(db, "invites").withConverter(idConverter<InviteDoc>());

export function watchInvites(onNext: (i: InviteDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(invitesCol, (s) => onNext(s.docs.map((d) => d.data())), onError);
}

function randomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") + "Aa1!";
}

/** Sends (or re-sends) Firebase's "set your password" email to an invited address. */
async function sendSetPasswordEmail(email: string) {
  await sendPasswordResetEmail(auth, email, { url: appUrl("/login") });
}

/**
 * Invites someone without an account (admins only). Records the invite (their role), creates
 * their sign-in account with a throwaway password from a separate Firebase instance so the
 * admin stays signed in, then emails them a link to choose their own password.
 * Returns "sent", or "resent" when the address already had a sign-in account but no profile.
 */
export async function inviteUser(adminUid: string, emailRaw: string, displayName: string, role: Role, designation = ""): Promise<"sent" | "resent"> {
  const email = emailRaw.trim().toLowerCase();
  await setDoc(doc(db, "invites", email), {
    email,
    displayName: displayName.trim().slice(0, 80),
    designation: designation.trim().slice(0, 80),
    role,
    invitedBy: adminUid,
    createdAt: serverTimestamp(),
    lastSentAt: serverTimestamp(),
  });

  const secondary = initializeApp(firebaseConfig, `invite-${Date.now()}`);
  let result: "sent" | "resent" = "sent";
  try {
    const secAuth = getAuth(secondary);
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, email, randomPassword());
      if (displayName.trim()) await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) });
      await signOut(secAuth);
    } catch (err) {
      if ((err as { code?: string }).code !== "auth/email-already-in-use") throw err;
      result = "resent"; // started signing up before, or invited earlier: just send the link again
    }
  } finally {
    await deleteApp(secondary).catch(() => undefined);
  }
  await sendSetPasswordEmail(email);
  return result;
}

export async function resendInvite(invite: InviteDoc) {
  await sendSetPasswordEmail(invite.email);
  await updateDoc(doc(db, "invites", invite.id), { lastSentAt: serverTimestamp() });
}

/** Removes a pending invite from the list (their role reverts to member if they still join). */
export const cancelInvite = (invite: InviteDoc) => deleteDoc(doc(db, "invites", invite.id));

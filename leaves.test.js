// Run with: npm run test:rules   (from the repo root; starts the Firestore emulator)
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";

let env;
const ts = Timestamp.fromDate(new Date("2026-01-01"));
/** Today in India plus n days, as YYYY-MM-DD. */
const day = (n) => new Date(Date.now() + 330 * 60_000 + n * 86_400_000).toISOString().slice(0, 10);
const leave = (applicantId, start, end) => ({
  applicantId, approverId: "boss", type: "casual", startDate: day(start), endDate: day(end), halfDay: false,
  status: "approved", cancelRequested: false, decidedAt: ts, createdAt: ts, updatedAt: ts,
});
const as = (uid) => env.authenticatedContext(uid).firestore();
const ask = (uid, id) => updateDoc(doc(as(uid), `leaves/${id}`), { cancelRequested: true, updatedAt: serverTimestamp() });
const cancel = (uid, id) => updateDoc(doc(as(uid), `leaves/${id}`), { status: "cancelled", updatedAt: serverTimestamp() });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-crewboard-leaves",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role] of [["emp", "member"], ["boss", "member"], ["admin1", "admin"]]) {
      await setDoc(doc(db, `users/${uid}`), { uid, role, active: true, displayName: uid, email: `${uid}@crew.test` });
    }
    await setDoc(doc(db, "leaves/past"), leave("emp", -5, -3));
    await setDoc(doc(db, "leaves/running"), leave("emp", -1, 2));
    await setDoc(doc(db, "leaves/today"), leave("emp", 0, 1));
    await setDoc(doc(db, "leaves/next"), leave("emp", 3, 4));
    await setDoc(doc(db, "leaves/adminPast"), leave("admin1", -5, -3));
  });
});

describe("cancelling approved leave", () => {
  test("the employee can ask only while no day has passed", async () => {
    await assertSucceeds(ask("emp", "next"));
    await assertSucceeds(ask("emp", "today"));
    await assertFails(ask("emp", "running"));
    await assertFails(ask("emp", "past"));
  });
  test("nobody cancels their own past leave, admins included; the approver can cancel leave that's running", async () => {
    await assertFails(cancel("emp", "past"));
    await assertFails(cancel("admin1", "adminPast"));
    await assertSucceeds(cancel("boss", "running"));
  });
});

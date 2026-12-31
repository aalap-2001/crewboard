import { Bytes, collection, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc, where, writeBatch, type FirestoreError, type Unsubscribe } from "firebase/firestore";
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

export const NOTICE_IMAGE_ACCEPT = ".png,.jpg,.jpeg,image/png,image/jpeg";
const MAX_PICKED = 15 * 1024 * 1024;
/** A picture is kept in one document, which can hold just under 1 MB. */
const MAX_STORED = 850_000;
const MAX_SIDE = 1600;

export interface NoticeImage {
  bytes: Uint8Array;
  contentType: "image/png" | "image/jpeg";
  width: number;
  height: number;
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

/** Checks a chosen PNG or JPEG really is a picture, and makes big ones smaller so they open quickly for everyone. */
export async function prepareNoticeImage(file: File): Promise<NoticeImage> {
  if (!/\.(png|jpe?g)$/i.test(file.name) || !["image/png", "image/jpeg"].includes(file.type)) throw new Error("Choose a PNG, JPG or JPEG image.");
  if (file.size > MAX_PICKED) throw new Error("That image is over 15 MB. Choose a smaller one.");
  let pic: ImageBitmap;
  try {
    pic = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("That file couldn't be opened as an image. Try another one.");
  }
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    for (const side of [MAX_SIDE, 1200, 900]) {
      const scale = Math.min(1, side / Math.max(pic.width, pic.height));
      canvas.width = Math.max(1, Math.round(pic.width * scale));
      canvas.height = Math.max(1, Math.round(pic.height * scale));
      // A small PNG stays a PNG (sharp text, see-through parts). Everything is redrawn, which also drops a photo's location data.
      const tries: ["image/png" | "image/jpeg", number?][] = file.type === "image/png" ? [["image/png"], ["image/jpeg", 0.86], ["image/jpeg", 0.72]] : [["image/jpeg", 0.86], ["image/jpeg", 0.72]];
      for (const [type, quality] of tries) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (type === "image/jpeg") {
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(pic, 0, 0, canvas.width, canvas.height);
        const blob = await toBlob(canvas, type, quality);
        if (blob && blob.size <= MAX_STORED) return { bytes: new Uint8Array(await blob.arrayBuffer()), contentType: type, width: canvas.width, height: canvas.height };
      }
    }
  } finally {
    pic.close();
  }
  throw new Error("That image couldn't be made small enough. Try another one.");
}

const imageRef = (noticeId: string) => doc(db, "notices", noticeId, "image", "main");

/** The picture of an announcement, or null when it has gone. */
export async function loadNoticeImage(noticeId: string): Promise<Blob | null> {
  const d = (await getDoc(imageRef(noticeId))).data();
  return d ? new Blob([(d.data as Bytes).toUint8Array()], { type: d.contentType === "image/png" ? "image/png" : "image/jpeg" }) : null;
}

/** The announcement and its picture are saved together, so nobody sees one without the other. */
export async function postNotice(author: { uid: string; displayName: string }, d: { title: string; body: string; expiresAt: Date; image?: NoticeImage | null }) {
  const ref = doc(collection(db, "notices"));
  const batch = writeBatch(db);
  batch.set(ref, {
    title: d.title.trim().slice(0, 120),
    body: d.body.trim().slice(0, 2000),
    authorId: author.uid,
    authorName: author.displayName.slice(0, 80),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(d.expiresAt),
    ...(d.image ? { image: { width: d.image.width, height: d.image.height } } : {}),
  });
  if (d.image) batch.set(imageRef(ref.id), { data: Bytes.fromUint8Array(d.image.bytes), contentType: d.image.contentType, uploadedBy: author.uid });
  await batch.commit();
}

export async function deleteNotice(n: NoticeDoc) {
  const batch = writeBatch(db);
  if (n.image) batch.delete(imageRef(n.id));
  batch.delete(doc(db, "notices", n.id));
  await batch.commit();
}

/** Admin only: lets a person post announcements (or takes it away). */
export const setCanAnnounce = (uid: string, can: boolean) => updateDoc(doc(db, "users", uid), { canAnnounce: can, updatedAt: serverTimestamp() });

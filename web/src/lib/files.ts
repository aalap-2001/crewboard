import {
  Bytes,
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { idConverter, logActivity } from "./firestore";
import type { TaskFileDoc } from "./types";

/**
 * Task files are stored in Firestore itself (Cloud Storage needs the paid plan): a metadata doc
 * plus the bytes split into chunks under 1 MB. Limits are enforced again in firestore.rules.
 */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CHUNK_BYTES = 900_000;

const ALLOWED_EXT = [
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "rtf", "odt", "ods", "odp",
  "png", "jpg", "jpeg", "gif", "webp", "zip",
];
export const ACCEPT_ATTR = ALLOWED_EXT.map((e) => "." + e).join(",");

/** Types safe to open in a browser tab; everything else is downloaded. */
const VIEWABLE = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain"]);

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

/** Returns a message if the file can't be uploaded, otherwise null. */
export function checkFile(file: File): string | null {
  if (!ALLOWED_EXT.includes(ext(file.name))) return `“${file.name}” isn't a supported type. Upload PDF, Word, Excel, PowerPoint, text, CSV, image or ZIP files.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_FILE_BYTES) return `“${file.name}” is ${formatBytes(file.size)}. Files can be up to ${formatBytes(MAX_FILE_BYTES)}.`;
  return null;
}

const filesCol = (taskId: string) => collection(db, "tasks", taskId, "files").withConverter(idConverter<TaskFileDoc>());

export function watchFiles(taskId: string, onNext: (f: TaskFileDoc[]) => void, onError: (e: FirestoreError) => void): Unsubscribe {
  return onSnapshot(query(filesCol(taskId), orderBy("createdAt")), (s) => onNext(s.docs.map((d) => d.data())), onError);
}

/** Uploads one file to a task, with an Activity entry, in a single atomic batch. */
export async function uploadFile(uid: string, taskId: string, file: File) {
  const problem = checkFile(file);
  if (problem) throw new Error(problem);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkCount = Math.ceil(bytes.length / CHUNK_BYTES);
  const name = file.name.slice(0, 200);
  const ref = doc(collection(db, "tasks", taskId, "files"));
  const batch = writeBatch(db);
  batch.set(ref, {
    name,
    size: bytes.length,
    contentType: (file.type || "application/octet-stream").slice(0, 200),
    chunkCount,
    uploadedBy: uid,
    createdAt: serverTimestamp(),
  });
  for (let i = 0; i < chunkCount; i++) {
    batch.set(doc(ref, "chunks", String(i)), { i, uploadedBy: uid, data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)) });
  }
  batch.update(doc(db, "tasks", taskId), { fileCount: increment(1), updatedBy: uid, updatedAt: serverTimestamp() });
  logActivity(batch, uid, taskId, { type: "updated", changes: [{ field: "files", added: [name], removed: [] }] });
  await batch.commit();
}

/** Removes a file (its uploader or an admin), recorded in the task's Activity. */
export async function removeFile(uid: string, taskId: string, file: TaskFileDoc) {
  const ref = doc(db, "tasks", taskId, "files", file.id);
  const batch = writeBatch(db);
  for (let i = 0; i < file.chunkCount; i++) batch.delete(doc(ref, "chunks", String(i)));
  batch.delete(ref);
  batch.update(doc(db, "tasks", taskId), { fileCount: increment(-1), updatedBy: uid, updatedAt: serverTimestamp() });
  logActivity(batch, uid, taskId, { type: "updated", changes: [{ field: "files", added: [], removed: [file.name] }] });
  await batch.commit();
}

async function loadBlob(taskId: string, file: TaskFileDoc, viewable: boolean) {
  const s = await getDocs(query(collection(db, "tasks", taskId, "files", file.id, "chunks"), orderBy("i")));
  const parts = s.docs.map((d) => (d.data().data as Bytes).toUint8Array());
  return new Blob(parts, { type: viewable ? file.contentType : "application/octet-stream" });
}

/** Opens PDFs, images and text in a new tab; downloads anything else. */
export async function openFile(taskId: string, file: TaskFileDoc) {
  const viewable = VIEWABLE.has(file.contentType);
  // Open the tab first (inside the click) so pop-up blockers allow it.
  const win = viewable ? window.open("", "_blank") : null;
  const blob = await loadBlob(taskId, file, viewable);
  const url = URL.createObjectURL(blob);
  if (win) {
    win.location.href = url;
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFile(taskId: string, file: TaskFileDoc) {
  const blob = await loadBlob(taskId, file, false);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

import {
  Bytes,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { checkFile, CHUNK_BYTES, formatBytes, VIEWABLE } from "./files";

// ---------- types ----------
export type ChannelKind = "channel" | "dm";

export interface ChannelDoc {
  id: string;
  /** "channel" has a name; "dm" is a private chat between two people. */
  kind: ChannelKind;
  name: string;
  topic: string;
  /** Private channels and direct messages are visible only to their members. */
  private: boolean;
  memberIds: string[];
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  lastMessageAt: Timestamp | null;
  lastMessageBy: string | null;
  lastMessagePreview: string;
  /** The call room for this conversation, created the first time someone starts a call. */
  callRoom?: string | null;
  callStartedAt?: Timestamp | null;
}

/** A file sent in a message. Its bytes are stored in the message's "files" subcollection, in chunks. */
export interface AttachmentMeta {
  id: string;
  name: string;
  size: number;
  contentType: string;
  chunkCount: number;
}

export interface MessageDoc {
  id: string;
  authorId: string;
  body: string;
  kind: "text" | "call";
  callRoom?: string | null;
  attachments?: AttachmentMeta[];
  edited: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface EventDoc {
  id: string;
  title: string;
  description: string;
  start: Timestamp;
  end: Timestamp;
  allDay: boolean;
  /** Everyone who sees the event, the creator included. */
  attendeeIds: string[];
  createdBy: string;
  callRoom: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

type OnError = (e: FirestoreError) => void;

const channelsCol = collection(db, "channels");
const eventsCol = collection(db, "events");

const channelOf = (id: string, d: Record<string, unknown>) => ({ id, ...d }) as ChannelDoc;

/** The conversation id for two people, the same whichever of them opens it first. */
export const dmId = (a: string, b: string) => {
  const [x, y] = [a, b].sort();
  return `dm_${x}_${y}`;
};

/** A hard-to-guess room name for a call. Only people who can see the conversation or event learn it. */
export function newRoom(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `onedesk-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** The call page for a room, with the person's name filled in. */
export function callUrl(room: string, name: string) {
  return `https://meet.jit.si/${room}#userInfo.displayName=${encodeURIComponent(JSON.stringify(name))}`;
}

/** A channel name as people type it ("Product Team!") turned into "product-team". */
export const slugChannelName = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 40);

// ---------- channels ----------
/** Channels and direct messages the person is in. */
export function watchMyChannels(uid: string, onNext: (c: ChannelDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(channelsCol, where("memberIds", "array-contains", uid)),
    (s) => onNext(s.docs.map((d) => channelOf(d.id, d.data()))),
    onError
  );
}

/** Every public channel, joined or not, for "Browse channels". */
export function watchPublicChannels(onNext: (c: ChannelDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(channelsCol, where("kind", "==", "channel"), where("private", "==", false)),
    (s) => onNext(s.docs.map((d) => channelOf(d.id, d.data()))),
    onError
  );
}

export async function createChannel(uid: string, c: { name: string; topic: string; private: boolean; memberIds: string[] }): Promise<string> {
  const ref = doc(channelsCol);
  const memberIds = c.private ? [...new Set([uid, ...c.memberIds])].slice(0, 200) : [uid];
  await setDoc(ref, {
    kind: "channel",
    name: slugChannelName(c.name),
    topic: c.topic.trim().slice(0, 200),
    private: c.private,
    memberIds,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMessageAt: null,
    lastMessageBy: null,
    lastMessagePreview: "",
  });
  return ref.id;
}

/** Opens the direct message with someone, creating it the first time. */
export async function openDm(uid: string, otherId: string, existing: ChannelDoc[]): Promise<string> {
  const id = dmId(uid, otherId);
  if (existing.some((c) => c.id === id)) return id;
  try {
    await setDoc(doc(channelsCol, id), {
      kind: "dm",
      name: "",
      topic: "",
      private: true,
      memberIds: [uid, otherId].sort(),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastMessageAt: null,
      lastMessageBy: null,
      lastMessagePreview: "",
    });
  } catch {
    // The other person may have opened it a moment ago; opening it is still right.
  }
  return id;
}

export const joinChannel = (uid: string, channelId: string) =>
  updateDoc(doc(channelsCol, channelId), { memberIds: arrayUnion(uid), updatedAt: serverTimestamp() });

export const leaveChannel = (uid: string, channelId: string) =>
  updateDoc(doc(channelsCol, channelId), { memberIds: arrayRemove(uid), updatedAt: serverTimestamp() });

export const addChannelMembers = (channelId: string, ids: string[]) =>
  updateDoc(doc(channelsCol, channelId), { memberIds: arrayUnion(...ids), updatedAt: serverTimestamp() });

export const editChannel = (channelId: string, patch: { name?: string; topic?: string }) =>
  updateDoc(doc(channelsCol, channelId), {
    ...(patch.name !== undefined ? { name: slugChannelName(patch.name) } : {}),
    ...(patch.topic !== undefined ? { topic: patch.topic.trim().slice(0, 200) } : {}),
    updatedAt: serverTimestamp(),
  });

export const deleteChannel = (channelId: string) => deleteDoc(doc(channelsCol, channelId));

// ---------- messages ----------
/** The latest `max` messages, oldest first. */
export function watchMessages(channelId: string, max: number, onNext: (m: MessageDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(collection(db, "channels", channelId, "messages"), orderBy("createdAt", "desc"), limit(max)),
    (s) => onNext(s.docs.map((d) => ({ id: d.id, ...d.data() }) as MessageDoc).reverse()),
    onError
  );
}

const preview = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 120);

export const MAX_ATTACHMENTS = 3;
/** Everything in one message goes out as one write, so the total is capped below the 10 MB request limit. */
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;

/** Returns a message if these files can't be sent together, otherwise null. */
export function checkAttachments(files: File[]): string | null {
  if (files.length > MAX_ATTACHMENTS) return `You can attach up to ${MAX_ATTACHMENTS} files to one message.`;
  for (const f of files) {
    const problem = checkFile(f);
    if (problem) return problem;
  }
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return `Files in one message can add up to ${formatBytes(MAX_TOTAL_BYTES)}. Send them in separate messages.`;
  return null;
}

const escapeRe = (t: string) => t.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");

/** An alert for every member of a channel (@all). It is saved once; the notification job writes to each person. */
export const EVERYONE = "everyone";

/** Most alerts for named people one message can start. The database counts every lookup in one write, so this stays small. */
const MAX_ALERTS = 3;

/**
 * Who is told about a message: the other person in a direct message, and in a channel everyone for "@all", or the
 * members named as "@Full Name" (or "@FirstName" when only one member has that first name).
 */
export function alertRecipients(uid: string, channel: ChannelDoc, text: string, people: { uid: string; displayName: string; active: boolean }[]) {
  const others = channel.memberIds.filter((id) => id !== uid);
  if (channel.kind === "dm") return others.slice(0, 1).map((id) => ({ id, mention: false }));
  const lower = text.toLowerCase();
  if (others.length && /(^|[^\p{L}\p{N}@._-])@(all|everyone)(?![\p{L}\p{N}])/u.test(lower)) return [{ id: EVERYONE, mention: true }];
  const members = others.map((id) => people.find((p) => p.uid === id)).filter((p): p is (typeof people)[number] => !!p?.active && !!p.displayName);
  const named = (n: string) => new RegExp(`@${escapeRe(n.toLowerCase())}(?![\\p{L}\\p{N}])`, "u").test(lower);
  return members
    .filter((p) => {
      const first = p.displayName.split(/\s+/)[0];
      const firstIsUnique = members.filter((m) => m.displayName.split(/\s+/)[0].toLowerCase() === first.toLowerCase()).length === 1;
      return named(p.displayName) || (firstIsUnique && named(first));
    })
    .slice(0, MAX_ALERTS)
    .map((p) => ({ id: p.uid, mention: true }));
}

/**
 * Saves a message (with any files) and moves the conversation to the top, in one write. It also leaves a short alert
 * for each person it is for, which becomes a Google Chat message and an email. Neither has any message text in it.
 */
export async function sendMessage(uid: string, channel: ChannelDoc, body: string, files: File[] = [], people: { uid: string; displayName: string; active: boolean }[] = []) {
  const channelId = channel.id;
  const problem = checkAttachments(files);
  if (problem) throw new Error(problem);
  const text = body.trim().slice(0, 4000);
  const batch = writeBatch(db);
  for (const r of alertRecipients(uid, channel, text, people)) {
    batch.set(doc(collection(db, "notifications")), {
      recipientId: r.id,
      type: "huddle",
      alsoMentioned: r.mention,
      actorId: uid,
      taskId: channelId,
      boardId: "",
      // A public channel's name may be shown; a direct message or private channel is never named.
      taskTitle: channel.kind === "channel" && !channel.private ? channel.name.slice(0, 40) : "",
      boardName: channel.kind === "dm" ? "dm" : channel.private ? "private" : "public",
      source: "huddle",
      commentId: null,
      snippet: "",
      read: false,
      readAt: null,
      emailStatus: "pending",
      createdAt: serverTimestamp(),
    });
  }
  const msgRef = doc(collection(db, "channels", channelId, "messages"));
  const attachments: AttachmentMeta[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const chunkCount = Math.ceil(bytes.length / CHUNK_BYTES);
    const fileRef = doc(collection(msgRef, "files"));
    const meta = { name: file.name.slice(0, 200), size: bytes.length, contentType: (file.type || "application/octet-stream").slice(0, 200), chunkCount };
    batch.set(fileRef, { ...meta, uploadedBy: uid, createdAt: serverTimestamp() });
    for (let i = 0; i < chunkCount; i++) {
      batch.set(doc(fileRef, "chunks", String(i)), { i, uploadedBy: uid, data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)) });
    }
    attachments.push({ id: fileRef.id, ...meta });
  }
  batch.set(msgRef, {
    authorId: uid,
    body: text,
    kind: "text",
    ...(attachments.length ? { attachments } : {}),
    edited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(channelsCol, channelId), {
    lastMessageAt: serverTimestamp(),
    lastMessageBy: uid,
    lastMessagePreview: preview(text || `Sent ${attachments.length === 1 ? attachments[0].name : `${attachments.length} files`}`),
    updatedAt: serverTimestamp(),
  });
  return batch.commit();
}

/** Opens a PDF, image or text file in a new tab; downloads anything else. */
export async function openAttachment(channelId: string, messageId: string, a: AttachmentMeta) {
  const viewable = VIEWABLE.has(a.contentType);
  // Open the tab first (inside the click) so pop-up blockers allow it.
  const win = viewable ? window.open("", "_blank") : null;
  try {
    const s = await getDocs(query(collection(db, "channels", channelId, "messages", messageId, "files", a.id, "chunks"), orderBy("i")));
    const blob = new Blob(s.docs.map((d) => (d.data().data as Bytes).toUint8Array()), { type: viewable ? a.contentType : "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else {
      const link = document.createElement("a");
      link.href = url;
      link.download = a.name;
      link.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    win?.close();
    throw e;
  }
}

/** Starts (or restarts) a call: posts a "Join" card in the conversation and returns the room. */
export async function startCall(uid: string, channel: ChannelDoc, name: string): Promise<string> {
  const room = channel.callRoom ?? newRoom();
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "channels", channel.id, "messages")), {
    authorId: uid,
    body: `${name} started a call`,
    kind: "call",
    callRoom: room,
    edited: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(channelsCol, channel.id), {
    callRoom: room,
    callStartedAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessageBy: uid,
    lastMessagePreview: "Started a call",
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return room;
}

export const editMessage = (channelId: string, messageId: string, body: string) =>
  updateDoc(doc(db, "channels", channelId, "messages", messageId), {
    body: body.trim().slice(0, 4000),
    edited: true,
    updatedAt: serverTimestamp(),
  });

/** Deletes a message and, with it, the bytes of any files it carried. */
export function deleteMessage(channelId: string, m: MessageDoc) {
  const batch = writeBatch(db);
  const ref = doc(db, "channels", channelId, "messages", m.id);
  for (const a of m.attachments ?? []) {
    const f = doc(ref, "files", String(a.id));
    for (let i = 0; i < Number(a.chunkCount); i++) batch.delete(doc(f, "chunks", String(i)));
    batch.delete(f);
  }
  batch.delete(ref);
  return batch.commit();
}

/** Marks the conversation's call as over, so its "Join" cards switch off. */
export const endCall = (channelId: string) =>
  updateDoc(doc(channelsCol, channelId), { callRoom: null, callStartedAt: null, updatedAt: serverTimestamp() });

// ---------- read state ----------
/** When this person last looked at each conversation, in milliseconds, by conversation id. */
export function watchReads(uid: string, onNext: (r: Record<string, number>) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    doc(db, "huddleReads", uid),
    (s) => {
      const out: Record<string, number> = {};
      // "estimate": a read mark that is still being saved counts straight away, so the badge doesn't flicker.
      for (const [k, v] of Object.entries(s.data({ serverTimestamps: "estimate" }) ?? {})) if (v instanceof Timestamp) out[k] = v.toMillis();
      onNext(out);
    },
    onError
  );
}

export const markRead = (uid: string, channelId: string) =>
  setDoc(doc(db, "huddleReads", uid), { [channelId]: serverTimestamp() }, { merge: true });

/** True when the latest message is from someone else and newer than the last time you looked. */
export const isUnread = (c: ChannelDoc, uid: string, reads: Record<string, number>) =>
  !!c.lastMessageAt && c.lastMessageBy !== uid && c.lastMessageAt.toMillis() > (reads[c.id] ?? 0);

// ---------- calendar ----------
/** Every event the person is invited to (or created). */
export function watchEvents(uid: string, onNext: (e: EventDoc[]) => void, onError: OnError): Unsubscribe {
  return onSnapshot(
    query(eventsCol, where("attendeeIds", "array-contains", uid), limit(500)),
    (s) => onNext(s.docs.map((d) => ({ id: d.id, ...d.data() }) as EventDoc)),
    onError
  );
}

export interface EventInput {
  title: string;
  description: string;
  start: Date;
  end: Date;
  allDay: boolean;
  attendeeIds: string[];
  callRoom: string | null;
}

export async function saveEvent(uid: string, input: EventInput, existing?: EventDoc) {
  const attendeeIds = [...new Set([uid, ...input.attendeeIds])].slice(0, 60);
  const fields = {
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 2000),
    start: Timestamp.fromDate(input.start),
    end: Timestamp.fromDate(input.end),
    allDay: input.allDay,
    attendeeIds,
    callRoom: input.callRoom,
  };
  if (existing) {
    await updateDoc(doc(eventsCol, existing.id), { ...fields, createdBy: existing.createdBy, createdAt: existing.createdAt, updatedAt: serverTimestamp() });
    return existing.id;
  }
  const ref = doc(eventsCol);
  await setDoc(ref, { ...fields, createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref.id;
}

export const deleteEvent = (id: string) => deleteDoc(doc(eventsCol, id));

/**
 * OneDesk alerts: a small Cloudflare Worker (free plan) that sends notifications the moment they happen.
 * Set-up and how it fits together: docs/instant-alerts.md
 *
 *  - OneDesk calls it right after someone creates a notification. It posts to Google Chat within seconds and starts the
 *    "Send notification emails" job on GitHub for the email.
 *  - Every 5 minutes its timer starts that same job, for anything that was missed.
 *
 * It holds no database key. It reads and writes OneDesk's data as the person who is logged in, so the database rules
 * decide what it may see. Secrets (typed into Cloudflare, never in this file): GOOGLE_CHAT_WEBHOOK and GITHUB_TOKEN.
 */
const PROJECT = "crewboard-42ded";
const REPO = "aalap-2001/crewboard";
const JOB = "send-emails.yml";
const APP = "https://onedesk.kairosccl.ai";
const SITES = [APP, "https://aalap-2001.github.io"];

const DB = `projects/${PROJECT}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${DB}`;
/** Older ones are left to the GitHub job, which knows what is too old to send. */
const FRESH_MS = 60 * 60 * 1000;
/** The recipient of an @all in a Huddle channel. */
const EVERYONE = "everyone";

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin") ?? "";
    const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Max-Age": "86400", Vary: "Origin" };
    if (!SITES.includes(origin)) return new Response("OneDesk alerts", { status: 403 });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const say = (status, body) => Response.json(body, { status, headers: cors });
    if (req.method !== "POST") return say(405, { error: "method" });

    const auth = req.headers.get("Authorization") ?? "";
    let ids;
    try {
      ids = (await req.json()).ids;
    } catch {
      return say(400, { error: "input" });
    }
    const good = Array.isArray(ids) && ids.length > 0 && ids.length <= 10 && ids.every((x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x));
    if (!good || !/^Bearer [A-Za-z0-9._-]{100,4096}$/.test(auth)) return say(400, { error: "input" });

    try {
      return say(200, await deliver([...new Set(ids)], auth, env, ctx));
    } catch (e) {
      // The database said no (logged out, or not their notification), or it can't be reached.
      return say(e instanceof DbError && e.status < 500 ? 403 : 503, { error: "unavailable" });
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(startJob(env));
  },
};

async function deliver(ids, auth, env, ctx) {
  const notes = (await getMany(ids.map((id) => `notifications/${id}`), auth)).filter(
    (n) => n && n.data.emailStatus === "pending" && Date.now() - Date.parse(n.data.createdAt) < FRESH_MS
  );
  if (notes.length) ctx.waitUntil(startJob(env));

  const webhook = (env.GOOGLE_CHAT_WEBHOOK ?? "").trim();
  if (!webhook.startsWith("https://chat.googleapis.com/v1/spaces/")) return { chat: 0 };
  // An @all in a private Huddle channel is only emailed: a list of names here would give away who is in it.
  const todo = notes.filter((n) => !n.data.chatStatus && !(n.data.recipientId === EVERYONE && n.data.boardName !== "public"));
  if (!todo.length) return { chat: 0 };

  // One comment that mentions four people is one post that tags all four.
  const posts = new Map();
  for (const n of todo) {
    const d = n.data;
    const key = JSON.stringify([d.type, d.actorId, d.taskId, d.boardId, d.ticketId, d.leaveId, d.commentId, d.source, d.alsoMentioned, d.createdAt, d.snippet, d.recipientId === EVERYONE]);
    posts.set(key, [...(posts.get(key) ?? []), n]);
  }
  const channels = new Map();
  const channelIds = [...new Set(todo.filter((n) => n.data.recipientId === EVERYONE).map((n) => n.data.taskId))];
  if (channelIds.length) for (const c of await getMany(channelIds.map((id) => `channels/${id}`), auth)) if (c) channels.set(c.id, c.data.memberIds ?? []);
  const reach = (n) => (n.data.recipientId === EVERYONE ? (channels.get(n.data.taskId) ?? []).filter((id) => id !== n.data.actorId) : [n.data.recipientId]);

  const people = new Map();
  for (const u of await getMany([...new Set(todo.flatMap((n) => [n.data.actorId, ...reach(n)]))].map((id) => `users/${id}`), auth)) if (u) people.set(u.id, u.data);
  const tags = (n) => reach(n).map((id) => people.get(id)).filter((u) => u?.active).map((u) => `<users/${u.email}>`);

  let chat = 0;
  for (const group of posts.values()) {
    const first = group[0].data;
    const news = await message(first, people.get(first.actorId)?.displayName || "A teammate", auth);
    if (!news) continue;
    // Claimed first: if another tab or the GitHub job got here a moment earlier, the database refuses this.
    const mine = [];
    for (const n of group) if (tags(n).length && (await mark(n, "sending", auth, n.updateTime))) mine.push(n);
    if (!mine.length) continue;
    let status = "retry";
    try {
      const text = `${mine.flatMap(tags).join(" ")} ${news}`;
      const res = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ text }) });
      status = res.ok ? "sent" : res.status === 429 || res.status >= 500 ? "retry" : "failed";
    } catch {
      /* Google can't be reached: the GitHub job tries again */
    }
    if (status === "sent") chat++;
    for (const n of mine) await mark(n, status, auth);
  }
  return { chat };
}

// ---------- the message (keep in step with functions/src/notifications/email.ts) ----------
/** Text that came from a person, made safe to paste into a Chat message. */
function clean(text, max = 200) {
  const plain = String(text ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/** What happened, without the names it is for. */
async function message(n, actorName, auth) {
  const who = `*${clean(actorName, 60)}*`;
  if (n.type === "huddle") {
    // Huddle can be private: never what was written, and never the name of a private conversation.
    if (!n.alsoMentioned) return `${who} sent you a direct message in OneDesk Huddle.\n${APP}/huddle`;
    const where = n.boardName === "public" && n.taskTitle ? `*#${clean(n.taskTitle, 40)}*` : "a private channel";
    return `${who} mentioned ${n.recipientId === EVERYONE ? "everyone" : "you"} in ${where} in OneDesk Huddle.\n${APP}/huddle`;
  }
  if (n.type === "mentioned" || n.type === "assigned") {
    const url = APP + (n.ticketId ? `/tickets/${n.ticketId}` : `/boards/${n.boardId}/tasks/${n.taskId}`);
    const assigned = n.source === "checklist" ? "assigned you a checklist item on" : n.alsoMentioned ? "assigned you and mentioned you in" : "assigned you to";
    const what = n.type === "assigned" ? assigned : n.commentId ? "mentioned you in a comment on" : "mentioned you in";
    const where = !n.ticketId && n.boardName ? ` (${clean(n.boardName, 60)})` : "";
    const quote = n.snippet ? `\n> ${clean(n.snippet)}` : "";
    return `${who} ${what} *${clean(n.taskTitle, 120)}*${where}${quote}\n${url}`;
  }
  if ((n.type === "leave_request" || n.type === "leave_decision") && /^[A-Za-z0-9_-]+$/.test(n.leaveId ?? "")) {
    // The request itself, not the text the browser put in the notification.
    const [leave] = await getMany([`leaves/${n.leaveId}`], auth);
    if (!leave) return null;
    const l = leave.data;
    const dates = l.startDate === l.endDate ? l.startDate : `${l.startDate} to ${l.endDate}`;
    if (n.type === "leave_request") return l.status !== "pending" ? null : `${who} asked for leave: ${dates} (${clean(l.type, 30)}${l.halfDay ? ", half day" : ""}). It is waiting for your decision.\n${APP}/updates`;
    return l.status === "pending" ? null : `${who} ${clean(l.status, 20)} your leave request for ${dates}.\n${APP}/updates`;
  }
  return null;
}

// ---------- GitHub ----------
async function startJob(env) {
  if (!env.GITHUB_TOKEN) return;
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${JOB}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`, Accept: "application/vnd.github+json", "User-Agent": "onedesk-alerts", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
  });
  // Shown in the Worker's own log, which only the account owner can open.
  if (!res.ok) console.error("GitHub did not start the job:", res.status, res.status === 401 ? "(the token expired or is wrong)" : "");
}

// ---------- database, as the person who is logged in ----------
class DbError extends Error {
  constructor(status) {
    super(`Database: ${status}`);
    this.status = status;
  }
}

function value(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(value);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return Object.values(v)[0];
}
const fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, value(v)]));

/** The documents in the order asked for, null for a missing one. */
async function getMany(paths, auth) {
  const res = await fetch(`${API}:batchGet`, { method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ documents: paths.map((p) => `${DB}/${p}`) }) });
  if (!res.ok) throw new DbError(res.status);
  const found = new Map((await res.json()).filter((r) => r.found).map((r) => [r.found.name.slice(DB.length + 1), r.found]));
  return paths.map((p) => {
    const d = found.get(p);
    return d ? { id: p.split("/").pop(), path: p, data: fields(d.fields), updateTime: d.updateTime } : null;
  });
}

/** Records how the Chat post went. With `ifUnchangedSince`, only when nobody touched it in between. */
async function mark(n, chatStatus, auth, ifUnchangedSince) {
  const q = new URLSearchParams({ "updateMask.fieldPaths": "chatStatus" });
  if (ifUnchangedSince) q.set("currentDocument.updateTime", ifUnchangedSince);
  else q.set("currentDocument.exists", "true");
  const res = await fetch(`${API}/${n.path}?${q}`, { method: "PATCH", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ fields: { chatStatus: { stringValue: chatStatus } } }) });
  return res.ok;
}

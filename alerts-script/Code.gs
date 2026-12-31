/**
 * OneDesk alerts: a Google Apps Script in the company's Google Workspace. It tells people the
 * moment something happens in OneDesk: by email, and in a private Google Chat from the OneDesk app. How to set it up: docs/instant-alerts.md
 *
 *  - OneDesk calls doPost() right after someone creates a notification. The call carries nothing and is only a nudge:
 *    the script looks in the database for what is waiting, so a stranger calling it can't make it send anything.
 *  - A timer runs everyMinute(): alerts that didn't nudge, and the check-out after 9 hours (checkOuts).
 *
 * Alerts are personal, so they are never posted in a shared Chat space, where everyone would read everyone's.
 * Someone who hasn't added the OneDesk app in Google Chat gets the email only.
 */
const DB = "projects/crewboard-42ded/databases/(default)/documents";
const API = "https://firestore.googleapis.com/v1/" + DB;
const APP = "https://onedesk.kairosccl.ai";
const MAX_AGE = 3 * 24 * 60 * 60 * 1000; // After a long outage, don't surprise people with old news.
const CHAT_APP = "onedesk-chat@crewboard-42ded.iam.gserviceaccount.com"; // The OneDesk app in Google Chat. It has no key and no other access.
const EVERYONE = "everyone"; // The recipient of an @all in a Huddle channel.

function doPost() {
  // At most 20 nudges a minute, so nobody can use up the database's daily limit by calling this. The timer does the rest.
  const cache = CacheService.getScriptCache();
  const key = "nudges" + Math.floor(Date.now() / 60000);
  const n = Number(cache.get(key) || 0);
  if (n < 20) {
    cache.put(key, String(n + 1), 120);
    sendAlerts();
  }
  return ContentService.createTextOutput("ok");
}

/** Run once by hand after pasting this in: it asks for permission, starts the timer and sends what is waiting. */
function setUp() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("everyMinute").timeBased().everyMinutes(1).create();
  // Only check-ins made after this is switched on are ever checked out automatically.
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("checkOutsFrom")) props.setProperty("checkOutsFrom", String(Date.now()));
  everyMinute();
}

function everyMinute() {
  sendAlerts();
  checkOuts();
}

function sendAlerts() {
  // One run at a time, so nobody gets the same email twice.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return;
  try {
    // One small lookup when nothing is waiting: this runs every minute, and the free database allows 50,000 reads a day.
    let waiting = find({ emailStatus: "pending" }, 60);
    const all = waiting.filter((n) => n.recipientId === EVERYONE);
    if (all.length) {
      all.forEach(spreadToEveryone);
      waiting = find({ emailStatus: "pending" }, 60);
    }
    if (!waiting.length) return;
    // Give someone who has the chat open a few seconds to see the message, so they aren't emailed about it.
    const newest = Math.max(0, ...waiting.filter((n) => n.type === "huddle").map((n) => n.at));
    if (Date.now() - newest < 5000) Utilities.sleep(5000);
    const fresh = waiting.filter((n) => Date.now() - n.at < MAX_AGE);
    save(waiting.filter((n) => !fresh.includes(n)).map((n) => [n, { emailStatus: "skipped" }]));
    const people = get(fresh.flatMap((n) => ["users/" + n.recipientId, "users/" + n.actorId]));
    const counts = { emails: 0, chats: 0, nothing: 0 };

    // Several Huddle messages from one person are told as one; the newest speaks for the others.
    const bursts = {};
    fresh.forEach((n) => {
      const key = n.type === "huddle" ? [n.recipientId, n.actorId, n.taskId, n.alsoMentioned].join() : n.id;
      (bursts[key] = bursts[key] || []).push(n);
    });
    const cache = CacheService.getScriptCache();
    Object.values(bursts).forEach((list) => {
      list.sort((a, b) => b.at - a.at);
      const n = list[0];
      const to = people["users/" + n.recipientId];
      const news = to && to.active ? describe(n, (people["users/" + n.actorId] || {}).displayName || "A teammate", list.length) : null;
      const seen = news && alreadySeen(n);
      if (n.type === "huddle" && !n.alsoMentioned && !seen) {
        // The first message goes out at once. More in the same chat within 5 minutes wait, and are told as one.
        const key = "chat" + n.recipientId + n.taskId;
        if (cache.get(key)) return;
        cache.put(key, "1", 300);
      }
      let result = "skipped";
      if (news && !seen && wants(to, n)) {
        result = sendEmail(to.email, "Hi " + to.displayName + ",", news) ? "sent" : "failed";
        counts.emails++;
      } else if (!news || seen) counts.nothing++;
      // Written down straight away, one by one: a later problem can't send this one again.
      save(list.map((x, i) => [x, { emailStatus: i ? "skipped" : result }]));
      if (news && !seen && sendChat(to.email, news)) counts.chats++;
    });
    console.log(JSON.stringify(counts));
  } catch (e) {
    // The next run, a minute from now, tries again.
    console.error(String(e));
  } finally {
    lock.releaseLock();
  }
}

/** An @all in a Huddle channel is saved once. Make an alert for each member. */
function spreadToEveryone(n) {
  const channel = get(["channels/" + n.taskId])["channels/" + n.taskId];
  const members = channel && channel.kind === "channel" && channel.memberIds.includes(n.actorId) ? channel.memberIds.filter((id) => id !== n.actorId) : [];
  const writes = members.map((id) => ({
    update: { name: DB + "/notifications/" + n.id + "_" + id, fields: Object.assign({}, n.raw, { recipientId: { stringValue: id }, chatStatus: { stringValue: "skipped" } }) },
  }));
  commit(writes.concat(change(n, { emailStatus: "skipped" })));
}

// ---------- check-out after 9 hours ----------
const HOUR = 60 * 60 * 1000;
const WORKDAY = 9 * HOUR;
const ASK_BEFORE = 10 * 60 * 1000;

/**
 * Ten minutes before it is 9 hours since someone's first check-in of the day, ask whether they are still working. Yes: ask
 * again 9 hours later. No: check them out. No answer: check them out at exactly 9 hours, and say so. Breaks count, like in
 * the hours OneDesk shows.
 *
 * In script properties: "work:<person>" for each open check-in (its id, day and place, when their day started, how many times 9
 * hours have gone by, and the question if one is out), and "again:<person>" while a "Check in again" button is out.
 */
function checkOuts() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return;
  try {
    const store = PropertiesService.getScriptProperties();
    const props = store.getProperties();
    if (!props.checkOutsFrom) return;
    // Who is checked in changes slowly and nobody is due for hours, so look every 20 minutes: each look reads three days of check-ins.
    if (Date.now() - Number(props.scannedAt || 0) > 20 * 60 * 1000) scan(store, props);
    Object.keys(props).filter((k) => k.startsWith("work:")).forEach((k) => attempt(() => watchWork(store, k.slice(5), JSON.parse(props[k]))));
    Object.keys(props).filter((k) => k.startsWith("again:")).forEach((k) => attempt(() => watchAgain(store, k.slice(6), JSON.parse(props[k]))));
  } catch (e) {
    console.error("Check-outs: " + e);
  } finally {
    lock.releaseLock();
  }
}

/** One person's problem must not stop the others. The next minute tries again. */
function attempt(job) {
  try {
    job();
  } catch (e) {
    console.error("Check-outs: " + e);
  }
}

/** Brings the "work:" notes up to date with the check-ins and check-outs in the database. */
function scan(store, props) {
  const days = [0, 1, 2].map((n) => dayOf(Date.now() - n * 24 * HOUR));
  const byPerson = {};
  punches([["day", days]]).forEach((x) => (byPerson[x.userId] = byPerson[x.userId] || []).push(x));
  Object.keys(byPerson).forEach((uid) => {
    const last = byPerson[uid][byPerson[uid].length - 1];
    if (last.kind !== "in" || last.at < Number(props.checkOutsFrom)) return;
    const key = "work:" + uid;
    const before = props[key] ? JSON.parse(props[key]) : {};
    if (before.id === last.id && before.start) return;
    if (before.message) editCard(before.message, "done", "You've already checked out.");
    const start = byPerson[uid].find((x) => x.kind === "in" && x.day === last.day).at;
    // Back after the question would have come (or after an automatic check-out): the next one is 9 hours further on.
    const yes = Math.floor((last.at + ASK_BEFORE - start) / WORKDAY);
    props[key] = JSON.stringify({ id: last.id, start, day: last.day, place: last.place, yes });
    store.setProperty(key, props[key]);
  });
  props.scannedAt = String(Date.now());
  store.setProperty("scannedAt", props.scannedAt);
}

function watchWork(store, uid, w) {
  if (!w.start) return; // Saved by an earlier version: the next look at the check-ins rewrites it.
  const key = "work:" + uid;
  const due = w.start + (w.yes + 1) * WORKDAY;
  if (Date.now() < due - ASK_BEFORE) return;
  const keep = (x) => store.setProperty(key, JSON.stringify(x));

  if (!w.asked) {
    if (!stillIn(uid, w)) return store.deleteProperty(key);
    const person = get(["users/" + uid])["users/" + uid];
    if (!person || !person.active) return store.deleteProperty(key);
    // After an outage the time may be up already: they still get their ten minutes to answer.
    const late = Date.now() > due;
    const line = "You first checked in at " + clock(w.start) + ". If you don't answer" + (late ? " in 10 minutes" : "") + ", you'll be checked out " + (late ? "as of " : "at ") + clock(due) + ".";
    const next = clock(due + WORKDAY - ASK_BEFORE);
    const message = chatCard(person.email, "ask", "Are you still working?", line, [["Yes, still working", "stillWorking", next], ["No, check me out", "checkMeOut"]]);
    if (!message) sendEmail(person.email, "Hi " + person.displayName + ",", { subject: "Are you still working?", heading: "Are you still working?", line, button: "Answer in OneDesk", url: APP + "/updates?still=" + w.id });
    return keep(Object.assign({}, w, { asked: Date.now(), message: message || "" }));
  }

  const answer = w.message ? pressed(w.message) : emailAnswer(uid, w);
  if (answer.said === "yes") return keep({ id: w.id, start: w.start, day: w.day, place: w.place, yes: Math.max(w.yes + 1, Math.floor((Date.now() - w.start) / WORKDAY)) });
  // They may have checked out in OneDesk while the question was out: take its buttons away.
  if (!stillIn(uid, w)) {
    if (w.message && !answer.said) editCard(w.message, "done", "You've already checked out.");
    return store.deleteProperty(key);
  }
  if (answer.said !== "no" && Date.now() < Math.max(due, w.asked + ASK_BEFORE)) return;
  if (answer.said === "no") {
    addPunch("chat_" + w.id, uid, "out", w.day, w.place, answer.at);
    return store.deleteProperty(key);
  }
  addPunch("auto_" + w.id, uid, "out", w.day, w.place, due, true);
  store.deleteProperty(key);
  if (w.message) editCard(w.message, "done", "No answer by " + clock(Math.max(due, w.asked + ASK_BEFORE)) + ".");
  const person = get(["users/" + uid])["users/" + uid];
  const title = "You've been checked out at " + clock(due) + ".";
  const message = chatCard(person.email, "out", title, "If you're still working, you can check in again.", [["Check in again", "checkInAgain"]]);
  if (message) store.setProperty("again:" + uid, JSON.stringify({ message, place: w.place, until: Date.now() + 3 * HOUR }));
  sendEmail(person.email, "Hi " + person.displayName + ",", {
    subject: "You've been checked out at " + clock(due),
    heading: "You've been checked out",
    line: "You first checked in at " + clock(w.start) + " and didn't say you were still working, so OneDesk checked you out at " + clock(due) + ". If you're still working, check in again.",
    button: "Open OneDesk",
    url: APP + "/updates",
  });
}

/** Looks whether "Check in again" was pressed. The button goes away after three hours, or once they have checked in themselves. */
function watchAgain(store, uid, a) {
  const answer = pressed(a.message);
  if (answer.said !== "again" && Date.now() < a.until) return;
  store.deleteProperty("again:" + uid);
  const today = dayOf(Date.now());
  const last = punches([["userId", [uid]], ["day", [today, dayOf(Date.now() - 24 * HOUR)]]]).pop();
  const isIn = last && last.kind === "in";
  if (answer.said !== "again") return editCard(a.message, "done", "To check in again, open OneDesk.");
  if (isIn) return editCard(a.message, "done", "You're already checked in.");
  addPunch("again_" + a.message.split("/").pop(), uid, "in", dayOf(answer.at), a.place, answer.at);
  store.deleteProperty("scannedAt"); // The new check-in needs its own nine hours.
}

/** Read again just before asking or checking out: they may have done it themselves a moment ago. */
function stillIn(uid, w) {
  const days = [];
  for (let t = w.start; dayOf(t) <= dayOf(Date.now()) && days.length < 10; t += 24 * HOUR) days.push(dayOf(t));
  const last = punches([["userId", [uid]], ["day", days]]).pop();
  return !!last && last.id === w.id;
}

/** Someone without the OneDesk app in Google Chat answers from the email, on the Home page. */
function emailAnswer(uid, w) {
  const said = get(["stillWorking/" + uid])["stillWorking/" + uid];
  return said && said.checkInId === w.id && Date.parse(said.at) >= w.asked - 60000 ? { said: "yes" } : {};
}

/** Check-ins and check-outs that match every [field, one of these values], oldest first. */
function punches(match) {
  const filters = match.map(([field, values]) => ({ fieldFilter: { field: { fieldPath: field }, op: "IN", value: { arrayValue: { values: values.map((v) => ({ stringValue: v })) } } } }));
  const rows = call(API + ":runQuery", { structuredQuery: { from: [{ collectionId: "punches" }], where: { compositeFilter: { op: "AND", filters } } } });
  return rows
    .filter((r) => r.document)
    .map((r) => { const f = fields(r.document.fields); return Object.assign(f, { id: r.document.name.split("/").pop(), at: Date.parse(f.at) }); })
    .sort((a, b) => a.at - b.at);
}

/** Saved under an id made from the check-in, so it can never be saved twice. */
function addPunch(id, userId, kind, day, place, at, auto) {
  const fields = { userId: { stringValue: userId }, kind: { stringValue: kind }, day: { stringValue: day }, place: { stringValue: place }, at: { timestampValue: new Date(at).toISOString() } };
  if (auto) fields.auto = { booleanValue: true };
  const r = google("post", API + ":commit", { writes: [{ update: { name: DB + "/punches/" + id, fields }, currentDocument: { exists: false } }] });
  if (r.code !== 200 && r.code !== 409) throw new Error("Database " + r.code + ": " + r.body.slice(0, 300));
}

function dayOf(ms) {
  return Utilities.formatDate(new Date(ms), "Asia/Kolkata", "yyyy-MM-dd");
}
/** "6:30 PM", or "3:20 AM on Jan 5" when it isn't today. */
function clock(ms) {
  return Utilities.formatDate(new Date(ms), "Asia/Kolkata", "h:mm a") + (dayOf(ms) === dayOf(Date.now()) ? "" : " on " + Utilities.formatDate(new Date(ms), "Asia/Kolkata", "MMM d"));
}

// ---------- what to say ----------
/** { subject, heading, line, quote, button, url } for a notification, or null when there is nothing to tell. */
function describe(n, actor, count) {
  if (n.type === "huddle") {
    // Huddle can be private: never what was written, and never the name of a private channel.
    const channel = n.boardName === "public" && n.taskTitle ? "#" + n.taskTitle : "a private channel";
    const what = n.alsoMentioned ? "mentioned you in " + channel + (count > 1 ? " (" + count + " times)" : "") : "sent you " + (count > 1 ? count + " messages" : "a message");
    return { subject: actor + " " + what + " in OneDesk Huddle", heading: actor + (n.alsoMentioned ? " mentioned you" : " sent you a message"), line: actor + " " + what + " in OneDesk Huddle.", button: "Open Huddle", url: APP + "/huddle" };
  }
  if (n.type === "mentioned" || n.type === "assigned") {
    const url = APP + (n.ticketId ? "/tickets/" + n.ticketId : "/boards/" + n.boardId + "/tasks/" + n.taskId);
    const board = !n.ticketId && n.boardName ? n.boardName : "";
    const what =
      n.type === "mentioned" ? (n.commentId ? "mentioned you in a comment on" : "mentioned you in")
      : n.source === "checklist" ? "assigned you a checklist item on"
      : n.alsoMentioned ? "assigned you and mentioned you in" : "assigned you to";
    return { subject: actor + " " + what + " " + n.taskTitle, heading: actor + (n.type === "mentioned" ? " mentioned you" : " assigned you"), line: actor + " " + what + " “" + n.taskTitle + "”" + (board ? " on the " + board + " board" : "") + ".", quote: n.snippet, button: "Open it in OneDesk", url };
  }
  if ((n.type === "leave_request" || n.type === "leave_decision") && n.leaveId) {
    // The request itself, not the text the browser put in the notification.
    const path = "leaves/" + n.leaveId;
    const docs = get([path, path + "/details/info"]);
    const l = docs[path];
    const info = docs[path + "/details/info"] || {};
    if (!l || (n.type === "leave_request") !== (l.status === "pending")) return null;
    const dates = day(l.startDate) + (l.startDate === l.endDate ? "" : " to " + day(l.endDate));
    const kind = ({ casual: "Casual leave", sick: "Sick leave", unpaid: "LOP (loss of pay)", other: "Other leave", wfh: "Work from home", optional: "Optional holiday", regularize: "Regularize attendance" }[l.type] || "Leave") + (l.halfDay ? " (half day)" : "");
    const url = APP + "/updates";
    // Correcting a day's attendance: the hours matter as much as the date.
    const hhmm = (t) => (Number(t.slice(0, 2)) % 12 || 12) + t.slice(2) + (t < "12" ? " AM" : " PM");
    const hours = l.type === "regularize" ? (l.checkOut ? hhmm(l.checkIn) + " to " + hhmm(l.checkOut) : "check-in at " + hhmm(l.checkIn)) + " (" + (l.place === "home" ? "work from home" : "office") + ")" : "";
    if (n.type === "leave_request") return { subject: actor + " asked for approval: " + kind + ", " + dates, heading: "A request needs your approval", line: actor + " asked you to approve: " + kind + ", " + dates + (hours ? ", " + hours : "") + ".", quote: info.reason, button: "Review request", url };
    const comment = l.status === "cancelled" ? "" : info.decisionComment;
    return { subject: "Your request was " + l.status + ": " + kind + ", " + dates, heading: "Your request was " + l.status, line: actor + " " + l.status + " your request: " + kind + ", " + dates + (hours ? ", " + hours : "") + ".", quote: comment, button: "View request", url };
  }
  return null;
}

function wants(person, n) {
  const p = person.notificationPrefs || {};
  if (n.type === "assigned") return p.emailOnAssignment !== false || (n.alsoMentioned && p.emailOnMention !== false);
  return n.type.indexOf("leave") === 0 || p.emailOnMention !== false;
}

/** A Huddle message they have already looked at needs no alert. */
function alreadySeen(n) {
  if (n.type !== "huddle") return false;
  const reads = get(["huddleReads/" + n.recipientId])["huddleReads/" + n.recipientId] || {};
  return Date.parse(reads[n.taskId] || 0) >= n.at;
}

// ---------- sending ----------
function sendEmail(to, hello, m) {
  const e = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const p = (s, css) => '<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#334155;' + (css || "") + '">' + e(s) + "</p>";
  const html =
    '<div style="background:#f1f5f9;padding:32px 16px;font-family:\'Segoe UI\',Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:auto">' +
    '<p style="margin:0 4px 20px;font-size:24px;font-weight:600;letter-spacing:-1px;color:#252131">One<span style="color:#C9443F">Desk</span></p>' +
    '<div style="background:#fff;border-radius:12px;border-top:4px solid #4f46e5;padding:32px">' +
    '<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a">' + e(m.heading) + "</h1>" + p(hello) + p(m.line) +
    (m.quote ? p(m.quote, "padding:12px 16px;border-left:3px solid #4f46e5;background:#eef2ff;white-space:pre-wrap") : "") +
    '<a href="' + e(m.url) + '" style="display:inline-block;margin-top:8px;padding:13px 24px;border-radius:8px;background:#4f46e5;color:#fff;font-size:16px;font-weight:700;text-decoration:none">' + e(m.button) + "</a></div>" +
    '<p style="margin:20px 4px 0;font-size:12px;color:#64748b">You received this because you\'re part of a team on OneDesk.</p></div></div>';
  const body = [hello, m.line, m.quote ? "> " + m.quote : "", m.button + ": " + m.url].filter(Boolean).join("\n\n");
  try {
    MailApp.sendEmail({ to, subject: m.subject.replace(/\s+/g, " ").slice(0, 200), body, htmlBody: html, name: "OneDesk", noReply: true });
    return true;
  } catch (e) {
    // A bad address will never work, so give up on that one. Anything else (the daily limit, say) stops here and tries again.
    if (!/invalid/i.test(String(e))) throw e;
    console.error("An address was refused");
    return false;
  }
}

/** A private Google Chat message from the OneDesk app. False when that person hasn't added the app, or Chat has a problem: they still have the email. */
function sendChat(email, m) {
  try {
    const space = privateChat(email);
    if (!space) return false;
    const text = "**" + clean(m.line) + "**" + (m.quote ? "\n\n> " + clean(m.quote) : "") + "\n\n[" + m.button + "](" + m.url + ")";
    const r = chatApi("post", space + "/messages", { text });
    if (r.code === 200) return true;
    // They removed the app: look for the chat again next time.
    if (r.code === 403 || r.code === 404) PropertiesService.getScriptProperties().deleteProperty("chat:" + email);
    console.error("Google Chat said " + r.code + ": " + r.body.slice(0, 200));
  } catch (e) {
    console.error("Google Chat: " + e);
  }
  return false;
}

/**
 * A private message with buttons. Pressing one runs that function in the "OneDesk Chat app" script (alerts-script/chat-app), which
 * changes the card; pressed() reads it from there. Returns the message's name, or "" when the person can't be reached in Chat.
 */
function chatCard(email, id, title, line, buttons) {
  try {
    const space = privateChat(email);
    if (!space) return "";
    const list = buttons.map(([text, fn, next], i) => ({ text, type: i ? "OUTLINED" : "FILLED", onClick: { action: { function: fn, parameters: next ? [{ key: "next", value: next }] : [] } } }));
    const widgets = [{ textParagraph: { text: "<b>" + title + "</b><br>" + line } }, { buttonList: { buttons: list } }];
    const r = chatApi("post", space + "/messages", { fallbackText: title, cardsV2: [{ cardId: id, card: { sections: [{ widgets }] } }] });
    if (r.code === 200) return JSON.parse(r.body).name;
    if (r.code === 403 || r.code === 404) PropertiesService.getScriptProperties().deleteProperty("chat:" + email);
    console.error("Google Chat said " + r.code + ": " + r.body.slice(0, 200));
  } catch (e) {
    console.error("Google Chat: " + e);
  }
  return "";
}

/** What was pressed on a card, and when: the Chat app leaves it in the card's id, like "no-1798712345678". */
function pressed(message) {
  const r = chatApi("get", message);
  if (r.code === 404) return {}; // They deleted the message.
  if (r.code !== 200) throw new Error("reading a chat message gave " + r.code + ": " + r.body.slice(0, 200));
  const id = ((JSON.parse(r.body).cardsV2 || [])[0] || {}).cardId || "";
  const [said, at] = id.split("-");
  return ["yes", "no", "again"].includes(said) ? { said, at: Math.min(Number(at) || Date.now(), Date.now()) } : {};
}

/** Replaces a card's text and takes its buttons away. */
function editCard(message, id, text) {
  chatApi("patch", message + "?updateMask=cardsV2", { cardsV2: [{ cardId: id, card: { sections: [{ widgets: [{ textParagraph: { text } }] }] } }] });
}

/** The private chat between the OneDesk app and this person, or "" if they haven't added the app. */
function privateChat(email) {
  const props = PropertiesService.getScriptProperties();
  const known = props.getProperty("chat:" + email);
  if (known) return known;
  // An app has to ask for people by number, not by email address. The company directory knows the numbers.
  let id = props.getProperty("id:" + email);
  if (!id) {
    const found = google("get", "https://people.googleapis.com/v1/people:searchDirectoryPeople?readMask=emailAddresses&sources=DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE&query=" + encodeURIComponent(email));
    if (found.code !== 200) throw new Error("the directory said " + found.code + ": " + found.body.slice(0, 200));
    const same = (p) => (p.emailAddresses || []).some((a) => String(a.value).toLowerCase() === email.toLowerCase());
    const person = (JSON.parse(found.body).people || []).find(same);
    if (!person) return "";
    id = person.resourceName.split("/").pop();
    props.setProperty("id:" + email, id);
  }
  const r = chatApi("get", "spaces:findDirectMessage?name=users/" + id);
  if (r.code === 404) return "";
  if (r.code !== 200) throw new Error("finding a chat gave " + r.code + ": " + r.body.slice(0, 200));
  const name = JSON.parse(r.body).name;
  props.setProperty("chat:" + email, name);
  return name;
}

/** A call to Google Chat as the OneDesk app, with a pass that Google makes on the spot and that ends by itself. */
function chatApi(method, path, body) {
  const cache = CacheService.getScriptCache();
  let pass = cache.get("chatPass");
  if (!pass) {
    const r = google("post", "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + CHAT_APP + ":generateAccessToken", { scope: ["https://www.googleapis.com/auth/chat.bot"], lifetime: "3600s" });
    if (r.code !== 200) throw new Error("no pass for the app, " + r.code + ": " + r.body.slice(0, 200));
    pass = JSON.parse(r.body).accessToken;
    cache.put("chatPass", pass, 3000);
  }
  return google(method, "https://chat.googleapis.com/v1/" + path, body, pass);
}

/** Text that came from a person, made safe to paste into a Chat message (which is Markdown). */
function clean(text) {
  const t = String(text || "").replace(/[<>*`~[\]]/g, "").replace(/\s+/g, " ").trim();
  return t.length > 300 ? t.slice(0, 299).trimEnd() + "…" : t;
}

function day(iso) {
  return Utilities.formatDate(new Date(iso + "T12:00:00Z"), "UTC", "MMM d, yyyy");
}

// ---------- the database ----------
function call(url, body) {
  const r = google("post", url, body);
  if (r.code !== 200) throw new Error("Database " + r.code + ": " + r.body.slice(0, 300));
  return JSON.parse(r.body);
}

/** A call to a Google service, as the person who set this script up unless another pass is given. */
function google(method, url, body, pass) {
  const headers = pass ? { Authorization: "Bearer " + pass } : { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": "crewboard-42ded" };
  const r = UrlFetchApp.fetch(url, Object.assign({ method, headers, muteHttpExceptions: true }, body ? { contentType: "application/json", payload: JSON.stringify(body) } : {}));
  return { code: r.getResponseCode(), body: r.getContentText() };
}

function value(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(value);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return Object.values(v)[0];
}
function fields(f) {
  return Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, value(v)]));
}

/** Notifications that match, each with its id, its time in ms (at) and its fields as saved (raw). */
function find(match, limit) {
  const filters = Object.entries(match).map(([k, v]) => ({ fieldFilter: { field: { fieldPath: k }, op: "EQUAL", value: { stringValue: v } } }));
  const rows = call(API + ":runQuery", { structuredQuery: { from: [{ collectionId: "notifications" }], where: { compositeFilter: { op: "AND", filters } }, limit } });
  return rows.filter((r) => r.document).map((r) => Object.assign(fields(r.document.fields), { id: r.document.name.split("/").pop(), at: Date.parse(value(r.document.fields.createdAt || { stringValue: "" })) || Date.now(), raw: r.document.fields }));
}

/** Documents by path. A missing one is left out. */
function get(paths) {
  const out = {};
  const rows = call(API + ":batchGet", { documents: [...new Set(paths)].map((p) => DB + "/" + p) });
  rows.forEach((r) => { if (r.found) out[r.found.name.slice(DB.length + 1)] = fields(r.found.fields); });
  return out;
}

function change(n, set) {
  return [{ update: { name: DB + "/notifications/" + n.id, fields: Object.fromEntries(Object.entries(set).map(([k, v]) => [k, { stringValue: v }])) }, updateMask: { fieldPaths: Object.keys(set) }, currentDocument: { exists: true } }];
}
function commit(writes) {
  if (writes.length) call(API + ":commit", { writes });
}
function save(pairs) {
  commit(pairs.flatMap(([n, set]) => change(n, set)));
}

/**
 * The OneDesk app in Google Chat: what it says when someone adds it or writes to it, and what happens when they press a button.
 * It has no permissions and saves nothing. The other script, "OneDesk alerts", sends the messages. When a button is pressed, this
 * one changes the message, and the alerts script reads the answer from the message within a minute.
 */
function onAddedToSpace() {
  return reply("Hi! Your OneDesk alerts will arrive here. Only you can see them.");
}

function onMessage() {
  return reply("I only send your OneDesk alerts, so I can't answer messages. Open OneDesk: https://onedesk.kairosccl.ai");
}

function onAppCommand() {
  return onMessage();
}

function onRemovedFromSpace() {}

// ---------- buttons ----------
function stillWorking(event) {
  const p = (event && event.commonEventObject && event.commonEventObject.parameters) || {};
  return answered("yes", "You're still checked in.", p.next ? "We'll ask again at " + p.next + " if you haven't checked out by then." : "");
}

function checkMeOut() {
  return answered("no", "Checking you out at " + now() + ".", "This can take a minute to show in OneDesk.");
}

function checkInAgain() {
  return answered("again", "Checking you in again at " + now() + ".", "This can take a minute to show in OneDesk.");
}

/** Replaces the message, so its buttons can't be pressed twice. The answer and its time go in the card's id. */
function answered(said, title, line) {
  const text = "<b>" + title + "</b>" + (line ? "<br>" + line : "");
  const message = { cardsV2: [{ cardId: said + "-" + Date.now(), card: { sections: [{ widgets: [{ textParagraph: { text } }] }] } }] };
  return { hostAppDataAction: { chatDataAction: { updateMessageAction: { message } } } };
}

function now() {
  return Utilities.formatDate(new Date(), "Asia/Kolkata", "h:mm a");
}

function reply(text) {
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text } } } } };
}

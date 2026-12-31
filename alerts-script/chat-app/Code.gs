/**
 * The OneDesk app in Google Chat: what it says when someone adds it or writes to it. It has no permissions and saves nothing.
 * The alerts themselves are sent by the other script, "OneDesk alerts".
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

function reply(text) {
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text } } } } };
}

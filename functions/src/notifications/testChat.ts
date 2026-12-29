/**
 * Sends one test message to the Google Chat space, so whoever sets it up can see it works.
 * Run from the "Send notification emails" workflow with "Send a test message to Google Chat" ticked.
 */
import { ChatError, chatConfigured, postToChat } from "./googleChat";

async function main(): Promise<void> {
  if (!chatConfigured()) {
    console.error("GOOGLE_CHAT_WEBHOOK is missing or isn't a Google Chat webhook address. See docs/google-chat.md.");
    process.exitCode = 1;
    return;
  }
  await postToChat("✅ OneDesk is connected to this space. Mentions, assignments and leave decisions will show up here.");
  console.log("Test message sent to Google Chat.");
}

main().catch((err) => {
  console.error(err instanceof ChatError ? err.message : "Couldn't reach Google Chat.");
  process.exitCode = 1;
});

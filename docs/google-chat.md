# Google Chat notifications

OneDesk can post a message in a Google Chat space whenever someone is **mentioned**, **assigned and mentioned**, asked to **approve leave**, told the **decision on their leave**, sent a **Huddle direct message** or **@mentioned in a Huddle channel**. The message @mentions the person, so Google Chat notifies them.

It goes out within about 5 minutes (the free plan has no always-on server, so a scheduled job sends them). Anyone in the space can read the messages, so use a space that has only your team in it.

## Set it up (about 3 minutes)

1. **Make the space.** In Google Chat: **New chat → Create a space**. Name it "OneDesk alerts" and add your team.
2. **Make the webhook.** Open the space, click its name at the top, **Apps & integrations → Webhooks → Add webhook**. Name it "OneDesk", save, and **copy the webhook URL**. It starts with `https://chat.googleapis.com/v1/spaces/`.
3. **Save it in GitHub.** Open the repository on GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Name: `GOOGLE_CHAT_WEBHOOK`. Value: the URL you copied. Treat the URL like a password: anyone who has it can post in the space.
4. **Check it.** Go to **Actions → Send notification emails → Run workflow**, tick **Send a test message to Google Chat**, and run it. A message appears in the space within a minute. If it doesn't, open the run and read the last lines.

That's all. Nothing else needs changing, and email keeps working as before (or you can use Chat alone, with no email setup).

## Good to know

- Chat messages go to everyone, even people who turned off email for mentions.
- Huddle alerts never show what was written, and a private channel is never named: "Dev sent you a direct message in OneDesk Huddle", or "Dev mentioned you in #design" for a public channel. Several messages from one conversation arrive as one alert. In a channel, type "@" and a name ("@Dev Aadarsh", or "@Dev" if no one else shares that first name) to alert someone; at most 3 people per message.
- If the @mention shows as plain text, the person's OneDesk email isn't the one they use in Google Workspace.
- To stop it, delete the `GOOGLE_CHAT_WEBHOOK` secret. To change the space, replace the secret with the new webhook URL.
- The job posts each notification once. A message Google refuses for good (for example, a deleted webhook) is skipped and not retried.

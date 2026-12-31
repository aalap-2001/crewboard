# Instant alerts

A Google Apps Script named **OneDesk alerts**, in the company's Google Workspace, sends every alert to the person it is for: by email, and in a private Google Chat from the OneDesk app. Its code is in `alerts-script/`. It is free and needs no server.

| What happens | How fast |
| --- | --- |
| Someone does something in OneDesk (a Huddle message, an @mention, an assignment, a leave request or decision) | OneDesk calls the script, which sends the email and Chat alert within seconds |
| That call didn't get through, or the site is an older version | The script looks by itself every minute |

In a Huddle chat, the first message is sent at once; more in the same chat within 5 minutes are told as one. Nothing is sent for a message the person has already seen. Alerts about Huddle never contain what was written.

## Set it up

1. At script.google.com: **New project**, name it `OneDesk alerts`, and paste in `alerts-script/Code.gs`. In **Project settings** tick **Show appsscript.json**, and paste in `alerts-script/appsscript.json`.
2. Choose the function `setUp`, press **Run** and allow what it asks for. This starts the timer and sends what is waiting. The account needs access to the Firebase project crewboard-42ded.
3. **Deploy > New deployment > Web app**, run as **Me**, access **Anyone**. Put the address it gives in `web/src/lib/instantAlerts.ts`.

## The OneDesk app in Google Chat

Alerts are never posted in a shared space, because everyone there would read everyone's. Set up in the Google Cloud project crewboard-42ded:

- **Google Chat API > Configuration**: the app "OneDesk", connected to the Apps Script project **OneDesk Chat app** (`alerts-script/chat-app/`), which says hello and answers the check-out buttons. **Visibility** lists who can add it: put a new teammate's address there.
- **Service account** `onedesk-chat`: no roles and no keys. The person who runs the alerts script has the role Service Account Token Creator on it, so the script can send as the app.
- **People API** and **IAM Service Account Credentials API** are on.

Each person adds the app once: in Google Chat, **New chat**, search for **OneDesk**, **Install app**. Until then they get emails only.

## Changing the script

After changing `Code.gs` here, paste it in again, then **Deploy > Manage deployments > Edit > New version**, so that the address stays the same.

## Good to know

- Anyone can call the address, but a call carries nothing: the script only looks for alerts that are waiting, and at most 20 times a minute.
- It works with the access of the person who set it up. If that account is closed, someone else must set it up again.
- Limits: 1,500 emails a day from Google Workspace, and 50,000 database reads a day on the free Firebase plan. The script's own timer uses about 5,000 of those with 25 people checking in.
- Its log is under **Executions**.
- "Send notification emails" on GitHub does the same job, started by hand, if the script is ever down. The Cloudflare Worker (`worker/notify.js`) is not used any more.

## Check-out after 9 hours

The same script looks after check-outs (`checkOuts` in `Code.gs`):

1. Ten minutes before it is 9 hours since someone's first check-in of the day, it asks "Are you still working?" in their private Google Chat, with the buttons **Yes, still working** and **No, check me out**.
2. **Yes** keeps them checked in, and it asks again 9 hours later. **No** checks them out at the time they pressed it.
3. With no answer they are checked out at exactly 9 hours, marked as automatic. Breaks count, like in the hours OneDesk shows. They get a new Chat message with **Check in again**, and an email.

The buttons run in the Apps Script project **OneDesk Chat app** (`alerts-script/chat-app/`). After changing that code: **Deploy > Manage deployments > Edit > New version**. People who don't have the app get the question by email, with a link that opens OneDesk to answer it.

It starts when `setUp` is run once with this code, and only looks at check-ins made after that. To stop it, delete the script property `checkOutsFrom`. `functions/src/attendance/autoCheckout.ts` is an earlier version that is not used.

# Instant alerts

A small Cloudflare Worker (free plan) named **onedesk-alerts** sends alerts the moment they happen. Its code is `worker/notify.js`.

| What happens | How | How fast |
| --- | --- | --- |
| Google Chat alert | OneDesk calls the Worker, which posts to the Chat space | seconds |
| Email | The Worker starts the GitHub job "Send notification emails" | about a minute |
| Anything that was missed | The Worker's timer starts the same job every 5 minutes | within about 6 minutes |

GitHub's own timer still runs that job as a backup, but it can be hours late. If the Worker stops, nothing is lost: alerts are only slower.

## Set it up

1. In Cloudflare: **Workers & Pages > Create application > Start with Hello World**, name it `onedesk-alerts`, deploy, then **Edit code**, paste `worker/notify.js` and deploy.
2. **Settings > Trigger events > Add > Cron**: `*/5 * * * *`.
3. **Settings > Variables and secrets > Add**, type **Secret**, for each of these:
   - `GOOGLE_CHAT_WEBHOOK`: the address from the Chat space (**Apps & integrations > Webhooks**). See `google-chat.md`.
   - `GITHUB_TOKEN`: a fine-grained GitHub token for this repository only, with one permission: **Actions: Read and write**.
4. If the Worker's address is not `onedesk-alerts.aalap.workers.dev`, change it in `web/src/lib/instantAlerts.ts`.

Changing `worker/notify.js` here does not change the Worker: paste it into Cloudflare again. Its log is under **Observability**.

## Good to know

- The Worker has no database key. It acts as the person who is logged in, and `firestore.rules` decides what it may read.
- If the GitHub token expires, emails become late again. Chat alerts carry on. Make a new token and replace the secret.
- In a Huddle chat the other person gets one instant alert, then at most one every 5 minutes.

## Check-out after 9 hours (not switched on yet)

`functions/src/attendance/autoCheckout.ts` checks out anyone still checked in after 9 hours, at exactly 9 hours after their latest check-in, marks it as automatic and emails them. It would apply to everyone on both sites. To switch it on, add this step to `.github/workflows/send-emails.yml`, just before "Send notifications":

```yaml
      - name: Check out people after 9 hours
        if: steps.config.outputs.ready && github.event.inputs.test_chat != 'true'
        continue-on-error: true
        run: node functions/lib/attendance/autoCheckout.js
```

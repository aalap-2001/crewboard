/**
 * Posts a message to a Google Chat space through its incoming webhook. The webhook address is a secret
 * (GOOGLE_CHAT_WEBHOOK in the repository's Actions secrets): it is never logged, and never put in an error message.
 */
export class ChatError extends Error {
  constructor(readonly status: number) {
    super(`Google Chat said no (${status}).`);
  }
  /** Worth trying again later: Google is busy or briefly down. Anything else (a deleted webhook, say) won't fix itself. */
  get temporary(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

function webhookUrl(): string | null {
  const url = (process.env.GOOGLE_CHAT_WEBHOOK ?? "").trim();
  // Only ever post to Google Chat itself, whatever ends up in the secret.
  return url.startsWith("https://chat.googleapis.com/v1/spaces/") ? url : null;
}

export function chatConfigured(): boolean {
  return webhookUrl() !== null;
}

/** Text that came from a person, made safe to paste into a Chat message (no stray @mentions or links to other people). */
export function chatClean(text: string, max = 200): string {
  const plain = (text ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

export async function postToChat(text: string): Promise<void> {
  const url = webhookUrl();
  if (!url) throw new ChatError(0);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new ChatError(res.status);
}

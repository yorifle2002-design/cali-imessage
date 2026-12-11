// Proactive outbound iMessage through Keiki's messaging API (needs a key with messaging:write and a line connection id).
export async function sendText(recipient: string, text: string, idempotencyKey: string): Promise<boolean> {
  const { KEIKI_API_KEY, KEIKI_CONNECTION_ID, KEIKI_HOST = 'https://onkeiki.com' } = process.env
  if (!KEIKI_API_KEY || !KEIKI_CONNECTION_ID) {
    console.warn('[keiki] KEIKI_API_KEY / KEIKI_CONNECTION_ID missing, alert not sent:', text)
    return false
  }
  const res = await fetch(`${KEIKI_HOST}/api/v1/developer/messaging/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KEIKI_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ target: { connectionId: KEIKI_CONNECTION_ID, recipient }, text }),
  })
  if (!res.ok) console.error('[keiki] send failed', res.status, await res.text())
  return res.ok
}

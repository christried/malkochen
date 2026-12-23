import { createHmac, timingSafeEqual } from 'node:crypto'
import { FEEDBACK_TICKET_MIN_AGE_MS, type FeedbackBody } from '../../shared/feedback'

// Feedback (CONTEXT.md, #547) without the database: handing it to
// christried-feedback, the Operator's service in front of his mailbox and the
// issues of his apps, and what the open route checks and counts by in place
// of a sign-in, the form's ticket and a signed-out person's IP hash. The
// route is server/api/feedback/, its limits server/utils/feedback.ts.

// Only 'arrived' reached the service.
export type FeedbackOutcome = 'arrived' | 'notArrived'

export interface FeedbackClient {
  // Hands a Feedback to the service, once: the person decides to send again.
  // Never throws. Only 200 is 'arrived'. Its log line names the status and
  // the field the service names, or the error, never the text, the Reply
  // Address or the page.
  send: (body: FeedbackBody) => Promise<FeedbackOutcome>
}

// The service answers within 10 s (its docs/integrating.md).
export function createFeedbackClient({ url, key, timeoutMs = 12_000 }: { url: string, key: string, timeoutMs?: number }): FeedbackClient {
  return {
    async send(body) {
      try {
        const res = await fetch(new URL('/v1/feedback', url), {
          method: 'POST',
          headers: { 'authorization': `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (res.status === 200) return 'arrived'
        const answer = await res.json().catch(() => null) as { field?: unknown } | null
        console.warn(`[feedback] not taken: ${res.status}${typeof answer?.field === 'string' ? ` ${JSON.stringify(answer.field)}` : ''}`)
      }
      catch (err) {
        console.warn(`[feedback] not reached: ${err instanceof Error ? err.name : 'error'}`)
      }
      return 'notArrived'
    },
  }
}

// Each use has a key of its own, so nothing signed for one is valid as
// anything else signed with the secret (image-store/tickets.ts).
const keyFor = (secret: string, purpose: string) => createHmac('sha256', secret).update(purpose).digest()

// The form's ticket: when the form was opened, signed. A script that posts
// without opening the form, or at once, gets nowhere. Valid from
// FEEDBACK_TICKET_MIN_AGE_MS after it was issued until a day after, on the
// server's clock.
const TICKET_MAX_AGE_MS = 24 * 60 * 60 * 1000

export interface FeedbackTickets {
  issue: () => string
  check: (ticket: unknown) => boolean
}

export function createFeedbackTickets(secret: string, now: () => number = Date.now): FeedbackTickets {
  const key = keyFor(secret, 'malkochen feedback ticket')
  const sign = (issuedAt: string) => createHmac('sha256', key).update(issuedAt).digest()
  return {
    issue() {
      const issuedAt = String(now())
      return `${issuedAt}.${sign(issuedAt).toString('base64url')}`
    },
    check(ticket) {
      const [, issuedAt, signature] = typeof ticket === 'string' ? /^(\d{1,15})\.([\w-]{43})$/.exec(ticket) ?? [] : []
      if (!issuedAt || !signature) return false
      if (!timingSafeEqual(Buffer.from(signature, 'base64url'), sign(issuedAt))) return false
      const age = now() - Number(issuedAt)
      return age >= FEEDBACK_TICKET_MIN_AGE_MS && age <= TICKET_MAX_AGE_MS
    },
  }
}

// Who a signed-out person is to the limits: a keyed hash of their IP
// address, so the address itself is never stored and nobody without the
// secret can work it out from the hash.
export function feedbackIpHash(secret: string, ip: string): string {
  return createHmac('sha256', keyFor(secret, 'malkochen feedback ip')).update(ip).digest('base64url')
}

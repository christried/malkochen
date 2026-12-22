import { eq, lte, sql } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { FeedbackBody, FeedbackLimited } from '../../shared/feedback'
import { db, runAtomic } from '../db'
import { feedbackSend } from '../db/schema'
import { parseServerEnv } from '../env'
import { createFeedbackClient, createFeedbackTickets, feedbackIpHash, type FeedbackOutcome } from '../feedback'
import { FEEDBACK_LIMITS } from '../rate-limits'
import { optionalUser } from './auth'

// Feedback (CONTEXT.md, #547) as this malkochen sends it: with its own key
// for christried-feedback, and within the limits. It is never in the Event
// Log, which would say who sent it.

const env = parseServerEnv(process.env)

const client = env.FEEDBACK_KEY === '' ? null : createFeedbackClient({ url: env.FEEDBACK_URL, key: env.FEEDBACK_KEY })
export const feedbackAvailable = client !== null

export const feedbackTickets = createFeedbackTickets(env.BETTER_AUTH_SECRET)

// Who the limits count a request to: the account signed in, else a keyed
// hash of the IP address (on Vercel, x-forwarded-for is the visitor's).
type FeedbackSender = { userId: string, ipHash: null } | { userId: null, ipHash: string }

export async function feedbackSenderOf(event: H3Event): Promise<FeedbackSender> {
  const user = await optionalUser(event)
  if (user) return { userId: user.id, ipHash: null }
  return { userId: null, ipHash: feedbackIpHash(env.BETTER_AUTH_SECRET, getRequestIP(event, { xForwardedFor: true }) ?? 'unknown') }
}

const windowStart = sql`now() - ${FEEDBACK_LIMITS.window}::interval`
const isTheirs = (sender: FeedbackSender) => sender.userId === null ? eq(feedbackSend.ipHash, sender.ipHash) : eq(feedbackSend.userId, sender.userId)
const isSignedOut = sql`${feedbackSend.ipHash} is not null`

// Removes what the limits no longer count, so no IP hash is kept for longer.
// Also run by the daily cleanup (cleanup.ts), for when nobody sends any more.
export async function purgeFeedbackSends(): Promise<void> {
  await db.delete(feedbackSend).where(lte(feedbackSend.sentAt, windowStart))
}

// Counts a Feedback before it is forwarded, one after the other for everyone,
// so two sent at once can't both slip under a limit. Answers the count's id,
// to give it back, or the limit it is over and when the next one goes through:
// when the oldest Feedback that has to leave the window does.
export async function countFeedback(sender: FeedbackSender): Promise<{ id: string } | { limited: FeedbackLimited }> {
  const [, , counted, waits] = await runAtomic(d => [
    d.execute(sql`select pg_advisory_xact_lock(hashtextextended('feedback', 0))`),
    d.delete(feedbackSend).where(lte(feedbackSend.sentAt, windowStart)),
    d.execute(sql`
      insert into ${feedbackSend} (user_id, ip_hash)
      select ${sender.userId}::text, ${sender.ipHash}::text
      where (select count(*) from ${feedbackSend} where ${isTheirs(sender)}) < ${FEEDBACK_LIMITS.person}
        and (${sender.userId !== null} or (select count(*) from ${feedbackSend} where ${isSignedOut}) < ${FEEDBACK_LIMITS.signedOut})
      returning id
    `),
    d.execute(sql`select ${waitUnder(isTheirs(sender), FEEDBACK_LIMITS.person)} as person, ${waitUnder(isSignedOut, FEEDBACK_LIMITS.signedOut)} as signed_out`),
  ])
  const [row] = counted!.rows
  if (row) return { id: String(row.id) }
  const [wait] = waits!.rows
  const limit = wait!.person !== null ? 'person' : 'signedOut'
  return { limited: { limit, retryAfter: Math.max(1, Number(limit === 'person' ? wait!.person : wait!.signed_out)) } }
}

// The seconds until one more fits under a limit: when the `limit`-th newest
// leaves the window. Null while there are fewer.
function waitUnder(whose: ReturnType<typeof isTheirs>, limit: number) {
  return sql`(
    select ceil(extract(epoch from ${feedbackSend.sentAt} - (${windowStart})))::int
    from ${feedbackSend} where ${whose}
    order by ${feedbackSend.sentAt} desc offset ${limit - 1} limit 1
  )`
}

// Forwards a counted Feedback. One that didn't arrive gives its count back,
// so trying again while the service is down doesn't run into the limit.
export async function sendFeedback(body: FeedbackBody, countId: string): Promise<FeedbackOutcome> {
  const outcome = client ? await client.send(body) : 'notArrived'
  if (outcome !== 'arrived') await db.delete(feedbackSend).where(eq(feedbackSend.id, countId))
  return outcome
}

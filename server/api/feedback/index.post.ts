import { feedbackBody, type FeedbackForm } from '../../../shared/feedback'
import { APP_ORIGIN } from '../../utils/app-origin'
import { countFeedback, feedbackAvailable, feedbackSenderOf, feedbackTickets, sendFeedback } from '../../utils/feedback'
import { APP_VERSION } from '../../version'

// POST /api/feedback — a Feedback (CONTEXT.md, #547) from anyone, signed in
// or not: forwarded to christried-feedback with nothing about who sent it.
// 204 is "arrived"; everything else is not. What stands in for a sign-in is
// checked in this order, and only what gets to the limits is counted:
// malkochen's own origin, which here must be named (403; any other write may
// come without one, server/middleware/origin.ts), the honeypot (204, so a bot
// learns nothing), the ticket (403 with `data.ticket`), the fields (400 with
// the field and problem to show, FeedbackRefusal), whether there is a key
// (503), the limits (429 with FeedbackLimited), the service (502).
export default defineEventHandler(async (event) => {
  if (getRequestHeader(event, 'origin') !== APP_ORIGIN) throw createError({ statusCode: 403, statusMessage: 'Only from malkochen itself' })
  const form = await readBody<FeedbackForm | null>(event).catch(() => null)
  setResponseStatus(event, 204)
  if (form?.website) return null

  if (!feedbackTickets.check(form?.ticket)) throw createError({ statusCode: 403, statusMessage: 'No valid ticket', data: { ticket: 'invalid' } })
  const checked = feedbackBody(form, APP_VERSION)
  if ('refused' in checked) throw createError({ statusCode: 400, statusMessage: 'Invalid Feedback', data: checked.refused })
  if (!feedbackAvailable) throw createError({ statusCode: 503, statusMessage: 'Feedback is not set up' })

  const counted = await countFeedback(await feedbackSenderOf(event))
  if ('limited' in counted) {
    setResponseHeader(event, 'Retry-After', counted.limited.retryAfter)
    throw createError({ statusCode: 429, statusMessage: 'Too much Feedback', data: counted.limited })
  }
  if (await sendFeedback(checked.body, counted.id) !== 'arrived') throw createError({ statusCode: 502, statusMessage: 'Feedback did not arrive' })
  return null
})

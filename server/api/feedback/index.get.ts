import type { FeedbackTicket } from '../../../shared/feedback'
import { feedbackAvailable, feedbackTickets } from '../../utils/feedback'

// GET /api/feedback — asked by the Feedback form (#547) each time it opens:
// its ticket, and whether Feedback can be sent at all (`canSend`: not without
// FEEDBACK_KEY). Public (server/middleware/auth.ts).
export default defineEventHandler((): FeedbackTicket => ({ ticket: feedbackTickets.issue(), canSend: feedbackAvailable }))

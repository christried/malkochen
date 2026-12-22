import { FEEDBACK_TICKET_MIN_AGE_MS, feedbackBody, feedbackPageOf, type FeedbackForm, type FeedbackKind, type FeedbackLimited, type FeedbackRefusal, type FeedbackTicket } from '~~/shared/feedback'

// Typed as a plain string: Nitro's route typing runs too deep here.
const FEEDBACK: string = '/api/feedback'

// The server takes a ticket for a day; an hour before that the form fetches a new one.
const TICKET_USE_MS = 23 * 60 * 60 * 1000

// What a person has typed into the form.
interface FeedbackDraft { kind: FeedbackKind, text: string, replyAddress: string }
const emptyDraft = (): FeedbackDraft => ({ kind: 'message', text: '', replyAddress: '' })

// What became of a Feedback: arrived, refused at a field, held back by a
// limit until later, or not arrived.
export type FeedbackResult = { arrived: true } | { refused: FeedbackRefusal } | { limited: FeedbackLimited } | { arrived: false }

// The Feedback form (CONTEXT.md, #547), one for the whole app (FeedbackSheet
// in app.vue): `open` shows it, from the footers and Your Settings. What was
// typed stays when it is closed, so one can look something up on the page
// behind it, and is forgotten once it arrived or whoever typed it signs out.
export function useFeedback() {
  const open = useState('feedback-open', () => false)
  const draft = useState<FeedbackDraft>('feedback-draft', emptyDraft)
  return {
    open,
    draft,
    forget: () => {
      open.value = false
      draft.value = emptyDraft()
    },
  }
}

// Sending, for the form itself. `canSend`: whether this malkochen has a key
// for the service; null while unknown, and then the server decides.
export function useFeedbackSending() {
  const route = useRoute()
  const canSend = ref<boolean | null>(null)
  let ticket: { value: string, at: number } | null = null
  let fetching: Promise<void> = Promise.resolve()

  async function fetchTicket() {
    ticket = null
    const answer = await $fetch<FeedbackTicket>(FEEDBACK).catch(() => null)
    if (!answer) return
    ticket = { value: answer.ticket, at: Date.now() }
    canSend.value = answer.canSend
  }

  // Each time the form opens.
  function prepare() {
    fetching = fetchTicket()
  }

  // Sends the form once, with the page it is sent from; trying again is the
  // person's to decide. Checked by the server's rules first, page and all: it
  // counts towards the size. A ticket is only good a few seconds after it was
  // fetched, so a very quick sender waits for that here rather than being
  // refused.
  async function send(typed: Omit<FeedbackForm, 'page' | 'ticket'>): Promise<FeedbackResult> {
    const form = { ...typed, page: feedbackPageOf(route) }
    const checked = feedbackBody(form)
    if ('refused' in checked) return checked
    await fetching
    if (!ticket || Date.now() - ticket.at > TICKET_USE_MS) await fetchTicket()
    if (!ticket) return { arrived: false }
    const wait = ticket.at + FEEDBACK_TICKET_MIN_AGE_MS - Date.now()
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
    try {
      await $fetch(FEEDBACK, { method: 'POST', body: { ...form, ticket: ticket?.value } })
      return { arrived: true }
    }
    catch (error) {
      const { statusCode, data } = error as { statusCode?: number, data?: { data?: unknown } }
      if (statusCode === 400 && data?.data) return { refused: data.data as FeedbackRefusal }
      if (statusCode === 429 && data?.data) return { limited: data.data as FeedbackLimited }
      // Its ticket was refused: the next try fetches another.
      if (statusCode === 403) ticket = null
      return { arrived: false }
    }
  }

  return { canSend: readonly(canSend), prepare, send }
}

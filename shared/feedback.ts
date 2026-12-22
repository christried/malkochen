// Feedback (CONTEXT.md, #547): the rules the form checks before it sends and
// the server checks again before it forwards to christried-feedback. Pure.
// They follow that service's contract, `POST /v1/feedback` (christried/
// christried-feedback docs/integrating.md), so whatever they let through the
// service takes.

// A Message, a Bug Report and an Idea, as the service names them.
export const FEEDBACK_KINDS = ['message', 'bug-report', 'idea'] as const
export type FeedbackKind = typeof FEEDBACK_KINDS[number]

// The contract's limits: characters of a text once trimmed, as a person counts
// them; bytes of the whole body, the JSON in UTF-8; characters of the Version
// and of the page.
const TEXT_MAX = 5000
const BODY_MAX_BYTES = 16384
const VERSION_MAX = 50
const PAGE_MAX = 200

// How old the form's ticket must be before its Feedback is taken: less than
// anyone takes from opening the form to sending it. The form waits for it.
export const FEEDBACK_TICKET_MIN_AGE_MS = 3000

// The body of `POST /v1/feedback`. An absent optional field is left out,
// never sent empty.
export interface FeedbackBody {
  kind: FeedbackKind
  text: string
  replyAddress?: string
  page?: string
  appVersion?: string
}

// What the form posts to /api/feedback; anything, until feedbackBody has
// checked it. `website` is the honeypot, a field no person sees, and `ticket`
// what GET /api/feedback answered when the form opened.
export interface FeedbackForm {
  kind?: unknown
  text?: unknown
  replyAddress?: unknown
  page?: unknown
  website?: unknown
  ticket?: unknown
}

// What GET /api/feedback answers: the form's ticket, and whether this
// malkochen has a key for the service, so the form can send at all. Nothing
// else about the key.
export interface FeedbackTicket {
  ticket: string
  canSend: boolean
}

// What the rules refuse, and at which field the form says so.
export type FeedbackRefusal = { field: 'kind', problem: 'kind' } | { field: 'text', problem: 'empty' | 'tooLong' } | { field: 'replyAddress', problem: 'address' }

// What /api/feedback says (`data`) when a limit holds a Feedback back (429):
// one person's own limit, or that of everyone signed out together, and the
// seconds until the next one goes through.
export interface FeedbackLimited {
  limit: 'person' | 'signedOut'
  retryAfter: number
}

const segmenter = new Intl.Segmenter('de', { granularity: 'grapheme' })

// The characters of a text as a person sees them: an emoji, or a letter with
// its accent, counts once.
function charactersIn(text: string): number {
  let count = 0
  for (const _ of segmenter.segment(text)) count++
  return count
}

// The service checks addresses with zod's email. The same pattern here, as
// zod itself would be the browser's only use of it (tests/client/feedback.test.ts
// holds the two together).
const EMAIL = /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/
export const isReplyAddress = (value: string): boolean => EMAIL.test(value)

// A route's pattern: `/`, or segments that are a word or a `:placeholder`.
const PAGE = /^\/(?:(?::\w+|[a-z0-9-]+)(?:\/(?::\w+|[a-z0-9-]+))*)?$/
const isPage = (value: unknown): value is string => typeof value === 'string' && value.length <= PAGE_MAX && PAGE.test(value)

// The page the form sends: the pattern of the route the person is on
// (`/b/:board/:dish`), never its path, which names their Board or Dish or
// holds a Dish Link's secret. Vue Router writes a placeholder as `:board()`.
// None where no page of the app matched.
export function feedbackPageOf(route: { matched: readonly { path: string }[] }): string | undefined {
  const page = route.matched.at(-1)?.path.replace(/(:\w+)\(\)/g, '$1')
  return isPage(page) ? page : undefined
}

// The service's body from a filled-in form, or what is refused. The text goes
// as written. The Reply Address goes trimmed, only with a Message, and left
// out when empty, so the person stays anonymous. `appVersion` comes from the
// server alone; the size counts it at its longest all the same, so nothing
// the form lets through comes back too long. A page or a Version the service
// would refuse is left out.
export function feedbackBody(form: FeedbackForm | null | undefined, appVersion = ''): { body: FeedbackBody } | { refused: FeedbackRefusal } {
  const kind = FEEDBACK_KINDS.find(known => known === form?.kind)
  if (!kind) return { refused: { field: 'kind', problem: 'kind' } }

  const text = typeof form?.text === 'string' ? form.text : ''
  if (!text.trim()) return { refused: { field: 'text', problem: 'empty' } }
  const tooLong = { refused: { field: 'text', problem: 'tooLong' } } as const
  // Longer than the whole body may be, it needn't be counted.
  if (text.length > BODY_MAX_BYTES || charactersIn(text.trim()) > TEXT_MAX) return tooLong

  const body: FeedbackBody = { kind, text }
  const replyAddress = kind === 'message' && typeof form?.replyAddress === 'string' ? form.replyAddress.trim() : ''
  if (replyAddress) {
    if (!isReplyAddress(replyAddress)) return { refused: { field: 'replyAddress', problem: 'address' } }
    body.replyAddress = replyAddress
  }
  if (isPage(form?.page)) body.page = form.page
  if (appVersion && appVersion.length <= VERSION_MAX && !/\p{Cc}/u.test(appVersion)) body.appVersion = appVersion

  const longest = JSON.stringify({ ...body, appVersion: 'x'.repeat(VERSION_MAX) })
  if (new TextEncoder().encode(longest).length > BODY_MAX_BYTES) return tooLong
  return { body }
}

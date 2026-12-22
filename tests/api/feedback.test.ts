import { afterAll, beforeAll, beforeEach, describe, expect, inject, test, vi } from 'vitest'
import { createFeedbackClient, createFeedbackTickets, feedbackIpHash } from '../../server/feedback'
import { FEEDBACK_LIMITS } from '../../server/rate-limits'
import type { FeedbackForm, FeedbackLimited, FeedbackTicket } from '../../shared/feedback'
import { REFUSALS, startFeedbackService, type FeedbackService } from '../support/feedback-service'
import { TEST_AUTH_SECRET, TEST_FEEDBACK_KEY } from '../support/test-auth-env'
import { TEST_VERSION } from '../support/test-version'
import { ALLOWLISTED, anonymous, signIn, type Caller } from './client'
import { startApiServer, type RunningServer } from './server-boot'
import { CRON_SECRET } from './server-env'
import { databaseRows } from './time-travel'

// Feedback (CONTEXT.md, #547): /api/feedback forwards the form to
// christried-feedback, here a stand-in (feedback-service.ts), with exactly
// its contract's fields and nothing about who sent it; only 200 has arrived.
// Open to everyone, it checks the origin, the honeypot, the form's ticket and
// the fields, and limits what one person and everyone signed out may send in
// an hour. Made-up text and addresses only. Each test sends from an IP
// address of its own (x-forwarded-for, as Vercel sets it). These two users
// are used by this file only.
const BOCUSE = ALLOWLISTED[234]
const PEPIN = ALLOWLISTED[235]

const MINUTE = 60_000
const HOUR = 60 * MINUTE

let service: FeedbackService

beforeAll(async () => {
  service = await startFeedbackService()
})

afterAll(() => service.close())

beforeEach(async () => {
  service.forget()
  await databaseRows('delete from feedback_send')
})

let clients = 0
const newAddress = () => `2001:db8:547::${(++clients).toString(16)}`

// A ticket as the test server signs one, issued `age` ago: its clock can't be
// moved, so an older ticket is signed here with its secret.
const ticketOf = (age: number, secret = TEST_AUTH_SECRET) => createFeedbackTickets(secret, () => Date.now() - age).issue()

interface Sending { as?: Caller, from?: string, origin?: string | null }

// Sends a form as the browser does: from malkochen's own origin, with a
// ticket fetched a moment ago, unless a test says otherwise.
function send(form: FeedbackForm, { as = anonymous(), from = newAddress(), origin = inject('apiBaseUrl') }: Sending = {}) {
  return as.fetch('/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': from, ...(origin === null ? {} : { origin }) },
    body: JSON.stringify({ ticket: ticketOf(10_000), ...form }),
  })
}

const idea = (text = 'Ein Fach für Reste'): FeedbackForm => ({ kind: 'idea', text })
const dataOf = async (res: Response) => ((await res.json()) as { data?: unknown }).data

interface Counted { user_id: string | null, ip_hash: string | null, sent_at: Date }
const counted = () => databaseRows<Counted>('select user_id, ip_hash, sent_at from feedback_send order by sent_at')

// Feedback sent `minutes` ago, all from other people signed out.
const sentBefore = (count: number, minutes: number) =>
  databaseRows('insert into feedback_send (ip_hash, sent_at) select \'other-\' || n, now() - make_interval(mins => $2) from generate_series(1, $1) n', [count, minutes])

describe('a Feedback that arrives', () => {
  test('a Message goes to the service with the key, its Reply Address, the page and the Version, and nothing else', async () => {
    const res = await send({ kind: 'message', text: ' Danke für den Wochenplan!\n', replyAddress: ' koch@example.com ', page: '/b/:board', name: 'Vera' } as FeedbackForm)
    expect(res.status).toBe(204)
    expect(service.requests).toEqual([{
      method: 'POST',
      path: '/v1/feedback',
      authorization: `Bearer ${TEST_FEEDBACK_KEY}`,
      contentType: 'application/json',
      body: { kind: 'message', text: ' Danke für den Wochenplan!\n', replyAddress: 'koch@example.com', page: '/b/:board', appVersion: TEST_VERSION },
    }])
  })

  test.each(['bug-report', 'idea'])('a %s goes without a Reply Address, even when one was sent', async (kind) => {
    expect((await send({ kind, text: 'Der Timer fehlt', replyAddress: 'koch@example.com' })).status).toBe(204)
    expect(service.requests.map(r => r.body)).toEqual([{ kind, text: 'Der Timer fehlt', appVersion: TEST_VERSION }])
  })

  test('signed in, nothing about the account goes along, and the Event Log says nothing', async () => {
    const bocuse = await signIn(BOCUSE)
    const { id } = await (await bocuse.fetch('/api/me')).json() as { id: string }
    const events = () => databaseRows('select id from event_log where user_id = $1', [id])
    const before = (await events()).length

    expect((await send(idea(), { as: bocuse })).status).toBe(204)

    expect(service.requests.map(r => r.body)).toEqual([{ kind: 'idea', text: 'Ein Fach für Reste', appVersion: TEST_VERSION }])
    expect(await events()).toHaveLength(before)
  })

  test('someone who is still to pick their Username can send one too', async () => {
    const pepin = await signIn(PEPIN, { username: 'none' })
    expect((await send(idea(), { as: pepin })).status).toBe(204)
    expect((await counted())[0]!.user_id).not.toBeNull()
  })
})

describe('a Feedback that doesn\'t arrive', () => {
  test.each(Object.keys(REFUSALS).map(Number) as (keyof typeof REFUSALS)[])('is answered 502 when the service says %i, is sent once and gives its count back', async (status) => {
    service.answer(status)
    expect((await send(idea())).status).toBe(502)
    expect(service.requests).toHaveLength(1)
    expect(await counted()).toEqual([])
  })

  test('is answered 502 when the service can\'t be reached', async () => {
    service.answer('cut')
    expect((await send(idea())).status).toBe(502)
    expect(await counted()).toEqual([])
  })

  test.each([
    [{ kind: 'question', text: 'Hallo' }, { field: 'kind', problem: 'kind' }],
    [{ kind: 'idea', text: ' ' }, { field: 'text', problem: 'empty' }],
    [{ kind: 'idea', text: 'a'.repeat(5001) }, { field: 'text', problem: 'tooLong' }],
    [{ kind: 'message', text: 'Hallo', replyAddress: 'koch@example' }, { field: 'replyAddress', problem: 'address' }],
  ])('is refused at its field, neither sent nor counted (%#)', async (form, refusal) => {
    const res = await send(form)
    expect(res.status).toBe(400)
    expect(await dataOf(res)).toEqual(refusal)
    expect(service.requests).toEqual([])
    expect(await counted()).toEqual([])
  })
})

// The client by itself, where the test server can't be made to show it.
describe('handing it to the service', () => {
  const body = { kind: 'message', text: 'Geheime Suppe', replyAddress: 'koch@example.com', page: '/b/:board' } as const

  test('a service that never answers is given up on', async () => {
    service.answer('silent')
    expect(await createFeedbackClient({ url: service.url, key: TEST_FEEDBACK_KEY, timeoutMs: 200 }).send(body)).toBe('notArrived')
    expect(service.requests).toHaveLength(1)
  })

  test('a refusal is logged with its status and field, never with what was sent', async () => {
    service.answer(400)
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(await createFeedbackClient({ url: service.url, key: TEST_FEEDBACK_KEY }).send(body)).toBe('notArrived')
      expect(log.mock.calls).toEqual([['[feedback] not taken: 400 "replyAddress"']])
    }
    finally {
      log.mockRestore()
    }
  })
})

describe('in place of a sign-in', () => {
  // Refused before the limits: neither sent nor counted.
  async function expectNothingDone() {
    expect(service.requests).toEqual([])
    expect(await counted()).toEqual([])
  }

  test('GET /api/feedback answers a ticket and whether Feedback can be sent, and nothing about the key', async () => {
    const res = await anonymous().fetch('/api/feedback')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    expect(await res.json()).toEqual({ ticket: expect.stringMatching(/^\d+\.[\w-]{43}$/), canSend: true })
  })

  test('the form\'s ticket is good from 3 seconds after it was fetched', async () => {
    const { ticket } = await (await anonymous().fetch('/api/feedback')).json() as FeedbackTicket
    const early = await send({ ...idea(), ticket })
    expect(early.status).toBe(403)
    expect(await dataOf(early)).toEqual({ ticket: 'invalid' })
    await expectNothingDone()

    await new Promise(resolve => setTimeout(resolve, 3100))
    expect((await send({ ...idea(), ticket })).status).toBe(204)
  })

  test('a ticket that is missing, forged or older than a day is refused', async () => {
    const [issuedAt, signature] = ticketOf(10_000).split('.')
    for (const ticket of [undefined, null, '', 7, 'ticket', ticketOf(24 * HOUR + MINUTE), ticketOf(-HOUR), ticketOf(10_000, 'another-secret-another-secret-012345'), `${Number(issuedAt) - HOUR}.${signature}`]) {
      expect((await send({ ...idea(), ticket })).status, String(ticket)).toBe(403)
    }
    await expectNothingDone()
  })

  test('only a browser on malkochen itself can send: another origin, or none, is refused', async () => {
    for (const origin of ['https://elsewhere.example', 'null', null]) expect((await send(idea(), { origin })).status).toBe(403)
    await expectNothingDone()
  })

  test('the honeypot filled in is answered as if it had arrived', async () => {
    expect((await send({ ...idea(), website: 'https://spam.example', ticket: undefined })).status).toBe(204)
    await expectNothingDone()
  })
})

describe('the limits', () => {
  async function expectLimited(res: Response, limit: FeedbackLimited['limit'], minutes: number) {
    expect(res.status).toBe(429)
    const limited = await dataOf(res) as FeedbackLimited
    expect(limited.limit).toBe(limit)
    // The tests take a few seconds of it.
    expect(limited.retryAfter).toBeLessThanOrEqual(minutes * 60)
    expect(limited.retryAfter).toBeGreaterThan(minutes * 60 - 30)
    expect(res.headers.get('retry-after')).toBe(String(limited.retryAfter))
  }

  test('one account sends 5 an hour, from whatever address, and the next goes through when the first is an hour old', async () => {
    const bocuse = await signIn(BOCUSE)
    for (let n = 0; n < 5; n++) expect((await send(idea(), { as: bocuse })).status).toBe(204)
    await expectLimited(await send(idea(), { as: bocuse }), 'person', 60)
    expect(service.requests).toHaveLength(5)

    // The first of them ten minutes before the others.
    await databaseRows('update feedback_send set sent_at = sent_at - interval \'10 minutes\' where id = (select id from feedback_send order by sent_at limit 1)')
    await expectLimited(await send(idea(), { as: bocuse }), 'person', 50)
    await databaseRows('update feedback_send set sent_at = sent_at - interval \'50 minutes\' where id = (select id from feedback_send order by sent_at limit 1)')
    expect((await send(idea(), { as: bocuse })).status).toBe(204)
    expect(await counted()).toHaveLength(5)
  })

  test('signed out, one IP address sends 5 an hour, and only a keyed hash of it is stored', async () => {
    const from = newAddress()
    for (let n = 0; n < 5; n++) expect((await send(idea(), { from })).status).toBe(204)
    await expectLimited(await send(idea(), { from }), 'person', 60)
    // Next door, and an account signed in on the same address, still can.
    expect((await send(idea())).status).toBe(204)
    expect((await send(idea(), { from, as: await signIn(BOCUSE) })).status).toBe(204)

    const rows = await counted()
    expect(rows.filter(row => row.ip_hash === feedbackIpHash(TEST_AUTH_SECRET, from) && row.user_id === null)).toHaveLength(5)
    expect(JSON.stringify(rows)).not.toContain(from)
  })

  test('everyone signed out sends 30 an hour together, which an account neither counts towards nor is held back by', async () => {
    const bocuse = await signIn(BOCUSE)
    await sentBefore(FEEDBACK_LIMITS.signedOut - 1, 20)
    expect((await send(idea(), { as: bocuse })).status).toBe(204)
    expect((await send(idea())).status).toBe(204)
    await expectLimited(await send(idea()), 'signedOut', 40)
    expect((await send(idea(), { as: bocuse })).status).toBe(204)
  })

  test('sent at once, no more than the limit slip through', async () => {
    const from = newAddress()
    const answers = await Promise.all(Array.from({ length: 8 }, () => send(idea(), { from })))
    expect(answers.map(res => res.status).sort()).toEqual([204, 204, 204, 204, 204, 429, 429, 429])
  })

  test('what is older than an hour is gone with the next Feedback, and with the daily cleanup', async () => {
    await sentBefore(3, 61)
    await send(idea())
    expect(await counted()).toHaveLength(1)

    await databaseRows('delete from feedback_send')
    await sentBefore(3, 61)
    await sentBefore(2, 59)
    expect((await anonymous().fetch('/api/cron/cleanup', { headers: { authorization: `Bearer ${CRON_SECRET}` } })).status).toBe(200)
    expect(await counted()).toHaveLength(2)
  })
})

// The test server has a key, so a second one is started without.
describe('without a key', () => {
  let keyless: RunningServer

  beforeAll(async () => {
    keyless = await startApiServer({ port: 3193, databaseUrl: inject('databaseUrl'), env: { FEEDBACK_KEY: '' } })
  }, 60_000)

  afterAll(() => keyless.stop())

  test('the form is told that it can\'t send, and nothing is sent or counted', async () => {
    expect(await (await fetch(`${keyless.baseUrl}/api/feedback`)).json()).toMatchObject({ canSend: false })
    const res = await fetch(`${keyless.baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': keyless.baseUrl },
      body: JSON.stringify({ ...idea(), ticket: ticketOf(10_000) }),
    })
    expect(res.status).toBe(503)
    expect(service.requests).toEqual([])
    expect(await counted()).toEqual([])
  })
})

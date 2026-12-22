import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { postDish } from './boards'
import { ALLOWLISTED, anonymous, signIn, speaking, type Caller } from './client'
import { startResendService, type ResendService, type SentEmail } from '../support/resend-service'
import { CRON_SECRET } from './server-env'
import { agePlanTold } from './time-travel'
import { addDays } from '../../app/board/week-days'
import { berlinDay } from '../../app/strings/intl'
import { RECIPE_BLOG } from '../support/source-lookup-fixtures'
import { OPERATOR, TEST_RESEND_API_KEY } from '../support/test-auth-env'

// The Email Digest (#220): a Member switches it on in their settings (PUT
// /api/me/email-digest, DELETE switches it off), for all their Boards. Once a
// day Vercel Cron calls GET /api/cron/email-digest with CRON_SECRET, and each
// Member who switched it on gets one email listing the Dishes other Members
// added to their Boards since the last run, if there are any. The emails go
// to a stand-in for Resend, which keeps them. The users below are used by
// this file only.

const WU = ALLOWLISTED[66]
const CONWAY = ALLOWLISTED[67]
const PEREY = ALLOWLISTED[68]
const BLACKWELL = ALLOWLISTED[69]
const SAMMET = ALLOWLISTED[70]
// Of the tests of what is planned (#490).
const ARTUSI = ALLOWLISTED[257]
const SLATER = ALLOWLISTED[258]

interface Board { id: string, slug: string, name: string, emoji: string, inviteToken: string }
interface Dish { id: string, code: string }

let resend: ResendService

beforeAll(async () => {
  resend = await startResendService()
})

afterAll(() => resend.close())

beforeEach(() => resend.forget())

// Everyone a test switched it on for is off again after it, so the next
// test's run sends them nothing.
const switchedOn: Caller[] = []
afterEach(async () => {
  for (const caller of switchedOn.splice(0)) await switchOff(caller)
})

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

const switchOn = (caller: Caller) => caller.fetch('/api/me/email-digest', { method: 'PUT' })
const switchOff = (caller: Caller) => caller.fetch('/api/me/email-digest', { method: 'DELETE' })

async function isOn(caller: Caller): Promise<boolean> {
  const res = await caller.fetch('/api/me/email-digest')
  expect(res.status).toBe(200)
  return (await res.json() as { on: boolean }).on
}

async function switchedOnFor(caller: Caller): Promise<Caller> {
  expect((await switchOn(caller)).status).toBe(204)
  switchedOn.push(caller)
  return caller
}

const runDigest = (authorization: string | null = `Bearer ${CRON_SECRET}`) =>
  anonymous().fetch('/api/cron/email-digest', authorization ? { headers: { authorization } } : {})

async function run() {
  expect((await runDigest()).status).toBe(200)
}

const usernameOf = async (caller: Caller): Promise<string> => (await (await caller.fetch('/api/me')).json() as { name: string }).name
const getBoard = (caller: Caller, id: string): Promise<Board> => caller.fetch(`/api/boards/${id}`).then(res => res.json())

// A new Board of `owner`'s, with `members` joined.
async function sharedBoard(owner: Caller, members: Caller[], name: string, emoji = '🍜'): Promise<Board> {
  const res = await owner.fetch('/api/boards', json('POST', { name, emoji }))
  expect(res.status).toBe(201)
  const { id } = await res.json() as { id: string }
  const { inviteToken } = await getBoard(owner, id)
  for (const member of members) {
    expect((await member.fetch(`/api/invites/${inviteToken}/join`, { method: 'POST' })).status).toBe(200)
  }
  return getBoard(owner, id)
}

async function addDish(caller: Caller, boardId: string, title: string): Promise<Dish> {
  const res = await postDish(caller, boardId, { title, placeholder: 'bowl' })
  expect(res.status).toBe(201)
  return res.json()
}

const emailsTo = (email: string): SentEmail[] => resend.sent.filter(e => e.to.includes(email))

test('the digest is off until a Member switches it on, and stays on in every session until they switch it off', async () => {
  const wu = await signIn(WU)
  expect(await isOn(wu)).toBe(false)

  await switchedOnFor(wu)
  expect(await isOn(wu)).toBe(true)
  // Another device: a session of its own.
  const wuElsewhere = await signIn(WU)
  expect(await isOn(wuElsewhere)).toBe(true)
  // Switching it on again changes nothing.
  expect((await switchOn(wuElsewhere)).status).toBe(204)
  expect(await isOn(wu)).toBe(true)

  expect((await switchOff(wuElsewhere)).status).toBe(204)
  expect(await isOn(wu)).toBe(false)
  expect((await switchOff(wu)).status).toBe(204)
  expect(await isOn(wu)).toBe(false)
})

test('only signed-in users have a digest switch', async () => {
  expect((await anonymous().fetch('/api/me/email-digest')).status).toBe(401)
  expect((await anonymous().fetch('/api/me/email-digest', { method: 'PUT' })).status).toBe(401)
})

test.each([
  ['no secret', null],
  ['a wrong secret', 'Bearer not-the-cron-secret-not-it'],
  ['the secret without "Bearer"', CRON_SECRET],
])('the job refuses a request with %s and sends nothing', async (_, authorization) => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(wu, [conway], 'Abendbrot')
  await addDish(conway, board.id, 'Ofengemüse')

  expect((await runDigest(authorization)).status).toBe(401)
  expect(resend.sent).toEqual([])

  // The Dish is still news for the next real run.
  await run()
  expect(emailsTo(WU)).toHaveLength(1)
})

test('the job is refused to a signed-in Member too', async () => {
  const wu = await signIn(WU)
  expect((await wu.fetch('/api/cron/email-digest')).status).toBe(401)
})

test('a Member who switched it on gets one email listing the Dishes others added, with the Board and who added each', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const perey = await signIn(PEREY)
  const kochclub = await sharedBoard(wu, [conway, perey], 'Kochclub', '🍪')
  const sonntag = await sharedBoard(perey, [wu], 'Sonntag', '🥞')
  const linsen = await addDish(conway, kochclub.id, 'Linsensuppe')
  await addDish(perey, kochclub.id, 'Dal')
  await addDish(perey, sonntag.id, 'Pfannkuchen')

  await run()

  const emails = emailsTo(WU)
  expect(emails).toHaveLength(1)
  const [email] = emails
  expect(email!.to).toEqual([WU])
  expect(email!.from).toBe('malkochen <malkochen@christried.me>')
  expect(email!.subject).toBe('3 neue Gerichte auf deinen Boards')
  for (const part of [email!.text, email!.html]) {
    // Greeted by their Username.
    expect(part).toContain(`Hallo ${await usernameOf(wu)}!`)
    expect(part).toContain('🍪 Kochclub')
    expect(part).toContain('🥞 Sonntag')
    expect(part).toContain('Linsensuppe')
    expect(part).toContain('Dal')
    expect(part).toContain('Pfannkuchen')
    expect(part).toContain(`von ${await usernameOf(conway)}`)
    expect(part).toContain(`von ${await usernameOf(perey)}`)
    // Links back to the app.
    expect(part).toContain(`/b/${kochclub.slug}`)
    expect(part).toContain(`/b/${sonntag.slug}`)
    expect(part).toContain(`/b/${kochclub.slug}/linsensuppe-${linsen.code}`)
  }
  expect(resend.keys.every(key => key === `Bearer ${TEST_RESEND_API_KEY}`)).toBe(true)
  // Conway and Perey never switched it on.
  expect(emailsTo(CONWAY)).toEqual([])
  expect(emailsTo(PEREY)).toEqual([])
})

test('no email for a Member who switched it off, whose only new Dishes are their own, or who has nothing new', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await switchedOnFor(await signIn(CONWAY))
  const perey = await switchedOnFor(await signIn(PEREY))
  const blackwell = await signIn(BLACKWELL)
  const board = await sharedBoard(wu, [conway, blackwell], 'Mittagstisch')
  await sharedBoard(perey, [], 'Nur für mich')
  // Wu switched it off again.
  expect((await switchOff(wu)).status).toBe(204)
  // Conway's only new Dish is their own.
  await addDish(conway, board.id, 'Shakshuka')
  // A Dish deleted again is no news either.
  const deleted = await addDish(blackwell, board.id, 'Doch nicht')
  expect((await blackwell.fetch(`/api/dishes/${deleted.id}`, { method: 'DELETE' })).status).toBe(204)

  await run()

  expect(emailsTo(WU)).toEqual([])
  expect(emailsTo(CONWAY)).toEqual([])
  // Perey: nothing new at all.
  expect(emailsTo(PEREY)).toEqual([])
})

test('a Recipe change is no news: it brings no email (#494)', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(wu, [conway], 'Rezeptpost')
  const dish = await addDish(conway, board.id, 'Hummus')
  await run()
  expect(emailsTo(WU)).toHaveLength(1)
  resend.forget()

  const res = await conway.fetch(`/api/dishes/${dish.id}`, json('PATCH', { recipe: { ingredients: ['1 Dose Kichererbsen'], steps: ['Pürieren.'] } }))
  expect(res.status).toBe(200)
  await run()

  expect(emailsTo(WU)).toEqual([])
})

test('a Recipe the Recipe Finder found is no news: it brings no email (#500)', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(wu, [conway], 'Rezeptfund')
  const added = await postDish(conway, board.id, { title: 'Linsenlasagne', placeholder: 'bowl', source: { link: RECIPE_BLOG, kind: 'blog' } })
  expect(added.status).toBe(201)
  const dish = await added.json() as Dish
  await run()
  expect(emailsTo(WU)).toHaveLength(1)
  resend.forget()
  const { id } = await (await conway.fetch('/api/me')).json() as { id: string }
  expect((await (await signIn(OPERATOR)).fetch(`/api/admin/recipe-finder/${id}`, json('PUT', { on: true }))).status).toBe(200)

  const res = await conway.fetch(`/api/dishes/${dish.id}/find-recipe`, { method: 'POST' })
  expect(res.status).toBe(200)
  await run()

  expect(emailsTo(WU)).toEqual([])
})

test('a Dish is listed once: the next day\'s digest has only what was added since', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(wu, [conway], 'Wochenplan')
  await addDish(conway, board.id, 'Gnocchi')
  await run()
  expect(emailsTo(WU)).toHaveLength(1)

  resend.forget()
  await run()
  expect(emailsTo(WU)).toEqual([])

  await addDish(conway, board.id, 'Risotto')
  await run()
  const [email] = emailsTo(WU)
  expect(email!.text).toContain('Risotto')
  expect(email!.text).not.toContain('Gnocchi')
  expect(email!.subject).toBe('1 neues Gericht in 🍜 Wochenplan')
})

test('only Dishes of Boards the Member is on: never another Board\'s, nor what was added before they joined', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const sammet = await signIn(SAMMET)
  const theirs = await sharedBoard(conway, [sammet], 'Ohne Wu')
  await addDish(sammet, theirs.id, 'Geheimrezept')
  const later = await sharedBoard(conway, [], 'Später dabei')
  await addDish(conway, later.id, 'Vor Wus Zeit')
  const { inviteToken } = await getBoard(conway, later.id)
  expect((await wu.fetch(`/api/invites/${inviteToken}/join`, { method: 'POST' })).status).toBe(200)
  await addDish(conway, later.id, 'Seit Wu dabei ist')

  await run()

  const [email] = emailsTo(WU)
  expect(email!.text).toContain('Seit Wu dabei ist')
  expect(email!.text).not.toContain('Vor Wus Zeit')
  expect(email!.text).not.toContain('Geheimrezept')
  expect(email!.text).not.toContain('Ohne Wu')
})

test('a digest Resend refused goes out with the next run, nothing lost', async () => {
  const wu = await switchedOnFor(await signIn(WU))
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(wu, [conway], 'Vorratskammer')
  await addDish(conway, board.id, 'Kimchi')

  resend.answer(500)
  await run()
  expect(emailsTo(WU)).toEqual([])

  resend.answer(200)
  await run()
  const [email] = emailsTo(WU)
  expect(email!.text).toContain('Kimchi')
})

test('each recipient gets it in their own language: their choice, else what their browser asked for last (#328)', async () => {
  // Wu's browser asks for English, but Wu chose German; Perey's asks for English.
  const wu = speaking(await switchedOnFor(await signIn(WU)), 'en-GB')
  const perey = speaking(await switchedOnFor(await signIn(PEREY)), 'en-US,en')
  const conway = await signIn(CONWAY)
  const board = await sharedBoard(conway, [wu, perey], 'Zweisprachig')
  expect((await wu.fetch('/api/me/language', json('PUT', { language: 'de' }))).status).toBe(200)

  try {
    await addDish(conway, board.id, 'Gnocchi')
    await run()

    expect(emailsTo(WU)[0]!.subject).toBe('1 neues Gericht in 🍜 Zweisprachig')
    expect(emailsTo(PEREY)[0]!.subject).toBe('1 new dish in 🍜 Zweisprachig')
  }
  finally {
    await wu.fetch('/api/me/language', json('PUT', { language: 'auto' }))
  }
})

// Comments and Votes (#353): after a Board's new Dishes, „Im Verlauf" lists
// the Comments others wrote and the Votes they gave since the last run.
describe('Comments and Votes', () => {
  async function commented(caller: Caller, dish: Dish, text: string): Promise<{ id: string }> {
    const res = await caller.fetch(`/api/dishes/${dish.id}/comments`, json('POST', { text }))
    expect(res.status).toBe(201)
    return res.json()
  }

  async function voted(caller: Caller, dish: Dish, up: boolean) {
    expect((await caller.fetch(`/api/dishes/${dish.id}/vote`, json('PUT', { up }))).status).toBe(200)
  }

  async function cooked(caller: Caller, dish: Dish) {
    expect((await caller.fetch(`/api/dishes/${dish.id}/cook`, { method: 'POST' })).status).toBe(200)
  }

  // A Board of Wu's with Conway and Perey and a Cooked Dish on it, covered
  // by a run already; Wu has the digest on.
  async function talkingBoard(name: string) {
    const wu = await switchedOnFor(await signIn(WU))
    const conway = await signIn(CONWAY)
    const perey = await signIn(PEREY)
    const board = await sharedBoard(wu, [conway, perey], name, '🍪')
    const dal = await addDish(wu, board.id, 'Linsen-Dal')
    await cooked(wu, dal)
    await run()
    resend.forget()
    return { wu, conway, perey, board, dal, con: await usernameOf(conway), per: await usernameOf(perey) }
  }

  test('a section per Board after its new Dishes: who wrote or gave what, on which Dish', async () => {
    const { conway, perey, board, dal, con, per } = await talkingBoard('Verlauf')
    const ramen = await addDish(perey, board.id, 'Ramen')
    await commented(conway, dal, 'Hab ich gestern nachgekocht. Super!')
    await voted(perey, dal, false)

    await run()

    const [email] = emailsTo(WU)
    expect(email!.subject).toBe('1 neues Gericht in 🍪 Verlauf')
    expect(email!.text).toContain(`/b/${board.slug}/ramen-${ramen.code}`)
    expect(email!.text).toContain('Im Verlauf')
    expect(email!.text).toContain(`${con} zu Linsen-Dal: „Hab ich gestern nachgekocht. Super!“`)
    expect(email!.text).toContain(`${per} fand Linsen-Dal nicht so gut 👎`)
    expect(email!.text).toContain(`/b/${board.slug}/linsen-dal-${dal.code}#verlauf`)
  })

  test('without new Dishes, the Comments and Votes alone make a digest', async () => {
    const { conway, dal, con } = await talkingBoard('Nur Gerede')
    await commented(conway, dal, 'Lecker')
    await voted(conway, dal, true)

    await run()

    const [email] = emailsTo(WU)
    expect(email!.subject).toBe('1 Kommentar und 1 Daumen in 🍪 Nur Gerede')
    expect(email!.text).toContain(`${con} fand Linsen-Dal gut 👍`)
  })

  test('each listed once: the next run has only what came since, and a Vote changed since isn\'t listed again', async () => {
    const { conway, perey, dal, per } = await talkingBoard('Einmal')
    const first = await commented(conway, dal, 'Erster')
    await voted(perey, dal, true)
    await run()
    expect(emailsTo(WU)).toHaveLength(1)

    resend.forget()
    // Edited, and changed: nothing new.
    expect((await conway.fetch(`/api/comments/${first.id}`, json('PATCH', { text: 'Erster, bearbeitet' }))).status).toBe(200)
    await voted(perey, dal, false)
    await run()
    expect(emailsTo(WU)).toEqual([])

    await commented(conway, dal, 'Zweiter')
    await run()
    const [email] = emailsTo(WU)
    expect(email!.text).toContain('„Zweiter“')
    expect(email!.text).not.toContain('Erster')
    expect(email!.text).not.toContain(per)
  })

  test('nothing of one\'s own, from before joining, deleted, or on an Archived Dish', async () => {
    const { wu, conway, perey, board, dal } = await talkingBoard('Leise')
    // Wu's own.
    await commented(wu, dal, 'Meins')
    await voted(wu, dal, true)
    // Deleted again.
    const deleted = await commented(conway, dal, 'Ups')
    expect((await conway.fetch(`/api/comments/${deleted.id}`, { method: 'DELETE' })).status).toBe(204)
    // On a Dish archived since.
    const ramen = await addDish(wu, board.id, 'Ramen')
    await cooked(wu, ramen)
    await run()
    resend.forget()
    await commented(perey, ramen, 'Zu Ramen')
    await voted(perey, ramen, true)
    expect((await wu.fetch(`/api/dishes/${ramen.id}`, { method: 'DELETE' })).status).toBe(204)

    // Before Wu joined: Conway's Board, talked about first.
    const later = await sharedBoard(conway, [perey], 'Später dabei')
    const gnocchi = await addDish(conway, later.id, 'Gnocchi')
    await cooked(conway, gnocchi)
    await commented(perey, gnocchi, 'Vor Wus Zeit')
    await voted(perey, gnocchi, true)
    const { inviteToken } = await getBoard(conway, later.id)
    expect((await wu.fetch(`/api/invites/${inviteToken}/join`, { method: 'POST' })).status).toBe(200)

    await run()

    expect(emailsTo(WU)).toEqual([])
  })

  // ADR 0012: what was made offline is sent once malkochen answers again,
  // dated when it was made; the digest goes by when it arrived.
  test('a Comment written offline before the last run is in the next one, as it arrived after it', async () => {
    const { conway, dal, con } = await talkingBoard('Funkloch')
    const madeAt = new Date(Date.now() - 3600_000).toISOString()
    expect((await conway.fetch(`/api/dishes/${dal.id}/comments`, json('POST', { text: 'Von gestern Abend', madeAt }))).status).toBe(201)

    await run()

    const [email] = emailsTo(WU)
    expect(email!.text).toContain(`${con} zu Linsen-Dal: „Von gestern Abend“`)
  })

  test('in the recipient\'s language', async () => {
    const { wu, conway, dal, con } = await talkingBoard('Sprachen')
    expect((await wu.fetch('/api/me/language', json('PUT', { language: 'en' }))).status).toBe(200)
    try {
      await commented(conway, dal, 'Yum')
      await run()
      const [email] = emailsTo(WU)
      expect(email!.subject).toBe('1 comment in 🍪 Sprachen')
      expect(email!.text).toContain('In the history')
      expect(email!.text).toContain(`${con} on Linsen-Dal: “Yum”`)
    }
    finally {
      await wu.fetch('/api/me/language', json('PUT', { language: 'auto' }))
    }
  })
})

// What is planned (#490): a Board's Planned Dishes of today and tomorrow
// (German time), for its Members who have the digest on, whoever planned them.
describe('what is planned for today and tomorrow', () => {
  const today = () => berlinDay(new Date())
  const inDays = (count: number) => addDays(today(), count)

  async function planned(caller: Caller, board: Board, dish: Dish, day: string): Promise<void> {
    const res = await caller.fetch(`/api/boards/${board.id}/planned-dishes`, json('POST', { id: randomUUID(), dishId: dish.id, day }))
    expect(res.status).toBe(201)
  }

  // Every Board of a test goes after it, so its plan isn't in the next one's.
  const boards: [Caller, Board][] = []
  afterEach(async () => {
    for (const [owner, { id }] of boards.splice(0)) expect((await owner.fetch(`/api/boards/${id}`, { method: 'DELETE' })).status).toBe(204)
  })

  // A Board of Artusi's with Slater and `titles` on it, its news covered by a run
  // already; Artusi has the digest on, and the day's plan is untold again.
  async function plannedBoard(name: string, ...titles: string[]) {
    const artusi = await switchedOnFor(await signIn(ARTUSI))
    const slater = await signIn(SLATER)
    const board = await sharedBoard(artusi, [slater], name, '🗓️')
    const dishes: Dish[] = []
    boards.push([artusi, board])
    for (const title of titles) dishes.push(await addDish(artusi, board.id, title))
    await run()
    await agePlanTold(ARTUSI)
    resend.forget()
    return { artusi, slater, board, dishes }
  }

  test('with nothing new, the plan alone makes a digest: today and tomorrow, not yesterday or the day after', async () => {
    const { artusi, slater, board, dishes: [linsen, dal, ramen, wok] } = await plannedBoard('Geplant', 'Linsensuppe', 'Dal', 'Ramen', 'Wok')
    await planned(slater, board, dal!, inDays(1))
    // Artusi's own plan is told as well: it is a plan, not news.
    await planned(artusi, board, linsen!, today())
    await planned(artusi, board, ramen!, inDays(2))
    await planned(artusi, board, wok!, inDays(-1))

    await run()

    const emails = emailsTo(ARTUSI)
    expect(emails).toHaveLength(1)
    const [email] = emails
    expect(email!.subject).toBe('2 Gerichte geplant in 🗓️ Geplant')
    expect(email!.text).toContain('Heute und morgen geplant')
    expect(email!.text.indexOf('Heute: Linsensuppe')).toBeGreaterThan(0)
    expect(email!.text.indexOf('Morgen: Dal')).toBeGreaterThan(email!.text.indexOf('Heute: Linsensuppe'))
    expect(email!.text).toContain(`/b/${board.slug}/linsensuppe-${linsen!.code}`)
    expect(email!.text).not.toContain('Ramen')
    expect(email!.text).not.toContain('Wok')
    // Slater is on the Board too, without the digest.
    expect(emailsTo(SLATER)).toEqual([])
  })

  test('beside news, at the end of its Board; a Board with only a plan is listed as well', async () => {
    const { artusi, slater, board, dishes: [linsen] } = await plannedBoard('Beides', 'Linsensuppe')
    const other = await sharedBoard(artusi, [], 'Allein geplant', '🥞')
    boards.push([artusi, other])
    const pancakes = await addDish(artusi, other.id, 'Pfannkuchen')
    await planned(artusi, board, linsen!, today())
    await planned(artusi, other, pancakes, inDays(1))
    await addDish(slater, board.id, 'Gnocchi')

    await run()

    const [email] = emailsTo(ARTUSI)
    expect(email!.subject).toBe('1 neues Gericht auf deinen Boards')
    expect(email!.text).toContain('🥞 Allein geplant')
    expect(email!.text).toContain('Morgen: Pfannkuchen')
    expect(email!.text.indexOf('Heute: Linsensuppe')).toBeGreaterThan(email!.text.indexOf('Gnocchi'))
  })

  test('a Dish planned twice on a day is named once, one cooked today already or archived not at all', async () => {
    const { artusi, board, dishes: [linsen, dal, ramen] } = await plannedBoard('Einmal', 'Linsensuppe', 'Dal', 'Ramen')
    for (const dish of [linsen!, linsen!, dal!, ramen!]) await planned(artusi, board, dish, today())
    // Dal is planned for tomorrow too: today's Cooking doesn't tick that one.
    await planned(artusi, board, dal!, inDays(1))
    expect((await artusi.fetch(`/api/dishes/${dal!.id}/cook`, { method: 'POST' })).status).toBe(200)
    expect((await artusi.fetch(`/api/dishes/${ramen!.id}`, { method: 'DELETE' })).status).toBe(204)

    await run()

    const [email] = emailsTo(ARTUSI)
    expect(email!.subject).toBe('2 Gerichte geplant in 🗓️ Einmal')
    expect(email!.text.split('Heute: Linsensuppe')).toHaveLength(2)
    expect(email!.text).not.toContain('Heute: Dal')
    expect(email!.text).toContain('Morgen: Dal')
    expect(email!.text).not.toContain('Ramen')
  })

  test('told once a day, however often the job runs; the next day tells that day\'s', async () => {
    const { artusi, board, dishes: [linsen] } = await plannedBoard('Täglich', 'Linsensuppe')
    await planned(artusi, board, linsen!, today())
    await run()
    expect(emailsTo(ARTUSI)).toHaveLength(1)

    resend.forget()
    await run()
    expect(emailsTo(ARTUSI)).toEqual([])

    await agePlanTold(ARTUSI)
    await run()
    expect(emailsTo(ARTUSI)).toHaveLength(1)
  })

  test('a digest Resend refused tells the plan with the next run', async () => {
    const { artusi, board, dishes: [linsen] } = await plannedBoard('Nochmal', 'Linsensuppe')
    await planned(artusi, board, linsen!, today())

    resend.answer(500)
    await run()
    expect(emailsTo(ARTUSI)).toEqual([])

    resend.answer(200)
    await run()
    expect(emailsTo(ARTUSI)[0]!.text).toContain('Heute: Linsensuppe')
  })

  test('never another Board\'s plan, nor that of a Board the Member has left', async () => {
    const { artusi, slater, board, dishes: [linsen] } = await plannedBoard('Mittendrin', 'Linsensuppe')
    const theirs = await sharedBoard(slater, [artusi], 'Bald ohne Artusi')
    const dal = await addDish(slater, theirs.id, 'Dal')
    const never = await sharedBoard(slater, [], 'Nie mit Artusi')
    const ramen = await addDish(slater, never.id, 'Ramen')
    await planned(slater, board, linsen!, today())
    await planned(slater, theirs, dal, today())
    await planned(slater, never, ramen, today())
    const { id } = await (await artusi.fetch('/api/me')).json() as { id: string }
    expect((await artusi.fetch(`/api/boards/${theirs.id}/members/${id}`, { method: 'DELETE' })).status).toBe(204)

    await run()

    const [email] = emailsTo(ARTUSI)
    expect(email!.text).toContain('Linsensuppe')
    expect(email!.text).not.toContain('Dal')
    expect(email!.text).not.toContain('Ramen')
  })
})

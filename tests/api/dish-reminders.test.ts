import { beforeAll, describe, expect, test } from 'vitest'
import { berlinDay } from '../../app/strings/intl'
import { addDays } from '../../app/board/week-days'
import { ALLOWLISTED, anonymous, signIn, type Caller } from './client'
import { postDish } from './boards'
import { watchEvents } from './event-log'
import { ageReminders, cookedLongAgo } from './time-travel'
import { OPERATOR } from '../support/test-auth-env'

// Dish Reminders (CONTEXT.md, #490): the Board names a Stammgericht or
// Klassiker not cooked for 90 days, at most one a week per Member and Board.
// Which one, and when the next: tests/client/dish-reminder.test.ts. Here: what
// is kept of it, for whom. The users below are used by this file only.

const ACHESON = ALLOWLISTED[259]
const VERDIER = ALLOWLISTED[260]

interface Board { id: string, inviteToken: string, reminderDishId: string | null }

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const getBoard = (caller: Caller, id: string): Promise<Board> => caller.fetch(`/api/boards/${id}`).then(res => res.json())
const named = async (caller: Caller, id: string) => (await getBoard(caller, id)).reminderDishId
const remind = (caller: Caller, dishId: string, body: unknown = {}) => caller.fetch(`/api/dishes/${dishId}/reminder`, json('PUT', body))

let acheson: Caller
let verdier: Caller
beforeAll(async () => {
  acheson = await signIn(ACHESON)
  verdier = await signIn(VERDIER)
})

// A Board of Acheson's with Verdier on it, and Dishes each cooked 5 times,
// last so many days ago.
async function boardWith(name: string, dishes: Record<string, number>) {
  const { id } = await (await acheson.fetch('/api/boards', json('POST', { name, emoji: '🍜' }))).json() as { id: string }
  const { inviteToken } = await getBoard(acheson, id)
  expect((await verdier.fetch(`/api/invites/${inviteToken}/join`, { method: 'POST' })).status).toBe(200)
  const ids: Record<string, string> = {}
  for (const [title, days] of Object.entries(dishes)) {
    const dish = await (await postDish(acheson, id, { title, placeholder: 'bowl' })).json() as { id: string }
    await cookedLongAgo(dish.id, 5, days)
    ids[title] = dish.id
  }
  return { id, ids }
}

describe('which Dish the Board names', () => {
  test('the one not cooked for the longest, to each Member, until it is closed: then none for a week', async () => {
    const { id, ids } = await boardWith('Erinnern', { Linsensuppe: 120, Dal: 200, Ramen: 20 })
    expect(await named(acheson, id)).toBe(ids.Dal)
    // Shown, it stays for the day.
    expect((await remind(acheson, ids.Dal!)).status).toBe(204)
    expect(await named(acheson, id)).toBe(ids.Dal)

    expect((await remind(acheson, ids.Dal!, { closed: true })).status).toBe(204)
    expect(await named(acheson, id)).toBeNull()
    // On another of their devices as well; the other Member's stays.
    expect(await named(await signIn(ACHESON), id)).toBeNull()
    expect(await named(verdier, id)).toBe(ids.Dal)

    await ageReminders(ACHESON, 6)
    expect(await named(acheson, id)).toBeNull()
    await ageReminders(ACHESON, 1)
    expect(await named(acheson, id)).toBe(ids.Linsensuppe)
  })

  test('shown and not closed, it is gone the day after, and the next comes a week later', async () => {
    const { id, ids } = await boardWith('Vergangen', { Linsensuppe: 120, Dal: 200 })
    expect((await remind(verdier, ids.Dal!)).status).toBe(204)
    await ageReminders(VERDIER, 1)
    expect(await named(verdier, id)).toBeNull()
    await ageReminders(VERDIER, 6)
    expect(await named(verdier, id)).toBe(ids.Linsensuppe)
  })

  test('each Board has its own week', async () => {
    const one = await boardWith('Eins', { Dal: 200 })
    const two = await boardWith('Zwei', { Ramen: 200 })
    await remind(acheson, one.ids.Dal!, { closed: true })
    expect(await named(acheson, one.id)).toBeNull()
    expect(await named(acheson, two.id)).toBe(two.ids.Ramen)
  })

  test('an Archived Dish is not named, nor one that is planned', async () => {
    const { id, ids } = await boardWith('Weg', { Linsensuppe: 120, Dal: 200 })
    expect((await acheson.fetch(`/api/dishes/${ids.Dal}`, { method: 'DELETE' })).ok).toBe(true)
    expect(await named(acheson, id)).toBe(ids.Linsensuppe)
    const day = addDays(berlinDay(new Date()), 3)
    expect((await acheson.fetch(`/api/boards/${id}/planned-dishes`, json('POST', { id: crypto.randomUUID(), dishId: ids.Linsensuppe, day }))).status).toBe(201)
    expect(await named(acheson, id)).toBeNull()
  })
})

describe('what is kept', () => {
  test('shown once a day and closed once, each an event about the Dish', async () => {
    const { id, ids } = await boardWith('Ereignisse', { Dal: 200 })
    const events = await watchEvents()
    await remind(verdier, ids.Dal!)
    await remind(verdier, ids.Dal!)
    await remind(verdier, ids.Dal!, { closed: true })
    await remind(verdier, ids.Dal!, { closed: true })
    // Shown again on a device that hadn't heard of it: it stays closed.
    await remind(verdier, ids.Dal!)
    expect(await named(verdier, id)).toBeNull()

    expect(await events.recorded()).toEqual(['dish_reminder_shown', 'dish_reminder_closed'].map(kind => expect.objectContaining({ kind, boardId: id, dishId: ids.Dal, details: null })))
  })

  test('nothing for anyone but a Member, and only what the app sends', async () => {
    const { id, ids } = await boardWith('Fremd', { Dal: 200 })
    expect((await remind(anonymous(), ids.Dal!)).status).toBe(401)
    expect((await remind(acheson, ids.Dal!, { closed: 'maybe' })).status).toBe(400)
    expect((await remind(acheson, crypto.randomUUID())).status).toBe(404)
    // The Operator visiting (ADR 0009) gets none, and nothing is kept for them.
    const operator = await signIn(OPERATOR)
    expect(await named(operator, id)).toBeNull()
    expect((await remind(operator, ids.Dal!)).status).toBe(404)
    // Verdier leaves: the Board is no longer theirs.
    const me = await (await verdier.fetch('/api/me')).json() as { id: string }
    expect((await verdier.fetch(`/api/boards/${id}/members/${me.id}`, { method: 'DELETE' })).ok).toBe(true)
    expect((await remind(verdier, ids.Dal!)).status).toBe(404)
  })
})

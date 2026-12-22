import { expect, test } from 'vitest'
import { stringsFor } from '../../app/strings'
import { dueReminder, isLongUncooked, type RemindableBoard, type ToldReminder } from '../../app/board/dish-reminder'

// Which Dish the Board brings back to mind for a Member (CONTEXT.md: Dish
// Reminder, #490), if any: a Stammgericht or Klassiker nobody cooked for 90
// days, one a week, by the calendar in German time.

// 10 January 2027, 12:00 in Berlin: 90 days after 12 October 2026, across
// the year's edge and the end of summer time.
const NOW = new Date('2027-01-10T11:00:00Z')

// A Dish last cooked at `last` and `more` times long before.
const dish = (id: string, last: string, more = 4) => ({
  id,
  cookings: [last, ...Array.from({ length: more }, (_, i) => `2025-0${1 + i % 9}-10T18:00:00Z`)].map(cookedAt => ({ cookedAt })),
})
const board = (dishes: ReturnType<typeof dish>[], plannedDishes: RemindableBoard['plannedDishes'] = []): RemindableBoard => ({ columns: [{ dishes: [] }, { dishes }], plannedDishes })
const told = (dishId: string, shownOn: string, closed = false): ToldReminder => ({ dishId, shownOn, closed })

test('a Dish counts as long uncooked from the 90th day on, by the day in German time', () => {
  // 23:30 on the 12th in Berlin, and 00:30 on the 13th.
  expect(dueReminder(board([dish('a', '2026-10-12T21:30:00Z')]), [], NOW)).toBe('a')
  expect(dueReminder(board([dish('a', '2026-10-12T22:30:00Z')]), [], NOW)).toBeNull()
})

test('only a Stammgericht or a Klassiker is named: 5 Cookings or more', () => {
  expect(dueReminder(board([dish('a', '2026-06-01T18:00:00Z', 3)]), [], NOW)).toBeNull()
  expect(dueReminder(board([dish('a', '2026-06-01T18:00:00Z', 4)]), [], NOW)).toBe('a')
  expect(dueReminder(board([dish('a', '2026-06-01T18:00:00Z', 11)]), [], NOW)).toBe('a')
})

test('nothing to name on a Board without Dishes or without Cookings', () => {
  expect(dueReminder(board([]), [], NOW)).toBeNull()
  expect(dueReminder(board([{ id: 'a', cookings: [] }]), [], NOW)).toBeNull()
})

test('of several, the one not cooked for the longest', () => {
  const dishes = [dish('a', '2026-08-01T18:00:00Z'), dish('b', '2026-05-01T18:00:00Z'), dish('c', '2026-07-01T18:00:00Z')]
  expect(dueReminder(board(dishes), [], NOW)).toBe('b')
})

test('a Dish planned for today or later is not named; one planned for a day gone by is', () => {
  const long = dish('a', '2026-05-01T18:00:00Z')
  expect(dueReminder(board([long], [{ dishId: 'a', day: '2027-01-10' }]), [], NOW)).toBeNull()
  expect(dueReminder(board([long], [{ dishId: 'a', day: '2027-02-01' }]), [], NOW)).toBeNull()
  expect(dueReminder(board([long], [{ dishId: 'a', day: '2027-01-09' }]), [], NOW)).toBe('a')
})

test('named today it stays for the day, until it is closed, planned or cooked', () => {
  const dishes = [dish('a', '2026-05-01T18:00:00Z'), dish('b', '2026-06-01T18:00:00Z')]
  expect(dueReminder(board(dishes), [told('b', '2027-01-10')], NOW)).toBe('b')
  expect(dueReminder(board(dishes), [told('b', '2027-01-10', true)], NOW)).toBeNull()
  expect(dueReminder(board(dishes, [{ dishId: 'b', day: '2027-01-12' }]), [told('b', '2027-01-10')], NOW)).toBeNull()
  expect(dueReminder(board([dishes[0]!, dish('b', '2027-01-10T10:00:00Z')]), [told('b', '2027-01-10')], NOW)).toBeNull()
})

test('one a week: the next on the seventh day after, whether closed or not', () => {
  const dishes = [dish('a', '2026-05-01T18:00:00Z'), dish('b', '2026-06-01T18:00:00Z')]
  expect(dueReminder(board(dishes), [told('a', '2027-01-09')], NOW)).toBeNull()
  expect(dueReminder(board(dishes), [told('a', '2027-01-04', true)], NOW)).toBeNull()
  expect(dueReminder(board(dishes), [told('a', '2027-01-03', true)], NOW)).toBe('b')
})

test('a Dish named once is not named again for 90 days', () => {
  const only = board([dish('a', '2026-05-01T18:00:00Z')])
  expect(dueReminder(only, [told('a', '2026-10-13', true)], NOW)).toBeNull()
  expect(dueReminder(only, [told('a', '2026-10-12', true)], NOW)).toBe('a')
})

test('what was named and has left the Board still counts for the week', () => {
  expect(dueReminder(board([dish('a', '2026-05-01T18:00:00Z')]), [told('gone', '2027-01-08')], NOW)).toBeNull()
})

test('the app asks the same of the Dish it was given, as the Board changes under it', () => {
  const long = board([dish('a', '2026-05-01T18:00:00Z')])
  expect(isLongUncooked(long, 'a', NOW)).toBe(true)
  expect(isLongUncooked(long, 'gone', NOW)).toBe(false)
  expect(isLongUncooked(board([dish('a', '2027-01-09T18:00:00Z')]), 'a', NOW)).toBe(false)
  expect(isLongUncooked({ ...long, plannedDishes: [{ dishId: 'a', day: '2027-01-11' }] }, 'a', NOW)).toBe(false)
})

test('it says the month it was cooked last, with the year only when it is another', () => {
  const said = (language: 'de' | 'en' | 'it', at: string) => stringsFor(language).reminder.lastCooked(new Date(at), NOW)
  expect(said('de', '2026-08-20T18:00:00Z')).toBe('Zuletzt im August 2026')
  expect(said('en', '2026-08-20T18:00:00Z')).toBe('Last cooked in August 2026')
  expect(said('it', '2026-08-20T18:00:00Z')).toBe('L’ultima volta: agosto 2026')
  expect(stringsFor('de').reminder.lastCooked(new Date('2026-08-20T18:00:00Z'), new Date('2026-12-31T22:30:00Z'))).toBe('Zuletzt im August')
  // 00:30 on New Year's Day in Berlin.
  expect(stringsFor('de').reminder.lastCooked(new Date('2026-08-20T18:00:00Z'), new Date('2026-12-31T23:30:00Z'))).toBe('Zuletzt im August 2026')
})

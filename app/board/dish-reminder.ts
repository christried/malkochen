import { berlinDay } from '../strings/intl'
import { achievementOf } from '../utils/achievement'
import { addDays } from './week-days'

// The Dish Reminder (CONTEXT.md, #490): which Stammgericht or Klassiker the
// Board brings back to mind for a Member, if any. Days are calendar days in
// German time. The server says which (server/utils/dish-reminders.ts); the
// app asks isLongUncooked again as the Board changes under the card.

// Not cooked for this long; and how long a Dish named once isn't named again.
export const LONG_UNCOOKED_DAYS = 90
// How long after one the next may show, per Member and Board.
export const REMINDER_EVERY_DAYS = 7

// What the rule looks at of a Board (BoardView has it).
export interface RemindableBoard {
  // Each Dish's Cookings, newest first.
  columns: { dishes: { id: string, cookings: { cookedAt: Date | string }[] }[] }[]
  plannedDishes: { dishId: string, day: string }[]
}

// A reminder a Member got on the Board: the day it showed first, and whether
// they closed it.
export interface ToldReminder {
  dishId: string
  shownOn: string
  closed: boolean
}

// The day the Dish was cooked last, if that is what makes it worth
// remembering: a Stammgericht or more, not cooked for 90 days and not
// planned for today or later. Null otherwise.
function longSince(board: RemindableBoard, { id, cookings }: RemindableBoard['columns'][number]['dishes'][number], today: string): string | null {
  const level = achievementOf(cookings.length)?.level
  if (level !== 'regular' && level !== 'classic') return null
  const last = berlinDay(cookings[0]!.cookedAt)
  if (last > addDays(today, -LONG_UNCOOKED_DAYS)) return null
  return board.plannedDishes.some(p => p.dishId === id && p.day >= today) ? null : last
}

export function isLongUncooked(board: RemindableBoard, dishId: string, now: Date): boolean {
  const dish = board.columns.flatMap(c => c.dishes).find(d => d.id === dishId)
  return !!dish && longSince(board, dish, berlinDay(now)) !== null
}

// The Dish to name to a Member now, by its id, after what they were `told`.
// One named today stays until they close it; the next comes a week after,
// longest uncooked first.
export function dueReminder(board: RemindableBoard, told: ToldReminder[], now: Date): string | null {
  const today = berlinDay(now)
  const current = told.find(t => t.shownOn === today)
  if (current) return !current.closed && isLongUncooked(board, current.dishId, now) ? current.dishId : null
  if (told.some(t => t.shownOn > addDays(today, -REMINDER_EVERY_DAYS))) return null
  const named = new Set(told.filter(t => t.shownOn > addDays(today, -LONG_UNCOOKED_DAYS)).map(t => t.dishId))
  return board.columns
    .flatMap(c => c.dishes)
    .flatMap((dish) => {
      const last = named.has(dish.id) ? null : longSince(board, dish, today)
      return last === null ? [] : { id: dish.id, last }
    })
    .toSorted((a, b) => a.last.localeCompare(b.last))[0]?.id ?? null
}

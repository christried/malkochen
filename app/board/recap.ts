import { berlinDay } from '../strings/intl'

// A Board's Recap (CONTEXT.md, #490): a year of its Cookings, read from the
// Board as the app has it, so it needs nothing of its own from the server and
// opens from the device too. A year and a month are those of the Cooking's
// day in German time.

// What it reads of a Board (BoardView has it).
export interface RecapBoard {
  columns: { dishes: RecapDish[] }[]
  members: { id: string }[]
}
interface RecapDish {
  createdAt: Date | string
  // Newest first.
  cookings: { cookedAt: Date | string, recordedBy: { id: string } | null }[]
}

export interface Recap<D, M> {
  // How often anything was cooked, and how many different Dishes.
  cookings: number
  dishes: number
  // The Cookings of each month, January first.
  months: number[]
  // The Dishes cooked more than once that year, most first; of two alike the
  // one cooked last.
  mostCooked: { dish: D, count: number }[]
  // The Dishes never cooked before that year, the latest first, with the
  // month of their first Cooking (0 to 11).
  firstCooked: { dish: D, month: number }[]
  // How many Dishes were added to the Board that year.
  added: number
  // Who cooked, in the Members' own order: nobody who left the Board since,
  // and no Deleted Account.
  cooks: M[]
}

const yearOf = (at: Date | string) => Number(berlinDay(at).slice(0, 4))
const monthOf = (at: Date | string) => Number(berlinDay(at).slice(5, 7)) - 1

// The years there is a Recap of, the latest first: those with a Cooking.
export function recapYears(board: RecapBoard): number[] {
  const years = board.columns.flatMap(c => c.dishes).flatMap(d => d.cookings).map(c => yearOf(c.cookedAt))
  return [...new Set(years)].toSorted((a, b) => b - a)
}

export function recapOf<B extends RecapBoard>(board: B, year: number): Recap<B['columns'][number]['dishes'][number], B['members'][number]> {
  type D = B['columns'][number]['dishes'][number]
  const all = board.columns.flatMap(c => c.dishes) as D[]
  const cooked = all
    .map(dish => ({ dish, cookings: dish.cookings.filter(c => yearOf(c.cookedAt) === year) }))
    .filter(({ cookings }) => cookings.length > 0)
  const cookings = cooked.flatMap(c => c.cookings)
  const months = Array.from({ length: 12 }, () => 0)
  for (const { cookedAt } of cookings) months[monthOf(cookedAt)]!++
  const cookIds = new Set(cookings.map(c => c.recordedBy?.id))
  const latestFirst = (a: Date | string, b: Date | string) => new Date(b).getTime() - new Date(a).getTime()
  return {
    cookings: cookings.length,
    dishes: cooked.length,
    months,
    mostCooked: cooked
      .filter(c => c.cookings.length > 1)
      .toSorted((a, b) => b.cookings.length - a.cookings.length || latestFirst(a.cookings[0]!.cookedAt, b.cookings[0]!.cookedAt))
      .map(c => ({ dish: c.dish, count: c.cookings.length })),
    firstCooked: cooked
      .map(({ dish }) => ({ dish, at: dish.cookings.at(-1)!.cookedAt }))
      .filter(({ at }) => yearOf(at) === year)
      .toSorted((a, b) => latestFirst(a.at, b.at))
      .map(({ dish, at }) => ({ dish, month: monthOf(at) })),
    added: all.filter(d => yearOf(d.createdAt) === year).length,
    cooks: board.members.filter(m => cookIds.has(m.id)),
  }
}

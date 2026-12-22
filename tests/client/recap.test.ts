import { describe, expect, test } from 'vitest'
import { stringsFor } from '../../app/strings'
import { recapOf, recapYears, type RecapBoard } from '../../app/board/recap'

// A Board's Recap (CONTEXT.md, #490): a year of its Cookings, read from the
// Board as the app has it. Years and months in German time.

const MIA = { id: 'mia', name: 'Mia', image: null }
const BEN = { id: 'ben', name: 'Ben', image: null }
const LEA = { id: 'lea', name: 'Lea', image: null }
// Not on the Board any more.
const TOM = { id: 'tom', name: 'Tom', image: null }

type Cooked = [at: string, by?: typeof MIA | null]
// Its Cookings newest first, as the Board has them.
const dish = (title: string, createdAt: string, cooked: Cooked[] = []) => ({
  id: title,
  title,
  createdAt,
  cookings: cooked.map(([cookedAt, recordedBy = null]) => ({ cookedAt, recordedBy })).toSorted((a, b) => b.cookedAt.localeCompare(a.cookedAt)),
})
const board = (...dishes: ReturnType<typeof dish>[]) => ({ columns: [{ dishes: [] }, { dishes }], members: [MIA, BEN, LEA] }) satisfies RecapBoard

describe('the years there is a Recap of', () => {
  test('those with a Cooking, the latest first, however many lie between', () => {
    expect(recapYears(board(
      dish('Dal', '2023-05-01T10:00:00Z', [['2024-03-01T18:00:00Z'], ['2026-03-01T18:00:00Z']]),
      dish('Ramen', '2025-05-01T10:00:00Z'),
    ))).toEqual([2026, 2024])
  })

  test('none on a Board nobody cooked anything on, with or without Dishes', () => {
    expect(recapYears(board())).toEqual([])
    expect(recapYears(board(dish('Dal', '2026-05-01T10:00:00Z')))).toEqual([])
  })

  test('a Cooking after midnight on New Year\'s Eve is the new year\'s, in German time', () => {
    expect(recapYears(board(dish('Raclette', '2026-12-31T10:00:00Z', [['2026-12-31T22:59:00Z']])))).toEqual([2026])
    expect(recapYears(board(dish('Raclette', '2026-12-31T10:00:00Z', [['2026-12-31T23:01:00Z']])))).toEqual([2027])
  })
})

describe('the Recap of a year', () => {
  test('counts its Cookings, each month\'s and the Dishes cooked, and nothing of another year', () => {
    const recap = recapOf(board(
      dish('Dal', '2025-05-01T10:00:00Z', [['2025-12-31T18:00:00Z'], ['2026-01-02T18:00:00Z'], ['2026-03-05T18:00:00Z']]),
      // 00:30 on 1 April and on 1 November in Berlin, summer time and winter time.
      dish('Ramen', '2025-05-01T10:00:00Z', [['2026-03-31T22:30:00Z'], ['2026-10-31T23:30:00Z']]),
      dish('Wok', '2026-05-01T10:00:00Z'),
    ), 2026)
    expect(recap.cookings).toBe(4)
    expect(recap.dishes).toBe(2)
    expect(recap.months).toEqual([1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0])
  })

  test('the most cooked Dishes, by that year\'s Cookings alone; the one cooked last first of two alike; none cooked only once', () => {
    const recap = recapOf(board(
      dish('Dal', '2024-05-01T10:00:00Z', [['2025-01-01T18:00:00Z'], ['2025-02-01T18:00:00Z'], ['2025-03-01T18:00:00Z'], ['2026-01-01T18:00:00Z']]),
      dish('Ramen', '2025-05-01T10:00:00Z', [['2026-01-02T18:00:00Z'], ['2026-02-01T18:00:00Z']]),
      dish('Wok', '2025-05-01T10:00:00Z', [['2026-01-02T18:00:00Z'], ['2026-06-01T18:00:00Z']]),
      dish('Curry', '2025-05-01T10:00:00Z', [['2026-01-02T18:00:00Z'], ['2026-02-02T18:00:00Z'], ['2026-03-02T18:00:00Z']]),
    ), 2026)
    expect(recap.mostCooked.map(m => [m.dish.title, m.count])).toEqual([['Curry', 3], ['Wok', 2], ['Ramen', 2]])
  })

  test('the Dishes cooked for the first time, the latest first, and how many were added', () => {
    const recap = recapOf(board(
      dish('Dal', '2024-05-01T10:00:00Z', [['2025-01-01T18:00:00Z'], ['2026-01-01T18:00:00Z']]),
      dish('Ramen', '2025-05-01T10:00:00Z', [['2026-01-02T18:00:00Z'], ['2026-08-01T18:00:00Z']]),
      dish('Wok', '2026-05-01T10:00:00Z', [['2026-06-01T18:00:00Z']]),
      dish('Curry', '2026-05-02T10:00:00Z'),
    ), 2026)
    expect(recap.firstCooked.map(f => [f.dish.title, f.month])).toEqual([['Wok', 5], ['Ramen', 0]])
    expect(recap.added).toBe(2)
  })

  test('names who cooked among the Board\'s Members, in their order; nobody who left, no Deleted Account, nobody without a Cooking', () => {
    const recap = recapOf(board(
      dish('Dal', '2024-05-01T10:00:00Z', [['2026-01-01T18:00:00Z', LEA], ['2026-01-02T18:00:00Z', LEA], ['2026-01-03T18:00:00Z', TOM], ['2026-01-04T18:00:00Z', null], ['2025-01-01T18:00:00Z', BEN]]),
      dish('Ramen', '2025-05-01T10:00:00Z', [['2026-01-02T18:00:00Z', MIA]]),
    ), 2026)
    expect(recap.cooks.map(m => m.name)).toEqual(['Mia', 'Lea'])
    // Their Cookings still count.
    expect(recap.cookings).toBe(5)
  })
})

test('the months are named by their place in the year, in each language', () => {
  const said = (language: 'de' | 'en' | 'it', month: number) => {
    const { recap } = stringsFor(language)
    return [recap.monthName(month), recap.monthShort(month), recap.monthLetter(month), recap.inMonth(month, 3)]
  }
  expect(said('de', 0)).toEqual(['Januar', 'Jan', 'J', 'Januar: 3× gekocht'])
  expect(said('de', 11)).toEqual(['Dezember', 'Dez', 'D', 'Dezember: 3× gekocht'])
  expect(said('en', 11)).toEqual(['December', 'Dec', 'D', 'December: cooked 3×'])
  expect(said('it', 0)).toEqual(['Gennaio', 'Gen', 'G', 'Gennaio: cucinato 3×'])
})

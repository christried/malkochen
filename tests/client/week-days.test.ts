import { expect, test } from 'vitest'
import { addDays, addWeeks, isCurrentWeek, isPastDay, weekDays, weekStart } from '../../app/board/week-days'

// The days of a Week Plan (CONTEXT.md: Week Plan): Monday to Sunday in every
// language, by calendar date in German time.

test('a week runs Monday to Sunday, whichever of its days is asked for', () => {
  const week = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']
  expect(weekDays('2026-11-16')).toEqual(week)
  expect(weekDays('2026-11-19')).toEqual(week)
  expect(weekDays('2026-11-22')).toEqual(week)
  expect(weekStart('2026-11-22')).toBe('2026-11-16')
})

test('a week across a month and a year', () => {
  expect(weekDays('2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
})

test('days and weeks are added across the clocks changing', () => {
  expect(addDays('2026-10-25', 1)).toBe('2026-10-26')
  expect(addDays('2026-03-29', -1)).toBe('2026-03-28')
  expect(addWeeks('2026-10-19', 1)).toBe('2026-10-26')
  expect(addWeeks('2026-11-16', -3)).toBe('2026-10-26')
})

test('a day is past before today, and today is not', () => {
  expect(isPastDay('2026-11-18', '2026-11-19')).toBe(true)
  expect(isPastDay('2026-11-19', '2026-11-19')).toBe(false)
  expect(isPastDay('2026-11-20', '2026-11-19')).toBe(false)
})

test('the current week is the one holding today', () => {
  expect(isCurrentWeek('2026-11-16', '2026-11-22')).toBe(true)
  expect(isCurrentWeek('2026-11-16', '2026-11-23')).toBe(false)
  expect(isCurrentWeek('2026-11-23', '2026-11-23')).toBe(true)
})

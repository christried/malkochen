import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { FEEDBACK_KINDS, feedbackBody, feedbackPageOf, isReplyAddress } from '../../shared/feedback'

// The rules of Feedback (CONTEXT.md, #547), which the form and the server
// share. They follow christried-feedback's contract (its docs/integrating.md,
// POST /v1/feedback), so whatever they let through the service takes. Made-up
// text only.

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

describe('the body for the service', () => {
  test('a Message goes with its Reply Address, trimmed, the page and the Version; its text as written', () => {
    expect(feedbackBody({ kind: 'message', text: '  Danke für den Wochenplan!\n', replyAddress: ' koch@example.com ', page: '/b/:board' }, '1.4.0')).toEqual({
      body: { kind: 'message', text: '  Danke für den Wochenplan!\n', replyAddress: 'koch@example.com', page: '/b/:board', appVersion: '1.4.0' },
    })
  })

  test.each(['bug-report', 'idea'])('a Reply Address never goes with a %s', (kind) => {
    expect(feedbackBody({ kind, text: 'Mehr Suppe', replyAddress: 'koch@example.com' })).toEqual({ body: { kind, text: 'Mehr Suppe' } })
  })

  test('what is absent, empty or wrong in the optional fields is left out, never sent empty', () => {
    expect(feedbackBody({ kind: 'message', text: 'Hallo', replyAddress: '  ', page: '/b/kochclub?x=1', website: '', extra: 1 } as object, 'x'.repeat(51))).toEqual({ body: { kind: 'message', text: 'Hallo' } })
  })

  test('the kinds are the service\'s three', () => {
    expect(FEEDBACK_KINDS).toEqual(['message', 'bug-report', 'idea'])
    for (const kind of ['question', '', undefined, 3]) expect(feedbackBody({ kind, text: 'Hallo' })).toEqual({ refused: { field: 'kind', problem: 'kind' } })
    expect(feedbackBody(null)).toEqual({ refused: { field: 'kind', problem: 'kind' } })
  })

  test.each([undefined, '', ' \n ', 7])('without words (%j) it is refused at the text', (text) => {
    expect(feedbackBody({ kind: 'idea', text })).toEqual({ refused: { field: 'text', problem: 'empty' } })
  })

  test('5000 characters are the most, an emoji or a letter with its accent counting once', () => {
    expect(feedbackBody({ kind: 'idea', text: ` ${'a'.repeat(5000)} ` })).toHaveProperty('body')
    expect(feedbackBody({ kind: 'idea', text: 'a'.repeat(5001) })).toEqual({ refused: { field: 'text', problem: 'tooLong' } })
    expect(feedbackBody({ kind: 'idea', text: 'e\u0301'.repeat(5000) })).toHaveProperty('body')
  })

  test('the body is at most 16384 bytes, counted with the longest Version the server may add', () => {
    // An emoji is 4 bytes, so far fewer than 5000 of them fit.
    const longest = { kind: 'idea', text: '', page: '/', appVersion: 'x'.repeat(50) }
    const room = 16384 - bytes(longest)
    const fits = '🍕'.repeat(Math.floor(room / 4)) + 'a'.repeat(room % 4)
    expect(feedbackBody({ kind: 'idea', text: fits, page: '/' })).toHaveProperty('body')
    expect(feedbackBody({ kind: 'idea', text: `${fits}a`, page: '/' })).toEqual({ refused: { field: 'text', problem: 'tooLong' } })
    expect(feedbackBody({ kind: 'idea', text: ' '.repeat(1_000_000) + 'a' })).toEqual({ refused: { field: 'text', problem: 'tooLong' } })
  })

  test('a Reply Address that is none is refused at its field', () => {
    expect(feedbackBody({ kind: 'message', text: 'Hallo', replyAddress: 'koch@example' })).toEqual({ refused: { field: 'replyAddress', problem: 'address' } })
  })
})

test('a Reply Address is what the service takes for one (zod\'s email)', () => {
  const addresses = ['koch@example.com', 'k.o_c+h\'s@mail.example.co', 'koch@example', 'koch', '@example.com', '.koch@example.com', 'ko..ch@example.com', 'koch.@example.com', 'köchin@example.com', 'ko ch@example.com', 'koch@-example.com', 'koch@example.c', 'koch@example.com\n']
  for (const address of addresses) expect(isReplyAddress(address), JSON.stringify(address)).toBe(z.email().safeParse(address).success)
  expect(isReplyAddress('koch@example.com')).toBe(true)
  expect(isReplyAddress('koch@example')).toBe(false)
})

describe('the page', () => {
  const at = (...paths: string[]) => feedbackPageOf({ matched: paths.map(path => ({ path })) })

  test('is the route\'s pattern, never the Address of a Board, a Dish or a Dish Link', () => {
    expect(at('/b/:board()', '/b/:board()/:dish()')).toBe('/b/:board/:dish')
    expect(at('/d/:link()')).toBe('/d/:link')
    expect(at('/login')).toBe('/login')
    expect(at('/')).toBe('/')
  })

  test('is left out where no page of the app matched', () => {
    expect(at()).toBeUndefined()
    expect(at('/:all(.*)*')).toBeUndefined()
  })
})

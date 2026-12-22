import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { ALLOWLISTED } from '../support/test-auth-env'

// The files of a suite share one database, so a test user belongs to one file
// of it: what another file leaves with them (a Board, a switch turned on, an
// account deleted) breaks tests far away. A new test file takes addresses
// nobody uses, at the end of ALLOWLISTED if there are none left.

// The users several files share on purpose, or have shared harmlessly so far.
// Not a list to add to. (koch@ in feedback.test.ts is only a Reply Address.)
const SHARED: Record<'api' | 'e2e', readonly string[]> = {
  api: ['ada@example.com', 'grace@example.com', 'linus@example.com', 'rachel@example.com', 'mae@example.com', 'quimby@example.com', 'koch@example.com', 'boole@example.com', 'turing@example.com'],
  e2e: ['ada@example.com', 'linus@example.com', 'church@example.com'],
}

// The test users a file names, by their place in ALLOWLISTED or by address.
function usersIn(source: string): Set<string> {
  const byIndex = [...source.matchAll(/ALLOWLISTED\[(\d+)\]/g)].map(match => ALLOWLISTED[Number(match[1])]!)
  const byAddress = [...source.matchAll(/['"`]([\w.+-]+@example\.com)['"`]/g)].map(match => match[1]!)
  const known: readonly string[] = ALLOWLISTED
  return new Set([...byIndex, ...byAddress.filter(address => known.includes(address))])
}

test.each(['api', 'e2e'] as const)('no two files of tests/%s use the same test user', (suite) => {
  const directory = join(import.meta.dirname, '..', suite)
  const filesOf = new Map<string, string[]>()
  for (const file of readdirSync(directory).filter(name => /\.(?:test|spec)\.ts$/.test(name))) {
    for (const user of usersIn(readFileSync(join(directory, file), 'utf8'))) filesOf.set(user, [...filesOf.get(user) ?? [], file])
  }
  expect(filesOf.size).toBeGreaterThan(0)
  const collisions = [...filesOf].filter(([user, files]) => files.length > 1 && !SHARED[suite].includes(user))
  expect(Object.fromEntries(collisions)).toEqual({})
})

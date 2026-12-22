import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Page } from '@playwright/test'
import pg from 'pg'
import type { Placeholder } from '../../shared/placeholders'
import { png } from './source-lookup-stub'

// The Board the signed-in user lands on: the one used last. Often the first
// request since the sign-in: the server closes a connection idle for 5 seconds,
// and one it closes just as this is sent answers ECONNRESET, so it is sent once
// more then.
export async function landingBoardId(page: Page): Promise<string> {
  const { boardId } = await (await page.request.get('/api/boards/landing', { maxRetries: 1 })).json() as { boardId: string }
  return boardId
}

// Puts a Dish straight into the test database: for states the UI can't reach
// in a test, like a successfully stored image (the server can't download from
// the fixture hosts). tests/e2e/run.ts points DATABASE_URL at the throwaway
// database the dev server uses. `addedBy` is the email of whoever added it,
// signed in before; without it, nobody did.
export async function seedDish(page: Page, dish: { title: string, imageUrl?: string, sourceLink: string, sourceKind: string, column?: number, placeholder?: Placeholder, addedBy?: string, creator?: string, caption?: string, playableVideo?: boolean }) {
  const boardId = await landingBoardId(page)
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json() as { columns: { id: string }[] }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rows: [seeded] } = await client.query<{ added_by: string | null }>(
      `insert into dish (board_id, column_id, position, title, placeholder, image_url, source_link, source_kind, added_by, creator, caption, playable_video)
       values ($1, $2, (select coalesce(min(position), 0) - 1 from dish where column_id = $2), $3, $4, $5, $6, $7, (select id from "user" where email = $8), $9, $10, $11)
       returning added_by`,
      [boardId, board.columns[dish.column ?? 0]!.id, dish.title, dish.placeholder ?? 'bowl', dish.imageUrl ?? null, dish.sourceLink, dish.sourceKind, dish.addedBy ?? null, dish.creator ?? null, dish.caption ?? null, dish.playableVideo ?? null],
    )
    if (dish.addedBy && !seeded?.added_by) throw new Error(`seedDish: ${dish.addedBy} hasn't signed in yet`)
  }
  finally {
    await client.end()
  }
}

// Gives the Dish titled `title` on the signed-in user's landing Board `count`
// Cookings, one a day back from yesterday: a Cooking History the UI would
// take many taps to build.
export async function seedCookings(page: Page, title: string, count: number) {
  const boardId = await landingBoardId(page)
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query(
      `insert into cooking (dish_id, cooked_at)
       select d.id, now() - make_interval(days => n)
       from dish d, generate_series(1, $3::int) n
       where d.board_id = $1 and d.title = $2`,
      [boardId, title, count],
    )
  }
  finally {
    await client.end()
  }
}

// Gives a Board the kind of Invite Link token Boards had before readable
// Invite Links (#128): 32 hex characters, its link /invite/<token>.
export async function seedOldInviteToken(boardId: string): Promise<string> {
  const token = randomUUID().replaceAll('-', '')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('update board set invite_token = $2 where id = $1', [boardId, token])
  }
  finally {
    await client.end()
  }
  return token
}

// Forgets who sent Feedback in the last hour: everyone in the browser tests
// sends from one address, which may send only 5 an hour (FEEDBACK_LIMITS).
export async function forgetSentFeedback() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('delete from feedback_send')
  }
  finally {
    await client.end()
  }
}

// Puts the signed-in user's landing Board back as a new Board starts: named
// "Meine Küche" 🍲, with the default Columns and no Dishes. For files whose
// tests each need that start, whatever the test before them left.
export async function resetBoard(page: Page) {
  const boardId = await landingBoardId(page)
  // Renamed as the app does it: its Address goes back with its name.
  const renamed = await page.request.patch(`/api/boards/${boardId}`, { data: { name: 'Meine Küche', emoji: '🍲' } })
  if (!renamed.ok()) throw new Error(`resetBoard: ${renamed.status()} ${await renamed.text()}`)
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    await replaceColumns(client, boardId, [
      { name: 'Ideen', subtitle: 'Worauf hast du Lust?' },
      { name: 'Diese Woche', subtitle: 'Das steht an.' },
      { name: 'Gekocht', subtitle: null },
    ])
    await client.query('commit')
  }
  finally {
    await client.end()
  }
}

// Deletes these users and the Boards only they are Members of, so each one's
// next sign-in is a first one again: a new user with only "Meine Küche" and
// no Profile Picture of their own. For CI's retry, which runs a failed test
// again on the same database: it has to start where the first try did, not
// among the Boards and Dishes that try left. A serial file retries all its
// tests, so it calls this before the first (test.beforeAll); a file of
// tests that each start from nothing, before each (test.beforeEach).
export async function removeUsers(...emails: string[]) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    // Only Boards nobody else is a Member of: another file's Boards stay.
    await client.query(
      `delete from board b
       where exists (select from membership m join "user" u on u.id = m.user_id where m.board_id = b.id and u.email = any($1))
         and not exists (select from membership m join "user" u on u.id = m.user_id where m.board_id = b.id and u.email <> all($1))`,
      [emails],
    )
    // Their Archived Boards too, the same way.
    await client.query(
      `delete from board b
       where exists (select from archived_membership m join "user" u on u.id = m.user_id where m.board_id = b.id and u.email = any($1))
         and not exists (select from archived_membership m join "user" u on u.id = m.user_id where m.board_id = b.id and u.email <> all($1))`,
      [emails],
    )
    await client.query('delete from "user" where email = any($1)', [emails])
    await client.query('commit')
  }
  finally {
    await client.end()
  }
}

// Empties a Board and gives it these Columns, in order, the last one the
// Gekocht Column. Inside the caller's transaction.
async function replaceColumns(client: pg.Client, boardId: string, columns: { name: string, subtitle: string | null }[]) {
  await client.query('delete from dish where board_id = $1', [boardId])
  await client.query('delete from board_column where board_id = $1', [boardId])
  for (const [position, { name, subtitle }] of columns.entries()) {
    await client.query(
      'insert into board_column (board_id, name, subtitle, position, is_gekocht) values ($1, $2, $3, $4, $5)',
      [boardId, name, subtitle, position, position === columns.length - 1],
    )
  }
}

// Gives the signed-in user's landing Board these Columns, in order, the last
// one the Gekocht Column, and no Dishes: Boards with more or fewer Columns
// than a new Board's three.
export async function setColumns(page: Page, names: string[]) {
  const boardId = await landingBoardId(page)
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    await client.query('begin')
    await replaceColumns(client, boardId, names.map(name => ({ name, subtitle: null })))
    await client.query('commit')
  }
  finally {
    await client.end()
  }
}

// Stored images are served from disk here (no Blob token), as in local dev.
// A solid PNG of the given size, as the Image Store would have written it;
// removeStoredImages() deletes them again.
const IMAGE_DIR = resolve('.data/images/dishes')
const written: string[] = []

export async function storedImage(width: number, height: number): Promise<string> {
  const name = `${randomUUID()}.png`
  await mkdir(IMAGE_DIR, { recursive: true })
  await writeFile(join(IMAGE_DIR, name), png(width, height))
  written.push(join(IMAGE_DIR, name))
  return `/images/dishes/${name}`
}

export async function removeStoredImages() {
  await Promise.all(written.splice(0).map(path => rm(path, { force: true })))
}

// What a user has seen, for users signed in before. A new account starts
// with the app's Version as the last it opened the Changelog in (`version`
// sets another, null none) and the Tour not seen (`tourSeen` sets its
// version). What isn't given stays.
export async function setSeen(email: string, seen: { version?: string | null, tourSeen?: number }) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const { rowCount } = await client.query(
      'update "user" set version_seen = case when $2::boolean then $3 else version_seen end, tour_seen = coalesce($4::int, tour_seen) where email = $1',
      [email, seen.version !== undefined, seen.version ?? null, seen.tourSeen ?? null],
    )
    if (!rowCount) throw new Error(`setSeen: ${email} hasn't signed in yet`)
  }
  finally {
    await client.end()
  }
}

// When a user signed up, for users signed in before: `createdDaysAgo` moves
// their sign-up back (a new account is too new for a Notification Prompt,
// #407), `digestPromptedDaysAgo` and `pushPromptedDaysAgo` say when a prompt
// was last shown. What isn't given stays.
export async function setPromptTimes(email: string, times: { createdDaysAgo?: number, pushPromptedDaysAgo?: number, digestPromptedDaysAgo?: number }) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  try {
    const ago = (days: number | undefined) => days === undefined ? null : `${days} days`
    const { rowCount } = await client.query(
      `update "user" set
         created_at = coalesce(now() - $2::interval, created_at),
         push_prompted_at = coalesce(now() - $3::interval, push_prompted_at),
         digest_prompted_at = coalesce(now() - $4::interval, digest_prompted_at)
       where email = $1`,
      [email, ago(times.createdDaysAgo), ago(times.pushPromptedDaysAgo), ago(times.digestPromptedDaysAgo)],
    )
    if (!rowCount) throw new Error(`setPromptTimes: ${email} hasn't signed in yet`)
  }
  finally {
    await client.end()
  }
}

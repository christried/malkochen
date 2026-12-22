import type { Page } from '@playwright/test'
import { ALLOWLISTED } from '../support/test-auth-env'
import { signIn } from './auth'
import { column, tab } from './board'
import { expect, newTab, test } from './fixtures'
import { gotoHydrated } from './hydration'
import { removeUsers } from './seed'
import { addDish, newBoard, seedCookingsAt } from './week'

// A Board's Recap (CONTEXT.md, #490) as a Member sees it: the way there from
// the Gekocht Column, a year of Cookings, the years before, and without a
// connection. What it counts: tests/client/recap.test.ts. The users below are
// used by this file only.
const ACHESON = ALLOWLISTED[259]
const VERDIER = ALLOWLISTED[260]

test.use({ viewport: { width: 360, height: 780 } })
test.beforeEach(async ({ page }) => {
  await removeUsers(ACHESON, VERDIER)
  await signIn(page, ACHESON)
})

// Acheson's Board with Cookings in 2024 and 2025; its slug is its name's.
async function cookedBoard(page: Page, name: string): Promise<string> {
  const boardId = await newBoard(page, name)
  for (const title of ['Linsensuppe', 'Ramen', 'Dal']) await addDish(page, boardId, title)
  await seedCookingsAt(boardId, 'Linsensuppe', ['2024-11-05T18:00:00Z', '2025-03-01T18:00:00Z', '2025-03-20T18:00:00Z', '2025-10-02T18:00:00Z'], ACHESON)
  await seedCookingsAt(boardId, 'Ramen', ['2025-03-07T18:00:00Z'])
  return boardId
}
const heading = (page: Page) => page.getByRole('heading', { name: 'Rückblick', level: 1 })
const list = (page: Page, name: string) => page.getByRole('region', { name }).getByRole('listitem')

test('from the Gekocht Column to the year: how often, by month, what most and what first, and who', async ({ page }) => {
  const boardId = await cookedBoard(page, 'Rückblick Eins')
  await gotoHydrated(page, `/b/${boardId}`)
  await tab(page, 'Gekocht').click()
  await column(page, 'Gekocht').getByRole('link', { name: 'Rückblick' }).click()

  await expect(heading(page)).toBeVisible()
  await expect(page).toHaveURL(/\/b\/rueckblick-eins\/recap$/)
  await expect(page.getByRole('heading', { name: '2025', level: 2 })).toBeVisible()
  await expect(page.getByText('4× gekocht', { exact: true })).toBeVisible()
  await expect(page.getByText('2 verschiedene Gerichte')).toBeVisible()
  // Only the months with a Cooking are said.
  await expect(page.getByRole('list', { name: 'Monat für Monat' }).getByRole('listitem')).toHaveText([/^März: 3× gekocht/, /^Oktober: 1× gekocht/])
  await expect(list(page, 'Am häufigsten gekocht')).toHaveText([/Linsensuppe\s*3×/])
  await expect(list(page, 'Zum ersten Mal gekocht')).toHaveText([/Ramen\s*März/])
  await expect(list(page, 'Wer gekocht hat')).toHaveCount(1)
  // Nothing wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

  await page.getByRole('link', { name: 'Zurück zum Board' }).click()
  await expect(page).toHaveURL(/\/b\/rueckblick-eins$/)
})

test('a year before, there again when going back from a Dish', async ({ page }) => {
  const boardId = await cookedBoard(page, 'Rückblick Zwei')
  await gotoHydrated(page, `/b/${boardId}/recap`)
  await expect(page.getByRole('button', { name: 'Späteres Jahr' })).toBeDisabled()
  await page.getByRole('button', { name: 'Früheres Jahr' }).click()

  await expect(page.getByRole('heading', { name: '2024', level: 2 })).toBeVisible()
  await expect(page.getByText('1× gekocht', { exact: true })).toBeVisible()
  await expect(page.getByText('Ein Gericht', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Früheres Jahr' })).toBeDisabled()
  // Cooked once is not cooked most.
  await expect(page.getByRole('region', { name: 'Am häufigsten gekocht' })).toHaveCount(0)

  await page.getByRole('link', { name: /Linsensuppe/ }).click()
  await expect(page.getByRole('dialog', { name: 'Linsensuppe' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '2024', level: 2 })).toBeVisible()
})

test('a Board nobody cooked anything on has no link to it, and an empty one at its address', async ({ page }) => {
  const boardId = await newBoard(page, 'Ganz neu')
  await addDish(page, boardId, 'Linsensuppe')
  await gotoHydrated(page, `/b/${boardId}`)
  await tab(page, 'Gekocht').click()
  await expect(column(page, 'Gekocht')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rückblick' })).toHaveCount(0)

  await gotoHydrated(page, `/b/${boardId}/recap`)
  await expect(page.getByRole('heading', { name: 'Hier entsteht der Rückblick.' })).toBeVisible()
})

test('only the Board\'s Members see it', async ({ page, browser }) => {
  const boardId = await cookedBoard(page, 'Rückblick Drei')
  const verdier = await newTab(browser)
  await signIn(verdier, VERDIER)
  expect((await verdier.goto(`/b/${boardId}/recap`))!.status()).toBe(404)
  await expect(verdier.getByText('Linsensuppe')).toHaveCount(0)
  await verdier.context().close()
})

test('without a connection it opens from the Board the device keeps', async ({ page, context }) => {
  const boardId = await cookedBoard(page, 'Rückblick Vier')
  await gotoHydrated(page, `/b/${boardId}`)
  await tab(page, 'Gekocht').click()
  // Once online, so the page's own files are there.
  const link = column(page, 'Gekocht').getByRole('link', { name: 'Rückblick' })
  await link.click()
  await expect(heading(page)).toBeVisible()
  await page.getByRole('link', { name: 'Zurück zum Board' }).click()
  await tab(page, 'Gekocht').click()

  await context.setOffline(true)
  await link.click()
  await expect(heading(page)).toBeVisible()
  await expect(page.getByText('4× gekocht', { exact: true })).toBeVisible()
  await context.setOffline(false)
})

import type { Page } from '@playwright/test'
import { ALLOWLISTED } from '../support/test-auth-env'
import { TOUR_VERSION } from '../../app/tour/tour'
import { signIn } from './auth'
import { expect, newTab, test } from './fixtures'
import { gotoHydrated, reloadHydrated } from './hydration'
import { fastPolls } from './polls'
import { removeUsers, setPromptTimes, setSeen } from './seed'
import { addDish, newBoard, planOn, seedCookingDaysAgo, today } from './week'

// The Dish Reminder (CONTEXT.md, #490): a calm card above the Columns with
// one Stammgericht or Klassiker nobody cooked for 90 days. Which one and how
// often: tests/client/dish-reminder.test.ts and tests/api/dish-reminders.
// The users below are used by this file only, and start each test new, with
// the Tour seen.
const ARTUSI = ALLOWLISTED[257]
const SLATER = ALLOWLISTED[258]

// More than the Board waits before it shows a prompt or a popup.
const SETTLE_MS = 2500

test.use({ viewport: { width: 360, height: 780 } })
test.beforeEach(() => removeUsers(ARTUSI, SLATER))

// Artusi's Board with Linsensuppe, cooked 5 times, last `daysAgo`; its id.
async function boardWithLinsensuppe(page: Page, name: string, daysAgo = 120): Promise<string> {
  const boardId = await newBoard(page, name)
  await addDish(page, boardId, 'Linsensuppe')
  for (let i = 0; i < 5; i++) await seedCookingDaysAgo(boardId, 'Linsensuppe', daysAgo + i)
  return boardId
}
async function ready(page: Page, email: string) {
  await signIn(page, email)
  await setSeen(email, { tourSeen: TOUR_VERSION })
}

const card = (page: Page) => page.getByRole('region', { name: 'Lange nicht gekocht' })

test('it names the Dish and when it was cooked last, opens it, and stays above the Columns within a 360px screen', async ({ page }) => {
  await ready(page, ARTUSI)
  const boardId = await boardWithLinsensuppe(page, 'Erinnern')
  await gotoHydrated(page, `/b/${boardId}`)

  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText(/Zuletzt im \p{Lu}/u)
  const box = (await card(page).boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(16)
  expect(box.x + box.width).toBeLessThanOrEqual(360 - 16)
  const headline = (await page.getByRole('heading', { name: 'Ideen' }).first().boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(headline.y)

  await card(page).getByRole('link', { name: 'Linsensuppe' }).click()
  await expect(page.getByRole('dialog', { name: 'Linsensuppe' })).toBeVisible()
})

test('"Einplanen" puts it on a day; "Rückgängig" takes it off again and the card is back', async ({ page }) => {
  await ready(page, ARTUSI)
  const boardId = await boardWithLinsensuppe(page, 'Einplanen')
  await gotoHydrated(page, `/b/${boardId}`)

  await card(page).getByRole('button', { name: 'Einplanen' }).click()
  const picker = page.getByRole('dialog', { name: 'An welchem Tag?' })
  await expect(picker).toContainText('Linsensuppe')
  await picker.getByRole('button', { name: /Heute$/ }).click()

  await expect(page.getByText('Für heute eingeplant.')).toBeVisible()
  await expect(card(page)).toBeHidden()
  await page.getByRole('button', { name: 'Rückgängig' }).click()
  await expect(card(page)).toBeVisible()
})

test('closed, it stays away on every device', async ({ page, browser }) => {
  await ready(page, ARTUSI)
  const boardId = await boardWithLinsensuppe(page, 'Ausblenden')
  await gotoHydrated(page, `/b/${boardId}`)

  const kept = page.waitForResponse(res => res.url().endsWith('/reminder') && res.request().postDataJSON().closed === true)
  await card(page).getByRole('button', { name: 'Ausblenden' }).click()
  await expect(card(page)).toBeHidden()
  expect((await kept).status()).toBe(204)

  await reloadHydrated(page)
  await expect(page.getByRole('link', { name: 'Linsensuppe' })).toBeVisible()
  await expect(card(page)).toBeHidden()

  const elsewhere = await newTab(browser)
  await signIn(elsewhere, ARTUSI)
  await gotoHydrated(elsewhere, `/b/${boardId}`)
  await expect(elsewhere.getByRole('link', { name: 'Linsensuppe' })).toBeVisible()
  await expect(card(elsewhere)).toBeHidden()
  await elsewhere.context().close()
})

test('it is about the Columns: gone in the Week Plan and while searching', async ({ page }) => {
  await ready(page, ARTUSI)
  const boardId = await boardWithLinsensuppe(page, 'Ansichten')
  await gotoHydrated(page, `/b/${boardId}`)
  await expect(card(page)).toBeVisible()

  await page.getByRole('radio', { name: 'Woche' }).click()
  await expect(card(page)).toBeHidden()
  await page.getByRole('radio', { name: 'Spalten' }).click()
  await expect(card(page)).toBeVisible()
  await page.getByRole('button', { name: 'Gerichte suchen' }).click()
  await page.getByRole('searchbox').fill('Linsen')
  await expect(page.getByTestId('search-results')).toBeVisible()
  await expect(card(page)).toBeHidden()
})

test('never beside a Notification Prompt: whichever showed first has the visit', async ({ page }) => {
  await page.addInitScript(() => {
    (window as { e2eNotificationPrompt?: boolean }).e2eNotificationPrompt = true
  })
  const prompt = page.getByRole('region', { name: 'Die tägliche E-Mail einschalten?' })
  await ready(page, ARTUSI)
  await setPromptTimes(ARTUSI, { createdDaysAgo: 2 })
  const boardId = await boardWithLinsensuppe(page, 'Hinweise')

  await gotoHydrated(page, `/b/${boardId}`)
  await expect(card(page)).toBeVisible()
  await page.waitForTimeout(SETTLE_MS)
  await expect(prompt).toBeHidden()
  // Closed, the visit stays without one.
  await card(page).getByRole('button', { name: 'Ausblenden' }).click()
  await page.waitForTimeout(SETTLE_MS)
  await expect(prompt).toBeHidden()

  // The next visit is the prompt's, and a Board with a Dish to name keeps quiet.
  await boardWithLinsensuppe(page, 'Danach')
  await gotoHydrated(page, `/b/${boardId}`)
  await expect(prompt).toBeVisible()
  await prompt.getByRole('button', { name: 'Später' }).click()
  await page.getByRole('button', { name: /Hinweise/ }).first().click()
  await page.getByRole('link', { name: 'Danach ·' }).click()
  await expect(page).toHaveURL(/danach/)
  await expect(page.getByRole('link', { name: 'Linsensuppe' })).toBeVisible()
  await expect(card(page)).toBeHidden()
})

// Away for longer than half an hour and back: the next visit, on the same page.
async function nextVisit(page: Page) {
  await page.evaluate(() => {
    const turn = (state: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    turn('hidden')
    const now = Date.now
    Date.now = () => now() + 31 * 60_000
    turn('visible')
  })
}

for (const who of ['the Member', 'someone else'] as const) {
  test(`the card back in the next visit keeps the prompts from that one too, once ${who} plans the Dish`, async ({ page }) => {
    await page.addInitScript(() => {
      (window as { e2eNotificationPrompt?: boolean }).e2eNotificationPrompt = true
    })
    await fastPolls(page)
    await ready(page, ARTUSI)
    await setPromptTimes(ARTUSI, { createdDaysAgo: 2 })
    const boardId = await newBoard(page, 'Wiederkommen')
    const dishId = await addDish(page, boardId, 'Linsensuppe')
    for (let i = 0; i < 5; i++) await seedCookingDaysAgo(boardId, 'Linsensuppe', 120 + i)
    const told = page.waitForResponse(res => res.url().endsWith('/reminder'))
    await gotoHydrated(page, `/b/${boardId}`)
    await told

    await nextVisit(page)
    await expect(card(page)).toBeVisible()
    if (who === 'the Member') {
      await card(page).getByRole('button', { name: 'Einplanen' }).click()
      await page.getByRole('dialog', { name: 'An welchem Tag?' }).getByRole('button', { name: /Heute$/ }).click()
    }
    else {
      await page.waitForTimeout(SETTLE_MS)
      await planOn(page, boardId, dishId, today())
    }
    await expect(card(page)).toBeHidden({ timeout: 10_000 })
    await page.waitForTimeout(SETTLE_MS)
    await expect(page.getByRole('region', { name: 'Die tägliche E-Mail einschalten?' })).toBeHidden()
  })
}

test('a Member who may not plan sees the Dish without "Einplanen"', async ({ page, browser }) => {
  await ready(page, ARTUSI)
  const boardId = await boardWithLinsensuppe(page, 'Rechte')
  const { inviteToken } = await (await page.request.get(`/api/boards/${boardId}`)).json() as { inviteToken: string }
  const slater = await newTab(browser)
  await ready(slater, SLATER)
  expect((await slater.request.post(`/api/invites/${inviteToken}/join`)).status()).toBe(200)
  const { id } = await (await slater.request.get('/api/me')).json() as { id: string }
  expect((await page.request.patch(`/api/boards/${boardId}/members/${id}/permissions`, { data: { moveDishes: false } })).status()).toBe(200)

  await gotoHydrated(slater, `/b/${boardId}`)
  await expect(card(slater)).toBeVisible()
  await expect(card(slater).getByRole('button', { name: 'Einplanen' })).toHaveCount(0)
  await slater.context().close()
})

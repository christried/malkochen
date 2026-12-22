import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { ALLOWLISTED } from '../support/test-auth-env'
import { startFeedbackService, type FeedbackService } from '../support/feedback-service'
import { signIn } from './auth'
import { gotoHydrated } from './hydration'
import { forgetSentFeedback } from './seed'
import { openUserSettings } from './settings-sheet'

// The Feedback form (#547) in a browser: opened from the footer and from Your
// Settings, sent to a stand-in for christried-feedback, and what it says when
// it arrived, didn't, or can't be sent at all. The rules of its fields are
// covered by tests/client/feedback.test.ts, the checks and limits by
// tests/api/feedback.test.ts. The user below is used by this file only.
const RODEN = ALLOWLISTED[236]

let service: FeedbackService

test.beforeAll(async () => {
  service = await startFeedbackService()
})

test.afterAll(() => service.close())

test.beforeEach(async () => {
  service.forget()
  await forgetSentFeedback()
})

const form = (page: Page) => page.getByRole('dialog', { name: 'Feedback', exact: true })

async function openFromLogin(page: Page) {
  await gotoHydrated(page, '/login')
  await page.getByRole('button', { name: 'Feedback' }).click()
  await expect(form(page)).toBeVisible()
  return form(page)
}

test('signed out, a Message with a Reply Address arrives, and Topfbert says thank you', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const sheet = await openFromLogin(page)

  // Sent with nothing in it, the caret goes to the text.
  await sheet.getByRole('button', { name: 'Abschicken' }).click()
  await expect(sheet.getByText('Schreib erst etwas rein.')).toBeVisible()
  await expect(sheet.getByLabel('Deine Nachricht')).toBeFocused()

  await sheet.getByLabel('Deine Nachricht').fill('Der Wochenplan ist super')
  await expect(sheet.getByText('Schreib erst etwas rein.')).toHaveCount(0)
  await sheet.getByLabel('E-Mail-Adresse, wenn du magst').fill('koch@example.com')
  await sheet.getByRole('button', { name: 'Abschicken' }).click()

  await expect(sheet.getByText('Danke dir! Ist angekommen.')).toBeVisible()
  expect(service.requests.map(r => r.body)).toEqual([
    { kind: 'message', text: 'Der Wochenplan ist super', replyAddress: 'koch@example.com', page: '/login', appVersion: expect.any(String) },
  ])

  // The next one starts empty.
  await sheet.getByRole('button', { name: 'Fertig' }).click()
  await expect(sheet).toBeHidden()
  await page.getByRole('button', { name: 'Feedback' }).click()
  await expect(sheet.getByLabel('Deine Nachricht')).toHaveValue('')
})

test('an Idea that doesn’t arrive stays in the form, also closed and opened again, and goes through on the next try', async ({ page }) => {
  const sheet = await openFromLogin(page)
  await sheet.getByText('Idee', { exact: true }).click()
  await expect(sheet.getByRole('radio', { name: 'Idee' })).toBeChecked()
  // Only a Message can have a Reply Address.
  await expect(sheet.getByLabel('E-Mail-Adresse, wenn du magst')).toHaveCount(0)
  await expect(sheet.getByText('Eine Antwort gibt es nur auf eine Nachricht mit E-Mail-Adresse.')).toBeVisible()
  await sheet.getByLabel('Was fehlt dir?').fill('Ein Fach für Reste')

  service.answer(502)
  await sheet.getByRole('button', { name: 'Abschicken' }).click()
  await expect(sheet.getByText('Das ist leider nicht angekommen. Dein Text ist noch da.')).toBeVisible()

  await sheet.getByRole('button', { name: 'Feedback schließen' }).click()
  await expect(sheet).toBeHidden()
  await page.getByRole('button', { name: 'Feedback' }).click()
  await expect(sheet.getByLabel('Was fehlt dir?')).toHaveValue('Ein Fach für Reste')

  service.answer(null)
  await sheet.getByRole('button', { name: 'Abschicken' }).click()
  await expect(sheet.getByText('Danke dir! Ist angekommen.')).toBeVisible()
})

test('a text too long only together with the page it is sent from is refused in the form, before anything is sent', async ({ page }) => {
  const posts: string[] = []
  page.on('request', request => request.method() === 'POST' && request.url().endsWith('/api/feedback') && posts.push(request.url()))
  const sheet = await openFromLogin(page)
  // The service takes 16384 bytes. Without its page this body has exactly
  // that many, the Version counted at its longest; an emoji is 4 bytes.
  const room = 16384 - JSON.stringify({ kind: 'message', text: '', appVersion: 'x'.repeat(50) }).length
  const text = '🍕'.repeat(Math.floor(room / 4)) + 'a'.repeat(room % 4)
  await sheet.getByLabel('Deine Nachricht').fill(text)
  await sheet.getByRole('button', { name: 'Abschicken' }).click()

  await expect(sheet.getByText('Das ist zu lang. Höchstens 5.000 Zeichen, mit vielen Emojis weniger.')).toBeVisible()
  await expect(sheet.getByLabel('Deine Nachricht')).toBeFocused()
  expect(posts).toEqual([])

  // Shorter by the page, it goes through.
  await sheet.getByLabel('Deine Nachricht').fill([...text].slice(0, -8).join(''))
  await sheet.getByRole('button', { name: 'Abschicken' }).click()
  await expect(sheet.getByText('Danke dir! Ist angekommen.')).toBeVisible()
  expect(service.requests.map(r => r.body)).toMatchObject([{ page: '/login' }])
})

test('over the limit, it says when the next one goes through', async ({ page }) => {
  await page.route('**/api/feedback', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 429, json: { data: { limit: 'person', retryAfter: 1261 } } })
    : route.fallback())
  const sheet = await openFromLogin(page)
  await sheet.getByLabel('Deine Nachricht').fill('Noch eine')
  await sheet.getByRole('button', { name: 'Abschicken' }).click()

  await expect(sheet.getByText('In 22 Minuten geht es weiter.')).toBeVisible()
  await expect(sheet.getByLabel('Deine Nachricht')).toHaveValue('Noch eine')
})

test('without a key the form shows, with sending off and why', async ({ page }) => {
  await page.route('**/api/feedback', route => route.fulfill({ json: { ticket: '1.x', canSend: false } }))
  const sheet = await openFromLogin(page)

  await expect(sheet.getByText('Es fehlt der Schlüssel für den Feedback-Dienst.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Abschicken' })).toBeDisabled()
  await expect(sheet.getByLabel('Deine Nachricht')).toBeEditable()
})

test('it opens over Your Settings, never fills in the address, and goes with the page only, not with the Board', async ({ page }) => {
  await signIn(page, RODEN)
  const settings = await openUserSettings(page)
  await settings.getByRole('button', { name: /^Feedback/ }).click()

  const sheet = form(page)
  await expect(sheet.getByLabel('E-Mail-Adresse, wenn du magst')).toHaveValue('')
  await sheet.getByText('Fehler', { exact: true }).click()
  await expect(sheet.getByRole('radio', { name: 'Fehler' })).toBeChecked()
  await sheet.getByLabel('Was klappt nicht?').fill('Der Haken springt zurück')
  await sheet.getByRole('button', { name: 'Abschicken' }).click()
  await sheet.getByRole('button', { name: 'Fertig' }).click()

  await expect(sheet).toBeHidden()
  await expect(settings).toBeVisible()
  expect(service.requests.map(r => r.body)).toEqual([
    { kind: 'bug-report', text: 'Der Haken springt zurück', page: expect.stringMatching(/^\/b\/:\w+$/), appVersion: expect.any(String) },
  ])
})

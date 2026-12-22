import { expect, test } from './fixtures'
import { ALLOWLISTED } from '../support/test-auth-env'
import { signIn } from './auth'
import { gotoHydrated } from './hydration'

test('a signed-out visitor is sent to the sign-in screen', async ({ page }) => {
  await gotoHydrated(page, '/')

  await expect(page).toHaveURL('/login')
  await expect(page.getByRole('button', { name: 'Mit Google anmelden' })).toBeVisible()
})

test('a refused sign-in shows the friendly "Not unlocked" screen', async ({ page }) => {
  await gotoHydrated(page, '/login?error=not_allowed&error_description=Not%20on%20the%20Allowlist')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bald geht’s los!')
  // Whom to ask is named.
  await expect(page.getByText('Du bist noch nicht für malkochen freigeschaltet. Sag Chris Bescheid, dann kannst du loslegen.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mit einem anderen Konto anmelden' })).toBeVisible()
  await expect(page.getByText('Allowlist')).toHaveCount(0)
})

test('after signing in the app opens "Meine Küche" with its three Columns', async ({ page }) => {
  await signIn(page, ALLOWLISTED[2])
  await gotoHydrated(page, '/')

  await expect(page).toHaveURL(/\/b\/meine-kueche(-\d+)?$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('🍲 Meine Küche')
  const columns = page.getByRole('region')
  await expect(columns.getByRole('heading', { level: 2 })).toHaveText(['Ideen', 'Diese Woche', 'Gekocht'])
})

test('a signed-in user who opens the sign-in screen lands on their Board instead', async ({ page }) => {
  await signIn(page)
  await gotoHydrated(page, '/login')

  await expect(page).toHaveURL(/\/b\//)
})

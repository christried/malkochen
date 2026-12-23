import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { ALLOWLISTED } from '../support/test-auth-env'
import { signIn } from './auth'
import { column, titles } from './board'
import { gotoHydrated, reloadHydrated } from './hydration'
import { resetBoard, seedDish } from './seed'

// Cooking (PRD stories 35, 48–55): "Gekocht ✓" on a card, the Gekocht toast
// with "Kommentieren" and "Rückgängig", and the Cookings in the Dish
// detail's Verlauf. All Columns side by side (desktop), unless a test says
// otherwise. Hedy's Board is used by this file only.
test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 800 } })

const TIKTOK = 'https://www.tiktok.com/@scout2015/video/6718335390845095173'

function gekochtToast(page: Page) {
  return page.getByRole('status').filter({ hasText: 'Gekocht ✓' })
}

test('"Gekocht ✓", then undo: the Dish goes back where it was, without a Cooking', async ({ page }) => {
  await signIn(page, ALLOWLISTED[6])
  // CI's retry runs the whole file again, on the same database: from an
  // empty Board, not one with the Dishes of the try before.
  await resetBoard(page)
  for (const title of ['Linsensuppe', 'Chana Masala', 'Pad Thai']) {
    await seedDish(page, { title, sourceLink: TIKTOK, sourceKind: 'tiktok' })
  }
  await gotoHydrated(page, '/')
  await expect(titles(page, 'Ideen')).toHaveText(['Pad Thai', 'Chana Masala', 'Linsensuppe'])

  await page.getByRole('button', { name: 'Gekocht ✓: „Chana Masala“' }).click()

  await expect(titles(page, 'Ideen')).toHaveText(['Pad Thai', 'Linsensuppe'])
  await expect(titles(page, 'Gekocht')).toHaveText(['Chana Masala'])
  await expect(column(page, 'Gekocht').getByText('1× gekocht')).toBeVisible()
  const toast = gekochtToast(page)
  await expect(toast.getByRole('button', { name: 'Kommentieren' })).toBeVisible()

  await toast.getByRole('button', { name: 'Rückgängig' }).click()

  await expect(titles(page, 'Ideen')).toHaveText(['Pad Thai', 'Chana Masala', 'Linsensuppe'])
  await expect(titles(page, 'Gekocht')).toHaveText([])
  await expect(page.getByText('1× gekocht')).toBeHidden()
  await expect(page.getByRole('link', { name: 'Chana Masala' })).toBeFocused()
  await reloadHydrated(page)
  await expect(titles(page, 'Ideen')).toHaveText(['Pad Thai', 'Chana Masala', 'Linsensuppe'])
  await expect(page.getByText('1× gekocht')).toBeHidden()
})

// #333: "Kommentieren" in the Gekocht toast, in place of the Cooking note.
test('"Kommentieren" in the Gekocht toast opens the Dish detail in its comment field; cooking again counts', async ({ page }) => {
  await signIn(page, ALLOWLISTED[6])
  await gotoHydrated(page, '/')

  await page.getByRole('button', { name: 'Gekocht ✓: „Pad Thai“' }).click()
  await gekochtToast(page).getByRole('button', { name: 'Kommentieren' }).click()
  const detail = page.getByRole('dialog', { name: 'Pad Thai' })
  const field = detail.getByRole('textbox', { name: 'Kommentar' })
  await expect(field).toBeFocused()
  await expect(field).toBeInViewport()
  await page.keyboard.type('mit Räuchertofu besser')
  await page.keyboard.press('Enter')
  // After its Cooking in the Verlauf.
  await expect(detail.locator('[data-cooking], [data-comment]').last()).toContainText('mit Räuchertofu besser')
  await expect(field).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(detail).toBeHidden()

  // Out of Gekocht and back in, from the menu: the history stays and grows.
  await page.getByRole('button', { name: 'Mehr zu „Pad Thai“' }).click()
  await page.getByRole('dialog', { name: 'Pad Thai' }).getByRole('button', { name: 'Verschieben nach…' }).click()
  await page.getByRole('dialog', { name: 'Pad Thai' }).getByRole('button', { name: 'Diese Woche' }).click()
  await expect(column(page, 'Diese Woche').getByText('1× gekocht')).toBeVisible()
  await expect(titles(page, 'Gekocht')).toHaveText([])
  await page.getByRole('button', { name: 'Mehr zu „Pad Thai“' }).click()
  await page.getByRole('dialog', { name: 'Pad Thai' }).getByRole('button', { name: 'Verschieben nach…' }).click()
  await page.getByRole('dialog', { name: 'Pad Thai' }).getByRole('button', { name: 'Gekocht' }).click()
  await expect(gekochtToast(page)).toBeVisible()
  await expect(column(page, 'Gekocht').getByText('2× gekocht')).toBeVisible()

  await reloadHydrated(page)
  await page.getByRole('link', { name: 'Pad Thai' }).click()
  await expect(detail.locator('[data-cooking-summary]')).toContainText('2× gekocht · zuletzt')
  await expect(detail.locator('[data-cooking]')).toHaveCount(2)
  await expect(detail.locator('[data-comment]')).toContainText('mit Räuchertofu besser')
})

test('in the detail: delete a Cooking with undo, and cook again', async ({ page }) => {
  await signIn(page, ALLOWLISTED[6])
  await gotoHydrated(page, '/')
  await page.getByRole('link', { name: 'Pad Thai' }).click()
  const detail = page.getByRole('dialog', { name: 'Pad Thai' })
  const entries = detail.locator('[data-cooking]')
  await expect(entries).toHaveCount(2)

  await entries.first().getByRole('button', { name: /^Kochen am .* löschen$/ }).click()
  await expect(entries).toHaveCount(1)
  await expect(detail.locator('[data-cooking-summary]')).toContainText('1× gekocht')
  await page.getByRole('status').getByRole('button', { name: 'Rückgängig' }).click()
  await expect(entries).toHaveCount(2)

  await entries.last().getByRole('button', { name: /^Kochen am .* löschen$/ }).click()
  await expect(entries).toHaveCount(1)
  // Without undo, it stays deleted.
  await expect(page.getByRole('status').getByRole('button', { name: 'Rückgängig' })).toBeHidden({ timeout: 8000 })

  // Already in Gekocht, "Gekocht ✓" records another Cooking.
  await detail.getByRole('button', { name: 'Gekocht ✓' }).click()
  await expect(entries).toHaveCount(2)
  await expect(gekochtToast(page)).toBeVisible()

  await reloadHydrated(page)
  await expect(entries).toHaveCount(2)
})

// "Kommentieren" in the Gekocht toast of the Dish detail already open puts
// focus in its comment field. The toast, on its way out, stays where it
// was meanwhile: it doesn't jump into the side panel (desktop) or shrink
// with the screen (phone). Its way out only moves it down, so its left edge
// and width stay; they're sampled every frame until it's gone.
test('"Kommentieren" in the Gekocht toast in the Dish detail goes to the comment field and leaves the toast where it was', async ({ page }) => {
  await signIn(page, ALLOWLISTED[6])
  // A Dish for each screen size: cooked, it leaves Ideen.
  const runs = [{ viewport: { width: 1280, height: 800 }, title: 'Bibimbap' }, { viewport: { width: 360, height: 740 }, title: 'Gyoza' }]
  for (const { title } of runs) await seedDish(page, { title, sourceLink: TIKTOK, sourceKind: 'tiktok' })

  for (const { viewport, title } of runs) {
    await page.setViewportSize(viewport)
    await gotoHydrated(page, '/')
    await page.getByRole('link', { name: title }).click()
    const detail = page.getByRole('dialog', { name: title })
    await detail.getByRole('button', { name: 'Gekocht ✓' }).click()
    const pill = detail.locator('[data-toast]')
    await expect(pill).toBeVisible()
    await pill.evaluate(el => Promise.all(el.parentElement!.getAnimations().map(a => a.finished)))

    const frames = pill.evaluate(el => new Promise<{ x: number, width: number }[]>((resolve) => {
      const seen: { x: number, width: number }[] = []
      const sample = () => {
        if (!el.isConnected) return resolve(seen)
        const { x, width } = el.getBoundingClientRect()
        seen.push({ x, width })
        requestAnimationFrame(sample)
      }
      sample()
    }))
    await gekochtToast(page).getByRole('button', { name: 'Kommentieren' }).click()
    const field = detail.getByRole('textbox', { name: 'Kommentar' })
    await expect(field).toBeFocused()
    await expect(field).toBeInViewport()

    const [first, ...rest] = await frames
    expect(rest.length, 'sampled until it left').toBeGreaterThan(3)
    for (const frame of rest) {
      expect(Math.abs(frame.x - first!.x), `moved sideways at ${viewport.width}px`).toBeLessThan(1)
      expect(Math.abs(frame.width - first!.width), `changed width at ${viewport.width}px`).toBeLessThan(1)
    }
    await page.keyboard.press('Escape')
    await expect(detail).toBeHidden()
  }
})

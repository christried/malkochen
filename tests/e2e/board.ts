import type { Page } from '@playwright/test'

// Finding a Board's parts the way a user sees them.

export function column(page: Page, name: string) {
  return page.getByRole('region', { name })
}

// The titles of a Column's Dishes, top to bottom.
export function titles(page: Page, name: string) {
  return column(page, name).getByRole('heading', { level: 3 })
}

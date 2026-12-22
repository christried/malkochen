import type { Locator, Page } from '@playwright/test'

// The Gekocht celebration in the browser tests: veggie confetti falling over
// the Board, and the pill at the top of the screen with Topfbert popping up
// in it, saying one of his cheers ("Mmh!", "Lecker!", …), while the Gekocht
// toast at the bottom offers its actions. All of it but the toast is
// decoration (aria-hidden), so it's found by its data attributes.

export function confetti(scope: Page | Locator) {
  return scope.locator('[data-confetti-piece]')
}

// The pill at the top: "Gekocht ✓", and the other Board's name for a Dish
// moved into its Gekocht Column.
export function gekochtPill(scope: Page | Locator) {
  return scope.locator('[data-gekocht-pill]')
}

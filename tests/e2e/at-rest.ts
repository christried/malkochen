import type { Locator } from '@playwright/test'

// Waits until nothing in `scope` moves any more. An animation that is
// cancelled (its element removed, replaced or hidden) rejects `finished` and
// is as done as one that ran out; as it may make room for the next, it looks
// again until none is running. Loops never end and what follows the scrolling
// has no time of its own: neither counts.
export async function atRest(scope: Locator) {
  await scope.evaluate(async (el) => {
    const running = () => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running'
      && a.timeline instanceof DocumentTimeline && Number.isFinite(a.effect?.getComputedTiming().endTime))
    for (let moving = running(); moving.length > 0; moving = running()) {
      await Promise.allSettled(moving.map(a => a.finished))
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
  })
}

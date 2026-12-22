import type { Locator } from '@playwright/test'

// Motion clips in the browser tests: loops drawn in code (SvgLoop.vue), the
// only clips since the last videos went (#217).

// The animations running in `scope`, by name: none with reduced motion.
export function moving(scope: Locator) {
  return scope.evaluate(el => el.getAnimations({ subtree: true })
    .filter(animation => animation.playState === 'running')
    .map(animation => (animation as CSSAnimation).animationName ?? animation.id))
}

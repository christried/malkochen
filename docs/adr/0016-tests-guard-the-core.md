# Tests guard the core, and the look is seen, not tested

## Context

malkochen is a hobby project, and its tests had come to cost more than they saved: 75 browser spec files with over 500 tests in eight CI shards, and 72 client test files of which a third checked drawings, clips, timings and wording. One CI run was not the trouble. The trouble was the loop around it: every change to a page had an agent write, find, run and steady browser tests for it, and a flaky one cost a rerun. Most of those tests checked the look, the motion, the texts and the languages of the pages, which the Operator checks on Staging anyway and an agent now looks at once before a spec merges.

## Decision

Tests guard the core only: logic with real branches (unit tests in `tests/client`, `tests/source-lookup`, `tests/image-store`, `tests/push`, `tests/email`), a route's data and permissions (`tests/api`), and the guards that keep a credential, a destructive action, the Email Digest on Staging or the production build in bounds. Look, layout, motion, clips, texts, wording and languages get no test.

The browser tests are a smoke test of six journeys, in one CI job without shards:

1. Signing in and creating a Board (`sign-in`, `several-boards`).
2. Inviting someone, and both seeing a change (`invite-links`, `sync`).
3. Adding a Dish from a link, and its Recipe (`add-dish-from-link`, `recipe`).
4. Planning a Dish and cooking it, with its Cooking History (`week-plan`, `cooking`).
5. The Shopping List (`shopping-list`).
6. Offline and back (`offline`).

Rejected: keeping every browser test and running them on the Release PR only (they still have to be kept, and go red where it hurts most); more shards (`docs/research/test-suite-audit.md` chose them in October, and the minutes of one run were never the cost); keeping the tests of drawings and timings because they are fast (each still has to be rewritten whenever the look changes on purpose).

## Consequences

- A spec names unit and API seams. It asks for a browser test only by name, and a new browser test belongs to one of the six journeys.
- A client test of logic stays; one of look, wording or a language that a change would have to rewrite is deleted with that change.
- Nothing checks contrast, focus order or reduced motion automatically any more, nor that the three languages say the same.
- A guard never lives in a browser test alone: who may see or change a Board, deleting an account or a Board and the cron jobs' secret are held by `tests/api`, the confirmation of a Board's deletion and Staging's noindex by `tests/client`.
- Two rules have no test, as before: nothing in the code stops the Email Digest on Staging (Vercel runs no crons there, and `docs/development.md` forbids starting it by hand), and `server/env.ts` refusing the test switches on Vercel is read, not tested.
- The check the rulesets require stays **CI**. The eight checks `e2e (1/8)` to `e2e (8/8)` become one, `e2e`.
- `docs/research/test-suite-audit.md` is a record of its time and stays.

<script setup lang="ts">
import type { BoardView } from '~~/server/utils/boards'
import { recapOf, recapYears } from '~/board/recap'
import { gotNoAnswer } from '~/board/write-failed'
import { boardPath } from '~~/shared/address'
import { boardLabel } from '~~/shared/board'

// The Board's Recap (CONTEXT.md, #490; hand-off §12), for any Member: a year
// of what was cooked on it. Everything comes from the Board itself
// (app/board/recap.ts), so without a connection it is read from the one kept
// on the device, and a Board never opened here says it needs one, as the
// Board's own page does. Looking at it doesn't open the Board: what is "Neu"
// there stays so. Its own page, not a child of the Board, for the reason
// given in board-settings.vue.
definePageMeta({ path: '/b/:board/recap' })

const t = useStrings()
const route = useRoute()

const fetchPassingCookies = useFetchPassingCookies()
const device = useDevice()
const opened = await useBoardAddress('/recap', async (boardId) => {
  try {
    return await fetchPassingCookies<BoardView>(`/api/boards/${boardId}`)
  }
  catch (error) {
    if (!device || !gotNoAnswer(error)) throw error
    const kept = await device.openKept(boardId)
    if (!kept) throw needsConnection()
    return kept
  }
})
const board = computed(() => opened?.loaded.value)

useHead({ title: () => board.value ? `${t.recap.title} · ${boardLabel(board.value)} · ${t.app.name}` : t.app.name })

// The year shown is in the address (?year=2025), so going back from a Dish
// finds it again; without one, or with one nothing was cooked in, the latest.
const years = computed(() => board.value ? recapYears(board.value) : [])
const year = computed(() => {
  const asked = Number(route.query.year)
  return years.value.includes(asked) ? asked : years.value[0]
})
const recap = computed(() => board.value && year.value !== undefined ? recapOf(board.value, year.value) : null)
const at = computed(() => years.value.indexOf(year.value ?? 0))
function browse(by: -1 | 1) {
  const to = years.value[at.value - by]
  if (to !== undefined) void navigateTo({ query: { ...route.query, year: to } }, { replace: true })
}

const back = () => boardPath({ slug: String(route.params.board) })
useEscapeToLeave(back)
</script>

<template>
  <main
    v-if="board"
    class="min-h-dvh bg-bg px-4 pb-16 pt-6 text-text tablet:px-10"
  >
    <div class="mx-auto flex max-w-[560px] flex-col gap-5">
      <header class="flex items-center gap-3">
        <NuxtLink
          :to="back()"
          :aria-label="t.recap.back"
          :data-tooltip="t.recap.back"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-muted transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:outline-focus"
        >
          <AppIcon
            name="back"
            :size="20"
          />
        </NuxtLink>
        <div class="min-w-0">
          <h1 class="font-display text-title-l tablet:text-display-m">
            {{ t.recap.title }}
          </h1>
          <p class="truncate text-small text-text-muted">
            {{ boardLabel(board) }}
          </p>
        </div>
      </header>

      <section
        v-if="!recap"
        class="flex items-center gap-3 rounded-card bg-surface py-4 pl-3 pr-5 shadow-card"
        data-testid="empty-recap"
      >
        <TopfbertIdle
          mood="waving"
          class="w-[78px] shrink-0 tablet:w-[100px]"
        />
        <div class="min-w-0">
          <h2 class="font-display text-title-s">
            {{ t.recap.emptyTitle }}
          </h2>
          <p class="mt-1 text-small text-text-muted">
            {{ t.recap.emptyText }}
          </p>
        </div>
      </section>

      <template v-else>
        <section
          class="year rounded-card p-5 shadow-card"
        >
          <div class="flex items-center gap-2">
            <h2
              class="flex-1 font-display text-title-s tabular-nums"
              aria-live="polite"
            >
              {{ year }}
            </h2>
            <template v-if="years.length > 1">
              <button
                v-for="{ by, label, last } in [
                  { by: -1 as const, label: t.recap.earlier, last: at === years.length - 1 },
                  { by: 1 as const, label: t.recap.later, last: at === 0 },
                ]"
                :key="by"
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-full bg-surface transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-40"
                :disabled="last"
                :aria-label="label"
                @click="browse(by)"
              >
                <AppIcon
                  name="back"
                  :size="18"
                  :class="{ 'rotate-180': by > 0 }"
                />
              </button>
            </template>
          </div>
          <div class="mt-1 flex items-end gap-3">
            <div class="min-w-0 flex-1 pb-1">
              <p class="font-display text-display-m">
                {{ t.recap.cookings(recap.cookings) }}
              </p>
              <p class="mt-1 text-body">
                {{ t.recap.dishes(recap.dishes) }}
              </p>
              <p
                v-if="recap.added"
                class="text-small text-text-muted"
              >
                {{ t.recap.added(recap.added) }}
              </p>
            </div>
            <TopfbertIdle
              mood="happy"
              class="w-[84px] shrink-0 tablet:w-[104px]"
            />
          </div>
        </section>

        <section class="rounded-card bg-surface p-4 shadow-card">
          <h2 class="px-1 font-display text-title-s">
            {{ t.recap.byMonth }}
          </h2>
          <RecapMonths
            class="mt-2"
            :months="recap.months"
          />
        </section>

        <RecapDishes
          v-if="recap.mostCooked.length"
          :key="`most-${year}`"
          :title="t.recap.mostCooked"
          :board="{ slug: String(route.params.board) }"
          :entries="recap.mostCooked.map(({ dish, count }) => ({ dish, note: t.recap.times(count) }))"
        />
        <RecapDishes
          v-if="recap.firstCooked.length"
          :key="`first-${year}`"
          :title="t.recap.firstCooked"
          :board="{ slug: String(route.params.board) }"
          :entries="recap.firstCooked.map(({ dish, month }) => ({ dish, note: t.recap.monthName(month) }))"
        />

        <section
          v-if="recap.cooks.length"
          class="rounded-card bg-surface px-5 pb-5 pt-4 shadow-card"
          aria-labelledby="recap-cooks"
        >
          <h2
            id="recap-cooks"
            class="font-display text-title-s"
          >
            {{ t.recap.cooks }}
          </h2>
          <ul class="mt-3 flex flex-wrap gap-x-5 gap-y-3">
            <li
              v-for="member in recap.cooks"
              :key="member.id"
              class="flex min-w-0 items-center gap-2"
            >
              <UserAvatar
                :name="member.name"
                :image="member.image"
                :size="36"
              />
              <span class="truncate text-body">{{ member.name }}</span>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
/* The year itself lies on the Gekocht Column's tint, as its lane does. */
.year {
  background: color-mix(in oklch, var(--color-sage) 32%, var(--color-surface));
}
</style>

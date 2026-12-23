<script setup lang="ts">
// The year's Cookings by month, in the Recap (#490; hand-off §12): a column
// for each month with its count on top, in the Gekocht Column's green. Every
// count is there to read, so there is no axis; a month without any is only
// its letter. Screen readers get a list of the months with Cookings.
const props = defineProps<{ months: number[] }>()
const t = useStrings()
const most = computed(() => Math.max(...props.months, 1))
</script>

<template>
  <ol
    class="grid grid-cols-12 items-end"
    :aria-label="t.recap.byMonth"
    data-testid="recap-months"
  >
    <li
      v-for="(count, month) in months"
      :key="month"
      class="flex flex-col items-center"
      :aria-hidden="count === 0 || undefined"
    >
      <span
        v-if="count"
        class="sr-only"
      >{{ t.recap.inMonth(month, count) }}</span>
      <span
        aria-hidden="true"
        class="flex w-full flex-col items-center"
      >
        <span class="flex h-[132px] w-full flex-col items-center justify-end">
          <span
            v-if="count"
            class="text-small font-semibold tabular-nums"
          >{{ t.recap.count(count) }}</span>
          <span
            class="bar mt-1 w-[16px] tablet:w-6"
            :style="{ '--share': count / most }"
          />
        </span>
        <span class="w-full border-t border-line-strong pt-1.5 text-center text-small text-text-muted">
          <span class="tablet:hidden">{{ t.recap.monthLetter(month) }}</span>
          <span class="hidden tablet:inline">{{ t.recap.monthShort(month) }}</span>
        </span>
      </span>
    </li>
  </ol>
</template>

<style scoped>
/* Up to 108px, with room for the count above; another year's columns grow or
   shrink into place (settle; reduced motion: at once). */
.bar {
  height: calc(var(--share) * 108px);
  border-radius: 6px 5px 0 0;
  background: var(--color-sage);
  transition: height var(--dur-settle) var(--ease-settle);
}
</style>

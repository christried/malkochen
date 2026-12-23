<script setup lang="ts" generic="D extends DishView">
import type { DishView } from '~~/server/utils/dishes'
import { dishPath } from '~~/shared/address'

// A list of Dishes in the Recap (#490): each with its image, its title and
// what is said about it, opening its detail. Five at first, the others with
// "Alle … zeigen".
const props = defineProps<{
  title: string
  board: { slug: string }
  // `note`: what the row says beside the title ("7×", "Juni").
  entries: { dish: D, note: string }[]
}>()

const SHOWN = 5
const t = useStrings()
const titleId = useId()
const all = ref(false)
const shown = computed(() => all.value ? props.entries : props.entries.slice(0, SHOWN))
</script>

<template>
  <section
    class="rounded-card bg-surface px-3 pb-3 pt-4 shadow-card"
    :aria-labelledby="titleId"
  >
    <h2
      :id="titleId"
      class="px-2 font-display text-title-s"
    >
      {{ title }}
    </h2>
    <ul class="mt-2 flex flex-col">
      <li
        v-for="{ dish, note } in shown"
        :key="dish.id"
      >
        <NuxtLink
          :to="dishPath(board, dish)"
          class="flex items-center gap-3 rounded-field px-2 py-1.5 transition-transform duration-tap ease-tap hover:bg-surface-muted active:scale-[.98] focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span class="block h-12 w-12 shrink-0 overflow-hidden rounded-planned-thumb bg-surface-muted">
            <DishImage
              :image-url="dish.imageUrl"
              :focus="dish.imageFocus"
              :placeholder="dish.placeholder"
              lazy
            />
          </span>
          <span class="line-clamp-2 min-w-0 flex-1 text-[15px] font-medium leading-snug">{{ dish.title }}</span>
          <span class="shrink-0 text-small tabular-nums text-text-muted">{{ note }}</span>
        </NuxtLink>
      </li>
    </ul>
    <button
      v-if="entries.length > SHOWN"
      type="button"
      class="mx-2 mt-2 rounded-pill bg-surface-muted px-4 py-2 text-button transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:outline-focus"
      :aria-expanded="all"
      @click="all = !all"
    >
      {{ all ? t.recap.showFewer : t.recap.showAll(entries.length) }}
    </button>
  </section>
</template>

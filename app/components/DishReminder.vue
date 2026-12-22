<script setup lang="ts">
import type { DishView } from '~~/server/utils/dishes'

// The Dish Reminder (CONTEXT.md, #490; hand-off §12), above the Columns: a
// calm card with one Dish nobody cooked in a while, its image and title,
// when it was cooked last, "Einplanen" for a Member who may plan, and a way
// to close it. The whole card is a link to the Dish detail (a stretched
// link, so its buttons stay their own). Which Dish, when and for how long is
// useDishReminder's; without one there is nothing here. It is there as the
// Board opens; going, it folds and what is below moves up. "Einplanen" opens
// the Week Plan's day picker, and what it did shows as a toast with
// "Rückgängig".
const props = defineProps<{
  dish: DishView | null
  to: string
  canPlan: boolean
}>()
const emit = defineEmits<{
  // The Dish was opened or its day picker was.
  act: []
  close: []
  // Planned: the card is gone, and the keyboard needs a new place.
  planned: []
  toast: [toast: Toast]
}>()

const t = useStrings()
const titleId = useId()
const boardModule = useBoardModule()
const today = useToday()
const { showPlanResult } = usePlanResult(toast => emit('toast', toast))
const lastCooked = computed(() => props.dish?.cookings[0] && t.reminder.lastCooked(new Date(props.dish.cookings[0].cookedAt)))

// The Dish the picker is for, kept while the picker closes: planning it takes
// the card away.
const planning = reactive({ open: false, anchor: null as HTMLElement | null, dish: null as DishView | null })
function onPlan(event: MouseEvent) {
  Object.assign(planning, { open: true, anchor: event.currentTarget, dish: props.dish })
  emit('act')
}
function planOn(day: string) {
  const { dish } = planning
  planning.open = false
  if (!dish) return
  hapticConfirm()
  const result = boardModule.planDish(dish.id, day)
  if (!result) return
  showPlanResult(result, {
    text: t.week.planned(day, today.value),
    undo: () => boardModule.unplanDish(result.plannedDish.id),
  })
  emit('planned')
}
</script>

<template>
  <div>
    <Transition name="reminder">
      <div
        v-if="dish"
        class="fold grid"
      >
        <div class="min-h-0">
          <section
            class="relative mt-5 flex items-center gap-3 rounded-card bg-surface p-3 text-text shadow-card tablet:max-w-[440px]"
            :aria-labelledby="titleId"
            data-testid="dish-reminder"
          >
            <span class="block h-[92px] w-[92px] shrink-0 overflow-hidden rounded-thumb bg-surface-muted">
              <DishImage
                :image-url="dish.imageUrl"
                :focus="dish.imageFocus"
                :placeholder="dish.placeholder"
              />
            </span>
            <div class="min-w-0 flex-1 pr-8">
              <h2
                :id="titleId"
                class="text-small text-text-muted"
              >
                {{ t.reminder.title }}
              </h2>
              <NuxtLink
                :to="to"
                class="dish-link mt-0.5 font-display text-title-s"
                @click="$emit('act')"
              >
                {{ dish.title }}
              </NuxtLink>
              <p class="text-small text-text-muted">
                {{ lastCooked }}
              </p>
              <button
                v-if="canPlan"
                type="button"
                class="relative z-[1] mt-2 rounded-pill bg-surface-muted px-4 py-2 text-button transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:outline-focus"
                @click="onPlan"
              >
                {{ t.week.plan }}
              </button>
            </div>
            <button
              type="button"
              class="absolute right-1 top-1 z-[1] flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-transform duration-tap ease-tap active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-focus"
              :aria-label="t.reminder.close"
              :data-tooltip="t.reminder.close"
              @click="$emit('close')"
            >
              <AppIcon
                name="close"
                :size="16"
              />
            </button>
          </section>
        </div>
      </div>
    </Transition>
    <PickerSurface
      v-model:open="planning.open"
      :title="t.week.pickDay"
      :close-label="t.dish.closeMenu"
      :anchor="planning.anchor"
      :width="370"
    >
      <DayPicker
        v-if="planning.dish"
        :open="planning.open"
        :subtitle="planning.dish.title"
        :today="today"
        :from="today"
        :dishes-on="boardModule.dishesOn"
        @pick="planOn"
      />
    </PickerSurface>
  </div>
</template>

<style scoped>
/* Two lines of title at most; the link reaches over the whole card. */
.dish-link {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  outline: none;
}
.dish-link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-card);
}
.dish-link:focus-visible::after {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
/* Coming (with a later visit) and going, it folds. Its shadow is only cut
   while it does. */
.fold {
  grid-template-rows: 1fr;
}
.reminder-enter-active,
.reminder-leave-active {
  transition: grid-template-rows var(--dur-settle) var(--ease-settle), opacity var(--dur-fade) var(--ease-fade);
}
.reminder-enter-active > div,
.reminder-leave-active > div {
  overflow: hidden;
}
.reminder-enter-from,
.reminder-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .reminder-enter-active,
  .reminder-leave-active {
    transition: opacity var(--dur-fade) var(--ease-fade);
  }
}
</style>

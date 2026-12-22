import type { BoardView } from '~~/server/utils/boards'
import type { DishView } from '~~/server/utils/dishes'
import type { Me } from '~~/server/utils/people'
import { isLongUncooked } from '~/board/dish-reminder'
import { SETTLE_MS, TOUR_VERSION } from '~/tour/tour'

// The Dish Reminder (CONTEXT.md, #490) on the open Board: the Dish the server
// names for this Member (BoardView.reminderDishId), while it still holds
// (not cooked or planned since, not closed) and nothing else has this visit:
// the Tour, the Changelog Popup and the Notification Prompts come alone, and
// once the reminder showed, no prompt comes in its visit (`showing`,
// useVisit). It is there as the Board opens, so nothing moves under a finger.
//
// `inView`: the Columns are what the user sees. `ready`: nothing lies over
// them. Once both held for a moment in a visit, it has that visit, and the
// server is told it was shown, which starts the week without another.
export function useDishReminder(board: Ref<BoardView | undefined>, me: Ref<Me | null | undefined>, { inView, ready }: { inView: () => boolean, ready: () => boolean }) {
  const visit = useVisit()
  const closed = ref<string | null>(null)

  const dish = computed<DishView | null>(() => {
    const dishId = board.value?.reminderDishId
    if (!board.value || !dishId || dishId === closed.value || visit.shownThisVisit.value) return null
    if (!me.value || me.value.newVersion || (me.value.tourSeen ?? 0) < TOUR_VERSION) return null
    if (!isLongUncooked(board.value, dishId, new Date())) return null
    return board.value.columns.flatMap(c => c.dishes).find(d => d.id === dishId) ?? null
  })
  const showing = computed(() => !!dish.value && inView())

  // Without an answer nothing is lost: it shows once more that day.
  function tell(dishId: string, body: { closed?: true }) {
    // Typed as a plain string: Nitro's route typing runs too deep here.
    const path: string = `/api/dishes/${dishId}/reminder`
    void $fetch(path, { method: 'PUT', body }).catch(() => {})
  }
  let told: string | null = null
  // Shown, or acted on before it had been for long enough to tell. The server
  // is told once; the card may be there in the next visit too, and has that
  // one as well.
  function shown() {
    const dishId = dish.value?.id
    if (!dishId) return
    visit.reminded()
    if (told === dishId) return
    told = dishId
    tell(dishId, {})
  }
  function close() {
    const dishId = dish.value?.id
    if (!dishId) return
    visit.reminded()
    closed.value = dishId
    tell(dishId, { closed: true })
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  onMounted(() => {
    watch([() => showing.value && ready() && dish.value?.id, visit.visit], ([dishId]) => {
      clearTimeout(timer)
      if (dishId) timer = setTimeout(shown, SETTLE_MS)
    }, { immediate: true })
  })
  onBeforeUnmount(() => clearTimeout(timer))

  return { dish, showing, shown, close }
}

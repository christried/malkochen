// A visit (CONTEXT.md → New Dish): opening the app, or coming back to it
// after half an hour or more away (useBoardSync reopens the Board then and
// calls `nextVisit`). What the app shows at most once per visit (the Tour,
// the Changelog Popup, a Notification Prompt) says so here, and no other
// shows after it in that visit. Kept in the app's state, so switching
// Boards doesn't start a new visit.
export function useVisit() {
  const visit = useState('visit', () => 0)
  const shownIn = useState<number | null>('visit-shown-in', () => null)
  const remindedIn = useState<number | null>('visit-reminded-in', () => null)
  return {
    visit,
    // The Tour, the Changelog Popup or a prompt showed in this visit.
    shown: () => {
      shownIn.value = visit.value
    },
    shownThisVisit: computed(() => shownIn.value === visit.value),
    // A Dish Reminder showed in this visit (useDishReminder): no prompt comes
    // after it, and nothing else is kept from showing.
    reminded: () => {
      remindedIn.value = visit.value
    },
    remindedThisVisit: computed(() => remindedIn.value === visit.value),
    nextVisit: () => {
      visit.value++
    },
  }
}

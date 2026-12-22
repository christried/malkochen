import { recordReminder, reminderBody } from '../../../utils/dish-reminders'

// PUT /api/dishes/:id/reminder { closed? } — the Board showed the user the
// Dish as a Dish Reminder (CONTEXT.md, #490), or, with `closed`, they closed
// it. Kept on their Membership's Board, so it holds on every device. 404
// unless they are a Member of the Dish's Board.
export default defineEventHandler(async (event) => {
  const dishId = dishIdParam(event)
  const parsed = reminderBody.safeParse(await readBody(event).catch(() => null))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Not a reminder' })
  if (!await recordReminder(dishId, requireUser(event).id, parsed.data)) throw dishNotFound()
  setResponseStatus(event, 204)
  return null
})

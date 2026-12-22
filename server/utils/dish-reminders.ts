import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { ToldReminder } from '../../app/board/dish-reminder'
import { db } from '../db'
import { dish, dishReminder, membership } from '../db/schema'
import { withEvents } from './events'

// The Dish Reminders (CONTEXT.md, #490) a Member got on a Board. Which Dish
// is next is app/board/dish-reminder.ts's to say (getBoard asks it); here is
// kept what was shown and closed, per Member and Board, so it holds on every
// device of theirs.

export async function toldReminders(boardId: string, userId: string): Promise<ToldReminder[]> {
  return db
    .select({ dishId: dishReminder.dishId, shownOn: dishReminder.shownOn, closed: sql<boolean>`${dishReminder.closedAt} is not null` })
    .from(dishReminder)
    .where(and(eq(dishReminder.boardId, boardId), eq(dishReminder.userId, userId)))
}

export const reminderBody = z.object({ closed: z.literal(true).optional() })

// Records that the Board showed the Member the Dish today, or that they
// closed it. Telling the same again changes nothing and records no event;
// what is closed stays closed for the day. False unless the Dish is on a
// Board they are a Member of and not archived: the Operator visiting
// (ADR 0009) has no Membership to keep it for.
export async function recordReminder(dishId: string, userId: string, { closed = false }: { closed?: boolean }): Promise<boolean> {
  const [found] = await db
    .select({ boardId: dish.boardId })
    .from(dish)
    .innerJoin(membership, and(eq(membership.boardId, dish.boardId), eq(membership.userId, userId)))
    .where(and(eq(dish.id, dishId), isNull(dish.deletedAt)))
  if (!found) return false
  const today = sql`(now() at time zone 'Europe/Berlin')::date`
  const closedAt = closed ? sql`now()` : null
  const anotherDay = sql`${dishReminder.shownOn} <> ${today}`
  await withEvents(
    db,
    db.insert(dishReminder)
      .values({ boardId: found.boardId, userId, dishId, shownOn: today, closedAt })
      .onConflictDoUpdate({
        target: [dishReminder.userId, dishReminder.boardId, dishReminder.dishId],
        set: { shownOn: today, closedAt },
        setWhere: closed ? or(isNull(dishReminder.closedAt), anotherDay) : anotherDay,
      })
      .returning({ boardId: dishReminder.boardId, dishId: dishReminder.dishId }),
    { kind: closed ? 'dish_reminder_closed' : 'dish_reminder_shown', board: sql`changed.board_id`, dish: sql`changed.dish_id`, user: userId },
  )
  return true
}

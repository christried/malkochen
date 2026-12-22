import { computed, ref, shallowRef, toRaw } from 'vue'
// Relative imports, not `~~`: runs in plain Node under test, like the Board
// module.
import type { BoardView } from '../../server/utils/boards'
import type { AddedDish, CookingUndo, DishAdder, DishView } from '../../server/utils/dishes'
import { dishOnBoard } from '../../shared/board'
import { recipeAfterEdit } from '../../shared/recipe'
import { guessKind, siteOf } from '../utils/link-guess'
import { columnForNewDishes, landingIndex } from '../../shared/placement'
import { putOnDay, takeOffPlan } from './week-plan'
import { placeItem, putBack, takeOffList } from './shopping-list'
import type { ShoppingItemView } from '../../shared/shopping-list'
import type { Placeholder } from '../../shared/placeholders'
import type { BoardTransport } from './board-module'
import type { DeviceStore } from './device-store'
import { deviceOwner } from './device-owner'
import { plainCopy } from './plain-copy'
import { isUnanswered, WriteFailed } from './write-failed'

// Unsent Changes (CONTEXT.md; ADR 0012; spec #456): what the user did while
// malkochen didn't answer. Each shows on screen at once, is kept on the
// device in the order it was made, and goes out once malkochen answers, as
// the same request it would have been online, with its device-made ids and
// the time it was tapped. One list per signed-in user for the whole app,
// shared by every Board's module: a change made on one Board is sent while
// another is open. Plain Vue reactivity, no Nuxt and no DOM, so it runs in
// Node under test.

// Plain serialisable data, nothing that points at a live object: all it
// takes to send it, and to show it again on a Board that loads without it.
export type UnsentChange = {
  // The change's own id (not a Dish's or Cooking's).
  id: string
  boardId: string
  // When it was tapped, as ISO; it dates the Cooking it records.
  madeAt: string
  // The Dish title(s) it names in the "didn't arrive" toast.
  label: string
} & UnsentKind

export type UnsentKind =
  // A Dish moved or dragged within its Board; `cookingId` when it went into
  // the Gekocht Column and recorded a Cooking.
  | { kind: 'move', dishId: string, columnId: string, index?: number, cookingId?: string }
  // "Gekocht ✓" on one Dish.
  | { kind: 'cook', dishId: string, cookingId: string }
  // "Gekocht ✓" on several: one Cooking id per Dish, in the same order.
  | { kind: 'cookMany', dishIds: string[], cookingIds: string[] }
  // "Rückgängig" on a Cooking that had been recorded: the Cooking goes and
  // the Dish goes back to `back`.
  | { kind: 'uncook', dishId: string, cookingId: string, back: { columnId: string, index: number } }
  | { kind: 'uncookMany', dishIds: string[], cookings: CookingUndo[] }
  // A Comment written, with the id the device made for it, and who wrote it
  // (to show it before the server has it).
  | { kind: 'comment', dishId: string, commentId: string, text: string, author: DishAdder }
  // One of the Member's own Comments edited, or any deleted (the Owner's).
  | { kind: 'commentEdit', dishId: string, commentId: string, text: string }
  | { kind: 'commentDelete', dishId: string, commentId: string }
  // The Member's Vote given or changed (`up`), or taken back (null), and who
  // voted (to show it before the server has it).
  | { kind: 'vote', dishId: string, up: boolean | null, voter: DishAdder }
  // A Dish's title edited: the only field an edit can change offline.
  | { kind: 'title', dishId: string, title: string }
  // A Dish's Recipe edited (#496), as the whole Recipe the Member saved, or
  // null for none. The link it was found at stays with the Dish.
  | { kind: 'recipe', dishId: string, recipe: { ingredients: string[], steps: string[] } | null }
  // A Dish added (#462): with the id the device made for it, the link as
  // pasted and the title typed, either of them none (not both), the
  // Placeholder Image chosen (`noImage`: over the Source's image, which the
  // form had looked up before the save got no answer), and who added it (to show it before the server
  // has it). The server looks the link up when it arrives.
  | { kind: 'add', dishId: string, link: string | null, title: string | null, placeholder: Placeholder, adder: DishAdder, noImage?: true }
  // The Week Plan (#516; ADR 0014). A Dish planned on a day, with the id the
  // device made for the Planned Dish (`plannedId`), at `index` among the
  // day's others or at the end.
  | { kind: 'plan', plannedId: string, dishId: string, day: string, index?: number }
  // A Planned Dish moved to a day, at `index` or the end of the day.
  | { kind: 'planMove', plannedId: string, dishId: string, day: string, index?: number }
  // A Planned Dish taken off the plan; its Dish stays on the Board.
  | { kind: 'unplan', plannedId: string, dishId: string }
  // Who cooks a Planned Dish set (a Member's id) or cleared (null).
  | { kind: 'planCook', plannedId: string, dishId: string, cookId: string | null }
  // The Shopping List (#534; CONTEXT.md: Shopping Item). An item typed into
  // "Sonstiges" with the id the device made for it; an item's text changed,
  // ticked or unticked, deleted; every ticked item cleared (`itemIds`: those
  // the Member saw ticked; the server clears what is ticked when it
  // arrives); deleted items brought back (`items`, each with where it was in
  // the list); a Dish put on with the lines chosen, each with its id and its
  // place in the Ingredients (`line`); a week of the Week Plan (its Monday),
  // which the server collects when it arrives; and the items of a put-on
  // taken back ("Rückgängig"). A change to an item gone meanwhile is dropped
  // without telling the Member.
  | { kind: 'shopAdd', itemId: string, text: string }
  | { kind: 'shopText', itemId: string, text: string }
  | { kind: 'shopTick', itemId: string, ticked: boolean }
  | { kind: 'shopDelete', itemId: string }
  | { kind: 'shopClear', itemIds: string[] }
  | { kind: 'shopRestore', items: { item: ShoppingItemView, index: number }[] }
  | { kind: 'shopDish', dishId: string, title: string, items: { id: string, text: string, line: number }[] }
  | { kind: 'shopWeek', week: string }
  | { kind: 'shopTakeBack', itemIds: string[] }

// The writes the Unsent Changes are sent with.
export type UnsentTransport = Pick<BoardTransport, 'addDishLate' | 'moveDish' | 'cookDish' | 'cookDishes' | 'undoCooking' | 'uncookDishes' | 'writeComment' | 'editComment' | 'deleteComment' | 'setVote' | 'takeBackVote' | 'editDish' | 'planDish' | 'movePlannedDish' | 'unplanDish' | 'setPlannedDishCook' | 'addShoppingItem' | 'changeShoppingItem' | 'deleteShoppingItem' | 'clearShoppingItems' | 'restoreShoppingItems' | 'putDishOnShoppingList' | 'putWeekOnShoppingList' | 'takeBackShoppingItems'>

// A Dish added offline, as the server answered once it had it: the Board
// module puts it in place of the unsent one (takeArrivals).
export interface Arrival {
  boardId: string
  dish: AddedDish
}

// Which Dish with the same Source was on the Board already when a Dish added
// offline arrived (the Member couldn't be asked before saving it).
export interface Duplicate {
  boardId: string
  title: string
  columnName: string
}

// How a run of `send` ended: how many went out, and those dropped because
// malkochen answered that it can't apply them; `emptied` when nothing is
// left. `at` counts the runs, for a page that watches for the next.
export interface SendRun {
  at: number
  sent: number
  dropped: UnsentChange[]
  emptied: boolean
}

// What `send` answers: the run, or why it stopped with changes left: no
// answer from malkochen, or the sign-in expired (401; they wait for the same
// user to sign in again).
export type SendOutcome = SendRun | 'unanswered' | 'signedOut'

export interface UnsentDeps {
  store: DeviceStore
  transport: UnsentTransport
  userId: string
}

export function createUnsentChanges({ store, transport, userId }: UnsentDeps) {
  const changes = ref<UnsentChange[]>([])
  const count = computed(() => changes.value.length)
  // The ids the device was last told to keep. A change is on screen, and may
  // be sent, at once; until its write to the device has ended, closing the
  // app loses it, so it isn't counted for the Member yet (`keptCount`).
  const keptIds = shallowRef(new Set<string>())
  const keptCount = computed(() => changes.value.filter(c => keptIds.value.has(c.id)).length)

  // Saves go one after the other, each writing the list as it is by then,
  // and none before what the device had has been loaded.
  const loaded = store.unsent.load(userId).catch((): UnsentChange[] => []).then((kept) => {
    // Anything added meanwhile comes after what was kept.
    if (!kept.length) return
    changes.value = [...kept, ...changes.value]
    keptIds.value = new Set(kept.map(c => c.id))
  })
  let saving: Promise<void> = Promise.resolve()
  // Closed (signed out, account deleted): nothing is written or sent any more.
  let closed = false
  // Whether the device still belongs to this user: another tab may have
  // signed out or in as someone else since. If not, this tab closes.
  const owner = deviceOwner(store, userId)
  async function stillMine(): Promise<boolean> {
    if (closed) return false
    if (!await owner.mine()) closed = true
    return !closed
  }
  function persist() {
    saving = saving.then(() => loaded).then(async () => {
      if (!await stillMine()) return
      const saved = plainCopy(changes.value)
      // Where the device can't keep anything, this ends without an error: the
      // change counts then too, as it is sent while the app stays open.
      await store.unsent.save(userId, saved)
      keptIds.value = new Set(saved.map(c => c.id))
    }).catch(() => {})
  }

  const has = (changeId: string) => changes.value.some(c => c.id === changeId)

  function add(change: UnsentChange) {
    changes.value.push(change)
    persist()
  }

  function remove(changeId: string): boolean {
    const at = changes.value.findIndex(c => c.id === changeId)
    if (at === -1) return false
    changes.value.splice(at, 1)
    persist()
    return true
  }

  // The one being sent now: asking to take a change back waits for it.
  let inFlight: { id: string, done: Promise<void> } | null = null

  // A new Vote on a Dish replaces the Member's earlier ones still waiting:
  // only the last counts, so only it is sent (the one being sent now goes
  // out anyway).
  function replaceVotes(dishId: string) {
    for (const c of [...changes.value]) {
      if (c.kind === 'vote' && c.dishId === dishId && c.id !== inFlight?.id) remove(c.id)
    }
  }

  // Takes a change back (the user undid it) so it is never sent. Waits for
  // it first if it is on its way: answers whether it was still unsent, and
  // so taken out; false if it had gone out by then.
  async function cancel(changeId: string): Promise<boolean> {
    if (inFlight?.id === changeId) await inFlight.done
    return remove(changeId)
  }

  // Sends count for a Board's sync: it must not merge what the server said
  // before a send, or while one is under way.
  let underWay = 0
  let started = 0
  const mark = (): number | null => underWay > 0 ? null : started
  const sentSince = (at: number | null) => at === null || started !== at

  const lastRun = shallowRef<SendRun | null>(null)
  let runs = 0
  // Changes dropped and not yet told to the user.
  let untold: UnsentChange[] = []
  function takeDropped(): UnsentChange[] {
    const dropped = untold
    untold = []
    return dropped
  }

  // Whether malkochen gave no answer to the error's write: nothing to say
  // about the change yet, so it stays and the rest wait. A 5xx counts too,
  // as the server failing is not it saying it can't apply the change.
  const unanswered = (error: unknown) => isUnanswered(error) || (error instanceof WriteFailed && error.status! >= 500)
  // A 401: the sign-in expired. The change is not refused, it waits for the
  // same user to sign in again (#463).
  const signedOut = (error: unknown) => error instanceof WriteFailed && error.status === 401

  // Dishes added offline that have arrived, and which Dish had their Source
  // already, not yet taken by the page (takeArrivals, takeDuplicates).
  let arrivals: Arrival[] = []
  let duplicates: Duplicate[] = []
  function takeArrivals(boardId: string): Arrival[] {
    const mine = arrivals.filter(a => a.boardId === boardId)
    arrivals = arrivals.filter(a => a.boardId !== boardId)
    return mine
  }
  function takeDuplicates(): Duplicate[] {
    const told = duplicates
    duplicates = []
    return told
  }
  function arrived(change: UnsentChange, answer: unknown) {
    if (change.kind !== 'add') return
    const dish = answer as AddedDish
    arrivals.push({ boardId: change.boardId, dish })
    if (dish.duplicateOf) duplicates.push({ boardId: change.boardId, title: dish.duplicateOf.title, columnName: dish.duplicateOf.columnName })
  }

  // A Dish added offline was dropped on arrival: what was done to it since,
  // sent after it, can't be applied either. Those go with it, unnamed, so
  // the Member is told once about the Dish and not once per change; a bulk
  // Cooking keeps the other Dishes it was about.
  function dropDependants(dishId: string) {
    for (const c of [...changes.value]) {
      if ('dishId' in c && c.dishId === dishId && c.kind !== 'add') remove(c.id)
      else if (c.kind === 'cookMany' && c.dishIds.includes(dishId)) {
        const keep = remaining(c.dishIds, dishId)
        if (keep.length === 0) remove(c.id)
        else {
          c.dishIds = keep.map(i => c.dishIds[i]!)
          c.cookingIds = keep.map(i => c.cookingIds[i]!)
          persist()
        }
      }
      else if (c.kind === 'uncookMany' && c.dishIds.includes(dishId)) {
        const keep = remaining(c.dishIds, dishId)
        if (keep.length === 0) remove(c.id)
        else {
          c.cookings = keep.map(i => c.cookings[i]!)
          c.dishIds = keep.map(i => c.dishIds[i]!)
          persist()
        }
      }
    }
  }

  function deliver(change: UnsentChange): Promise<unknown> {
    const { madeAt } = change
    switch (change.kind) {
      case 'add':
        return transport.addDishLate(change.boardId, { offline: true, id: change.dishId, placeholder: change.placeholder, ...change.noImage && { noImage: true }, ...change.title && { title: change.title }, ...change.link && { source: { link: change.link } } })
      case 'move':
        return transport.moveDish(change.dishId, { columnId: change.columnId, ...change.index !== undefined && { index: change.index } }, { ...change.cookingId && { cookingId: change.cookingId }, madeAt })
      case 'cook':
        return transport.cookDish(change.dishId, { cookingId: change.cookingId, madeAt })
      case 'cookMany':
        return transport.cookDishes(change.dishIds, { cookingIds: change.cookingIds, madeAt })
      case 'uncook':
        return transport.undoCooking(change.cookingId, change.back)
      case 'uncookMany':
        return transport.uncookDishes(change.cookings)
      case 'comment':
        return transport.writeComment(change.dishId, change.text, { id: change.commentId, madeAt })
      case 'commentEdit':
        return transport.editComment(change.commentId, change.text)
      case 'commentDelete':
        return transport.deleteComment(change.commentId)
      case 'vote':
        return change.up === null ? transport.takeBackVote(change.dishId) : transport.setVote(change.dishId, change.up, { madeAt })
      case 'title':
        return transport.editDish(change.dishId, { title: change.title })
      case 'recipe':
        return transport.editDish(change.dishId, { recipe: change.recipe })
      case 'plan':
        return transport.planDish(change.boardId, { id: change.plannedId, dishId: change.dishId, day: change.day, ...change.index !== undefined && { index: change.index } }, { madeAt })
      case 'planMove':
        return transport.movePlannedDish(change.plannedId, { day: change.day, ...change.index !== undefined && { index: change.index } }, { madeAt })
      case 'unplan':
        return transport.unplanDish(change.plannedId, { madeAt })
      case 'planCook':
        return transport.setPlannedDishCook(change.plannedId, change.cookId, { madeAt })
      case 'shopAdd':
        return transport.addShoppingItem(change.boardId, { id: change.itemId, text: change.text }, { madeAt })
      case 'shopText':
        return transport.changeShoppingItem(change.itemId, { text: change.text }, { madeAt })
      case 'shopTick':
        return transport.changeShoppingItem(change.itemId, { ticked: change.ticked }, { madeAt })
      case 'shopDelete':
        return transport.deleteShoppingItem(change.itemId, { madeAt })
      case 'shopClear':
        return transport.clearShoppingItems(change.boardId, { madeAt })
      case 'shopRestore':
        return transport.restoreShoppingItems(change.boardId, change.items.map(i => i.item.id), { madeAt })
      case 'shopDish':
        return transport.putDishOnShoppingList(change.boardId, { dishId: change.dishId, items: change.items }, { madeAt })
      case 'shopWeek':
        return transport.putWeekOnShoppingList(change.boardId, change.week, { madeAt })
      case 'shopTakeBack':
        return transport.takeBackShoppingItems(change.boardId, change.itemIds, { madeAt })
    }
  }

  // A plan dropped on arrival (its Dish archived or gone): what was done to
  // that Planned Dish since can't be applied either. Those go with it,
  // unnamed, so the Member is told once.
  function dropPlanDependants(plannedId: string) {
    for (const c of [...changes.value]) {
      if ('plannedId' in c && c.plannedId === plannedId && c.kind !== 'plan') remove(c.id)
    }
  }

  let running: Promise<SendOutcome> | null = null

  // Sends them in order, each as the request it would have been online. One
  // run at a time: a call while one runs joins it, and a change added
  // meanwhile goes out in the same run. Each is taken off the list (and the
  // device) as soon as it is answered. No answer stops the run and keeps the
  // rest. A refusal or "can't apply" (a 4xx) drops that change, remembers it
  // for the user, and goes on.
  function send(): Promise<SendOutcome> {
    running ??= run()
    return running
  }

  async function run(): Promise<SendOutcome> {
    // Always an await before anything else, so `running` is set first.
    await loaded
    let sent = 0
    let stopped: false | 'unanswered' | 'signedOut' = false
    const dropped: UnsentChange[] = []
    while (!stopped && changes.value.length > 0) {
      // Not as someone else's: nothing goes out once the device is not this
      // user's any more. (The list may have changed while that was read.)
      if (!await stillMine()) break
      const change = changes.value[0]
      if (!change) break
      underWay++
      started++
      // A transport that throws rather than rejecting fails like one that rejects.
      const step = new Promise(resolve => resolve(deliver(change)))
      inFlight = { id: change.id, done: step.then(() => {}, () => {}) }
      try {
        arrived(change, await step)
        sent++
      }
      catch (error) {
        if (signedOut(error)) stopped = 'signedOut'
        else if (unanswered(error)) stopped = 'unanswered'
        // A change to a Shopping Item another Member deleted or cleared
        // meanwhile goes quietly: the line is gone anyway (#533).
        else if (goesQuietly(change, error)) {
          // Nothing to tell.
        }
        else {
          dropped.push(change)
          if (change.kind === 'add') dropDependants(change.dishId)
          if (change.kind === 'plan') dropPlanDependants(change.plannedId)
        }
      }
      underWay--
      inFlight = null
      if (!stopped) remove(change.id)
    }
    // In the same breath as the loop's last check of the list, so a change
    // added after it starts a run of its own.
    running = null
    const ended: SendRun = { at: ++runs, sent, dropped, emptied: changes.value.length === 0 }
    if (sent + dropped.length > 0) {
      untold.push(...dropped)
      lastRun.value = ended
    }
    return stopped || ended
  }

  return {
    changes: computed(() => changes.value as readonly UnsentChange[]),
    // How many there are, stored or not: what sending goes by.
    count,
    // How many the device has stored: what the Member is told.
    keptCount,
    // Loaded from the device.
    ready: loaded,
    // The user signed out or deleted the account: what was still to be sent
    // is not, and none of it is written to the device again (#463).
    close() {
      closed = true
    },
    // Resolves once everything added or removed so far is written.
    saved: () => saving,
    add,
    remove,
    replaceVotes,
    cancel,
    has,
    send,
    mark,
    sentSince,
    lastRun,
    takeDropped,
    takeArrivals,
    takeDuplicates,
    forBoard: (boardId: string) => changes.value.filter(c => c.boardId === boardId),
    // Whether a Cooking with this id is still waiting to be sent.
    hasCooking: (cookingId: string) => changes.value.some(c =>
      ('cookingId' in c && c.cookingId === cookingId && c.kind !== 'uncook')
      || (c.kind === 'cookMany' && c.cookingIds.includes(cookingId))),
  }
}

// Whether a change dropped with `error` goes without telling the Member: one
// about Shopping Items the server no longer has (404).
function goesQuietly(change: UnsentChange, error: unknown): boolean {
  const quiet = change.kind === 'shopText' || change.kind === 'shopTick' || change.kind === 'shopDelete' || change.kind === 'shopRestore'
  return quiet && error instanceof WriteFailed && error.status === 404
}

// The positions in `dishIds` of the Dishes other than `dishId`.
const remaining = (dishIds: string[], dishId: string) => dishIds.flatMap((id, i) => id === dishId ? [] : [i])

export type UnsentChanges = ReturnType<typeof createUnsentChanges>

// Puts the Cooking on the Dish, newest first, unless it is there already (it
// may have arrived, its answer lost).
function addCooking(dish: DishView, id: string, cookedAt: string) {
  if (!dish.cookings.some(c => c.id === id)) dish.cookings.unshift({ id, cookedAt, recordedBy: null })
}

function removeCooking(dish: DishView, id: string) {
  const at = dish.cookings.findIndex(c => c.id === id)
  if (at !== -1) dish.cookings.splice(at, 1)
}

// Puts a Dish at `index` among a Column's other Dishes.
function place(dish: DishView, column: BoardView['columns'][number], index: number) {
  column.dishes.splice(Math.min(index, column.dishes.length), 0, dish)
}

// Applies the Unsent Changes of `view`'s Board to it, in order, in place, and
// answers it: what the server says, with what the user did since laid over
// it, so nothing flickers back. Applying a change twice changes nothing more
// (a Board that already shows it). A Dish that isn't on the Board (archived
// or deleted meanwhile) or a Column that isn't is skipped silently: sending
// the change will drop it and name it.
export function layOver(view: BoardView, changes: readonly UnsentChange[]): BoardView {
  const counted = countedOn(toRaw(view))
  for (const change of changes) {
    if (change.boardId !== view.id) continue
    // A Comment count only moves by one: once per change on a given Board.
    if (change.kind === 'comment' || change.kind === 'commentDelete') {
      if (counted.has(change.id)) continue
      counted.add(change.id)
    }
    apply(view, change)
  }
  return view
}

// Which Comment changes a Board object has been laid over with already.
const countedChanges = new WeakMap<object, Set<string>>()
function countedOn(view: object): Set<string> {
  let counted = countedChanges.get(view)
  if (!counted) countedChanges.set(view, counted = new Set())
  return counted
}

// The Dish a Dish added offline shows as until the server has it: the title
// typed, else the link's site; the Source as the link's address says; the
// short code its Address would have from its id, so its page opens (the
// server's own code replaces it on arrival).
export function dishOfAdd(change: Extract<UnsentChange, { kind: 'add' }>): DishView {
  return {
    id: change.dishId,
    code: change.dishId.slice(-12),
    title: change.title ?? siteOf(change.link ?? ''),
    source: change.link ? { link: change.link, kind: guessKind(change.link) } : null,
    creator: null,
    caption: null,
    playableVideo: null,
    recipe: null,
    recipeSearch: null,
    imageUrl: null,
    imageFocus: { x: 50, y: 50 },
    placeholder: change.placeholder,
    addedBy: change.adder,
    createdAt: change.madeAt,
    cookings: [],
    votes: [],
    commentCount: 0,
  }
}

function apply(view: BoardView, change: UnsentChange) {
  switch (change.kind) {
    case 'add': {
      // At the top of the Column that takes new Dishes, unless it is on the
      // Board already (the server has it, or it was laid over before).
      if (dishOnBoard(view, change.dishId)) return
      const into = columnForNewDishes(view.columns)
      if (into) into.dishes.unshift(dishOfAdd(change))
      return
    }
    case 'move': {
      const found = dishOnBoard(view, change.dishId)
      const target = view.columns.find(c => c.id === change.columnId)
      if (!found || !target) return
      const landing = landingIndex(target, found.dish.id, change.index)
      found.column.dishes.splice(found.column.dishes.indexOf(found.dish), 1)
      place(found.dish, target, landing)
      if (change.cookingId) addCooking(found.dish, change.cookingId, change.madeAt)
      return
    }
    case 'cook': {
      const found = dishOnBoard(view, change.dishId)
      const gekocht = view.columns.find(c => c.isGekocht)
      if (!found || !gekocht) return
      if (found.column !== gekocht) {
        found.column.dishes.splice(found.column.dishes.indexOf(found.dish), 1)
        place(found.dish, gekocht, 0)
      }
      addCooking(found.dish, change.cookingId, change.madeAt)
      return
    }
    case 'cookMany': {
      const gekocht = view.columns.find(c => c.isGekocht)
      if (!gekocht) return
      const found = change.dishIds.map(id => dishOnBoard(view, id))
      // Those not in the Gekocht Column go to its top, in the order sent.
      const movers = found.filter(f => f && f.column !== gekocht)
      for (const f of movers) f!.column.dishes.splice(f!.column.dishes.indexOf(f!.dish), 1)
      movers.forEach((f, i) => place(f!.dish, gekocht, i))
      found.forEach((f, i) => f && addCooking(f.dish, change.cookingIds[i]!, change.madeAt))
      return
    }
    case 'uncook': {
      uncook(view, change.dishId, change.cookingId, change.back)
      return
    }
    case 'uncookMany': {
      change.cookings.forEach((undo, i) => uncook(view, change.dishIds[i]!, undo.cookingId, undo.back))
      return
    }
    case 'title': {
      const found = dishOnBoard(view, change.dishId)
      if (found) found.dish.title = change.title
      return
    }
    case 'recipe': {
      const found = dishOnBoard(view, change.dishId)
      if (found) found.dish.recipe = recipeAfterEdit(found.dish.recipe, change.recipe)
      return
    }
    case 'vote': {
      const found = dishOnBoard(view, change.dishId)
      if (!found) return
      const others = found.dish.votes.filter(v => v.voter?.id !== change.voter.id)
      found.dish.votes = change.up === null ? others : [...others, { voter: change.voter, up: change.up, votedAt: change.madeAt }]
      return
    }
    case 'plan': {
      // On the Week Plan unless it is there already (the server has it, or it
      // was laid over before), and only while its Dish is on the Board.
      if (!dishOnBoard(view, change.dishId) || view.plannedDishes.some(p => p.id === change.plannedId)) return
      putOnDay(view.plannedDishes, { id: change.plannedId, dishId: change.dishId, day: change.day, cookId: null }, change.index)
      return
    }
    case 'planMove': {
      const planned = view.plannedDishes.find(p => p.id === change.plannedId)
      if (planned) putOnDay(view.plannedDishes, { ...planned, day: change.day }, change.index)
      return
    }
    case 'unplan': {
      takeOffPlan(view.plannedDishes, change.plannedId)
      return
    }
    case 'planCook': {
      const planned = view.plannedDishes.find(p => p.id === change.plannedId)
      if (planned) planned.cookId = change.cookId
      return
    }
    case 'shopAdd': {
      const place = Math.max(-1, ...view.shoppingItems.filter(i => i.dishId === null).map(i => i.place)) + 1
      placeItem(view.shoppingItems, { id: change.itemId, text: change.text, ticked: false, dishId: null, dishTitle: null, dishOnBoard: false, place, putOn: 1 })
      return
    }
    case 'shopText':
    case 'shopTick': {
      const item = view.shoppingItems.find(i => i.id === change.itemId)
      if (item && change.kind === 'shopText') item.text = change.text
      if (item && change.kind === 'shopTick') item.ticked = change.ticked
      return
    }
    case 'shopDelete': {
      takeOffList(view.shoppingItems, change.itemId)
      return
    }
    case 'shopClear': {
      for (const id of change.itemIds) takeOffList(view.shoppingItems, id)
      return
    }
    case 'shopRestore': {
      for (const { item, index } of [...change.items].sort((a, b) => a.index - b.index)) putBack(view.shoppingItems, { ...item }, index)
      return
    }
    case 'shopDish': {
      // Only while its Dish is on the Board: the server drops it otherwise.
      if (!dishOnBoard(view, change.dishId)) return
      const putOn = Math.max(0, ...view.shoppingItems.filter(i => i.dishId === change.dishId).map(i => i.putOn)) + 1
      for (const { id, text, line } of change.items) placeItem(view.shoppingItems, { id, text, ticked: false, dishId: change.dishId, dishTitle: change.title, dishOnBoard: true, place: line, putOn })
      return
    }
    case 'shopTakeBack': {
      for (const id of change.itemIds) takeOffList(view.shoppingItems, id)
      return
    }
    // A week shows once the server has collected its Dishes.
    case 'shopWeek':
      return
    // The card's Comment count follows the Comments written and deleted. The
    // Comments themselves are the Dish History's (dish-histories.ts).
    case 'comment':
    case 'commentDelete': {
      const found = dishOnBoard(view, change.dishId)
      if (found) found.dish.commentCount = Math.max(0, found.dish.commentCount + (change.kind === 'comment' ? 1 : -1))
    }
  }
}

// Takes the Cooking off its Dish and, with `back`, puts the Dish there.
function uncook(view: BoardView, dishId: string, cookingId: string, back?: { columnId: string, index: number }) {
  const found = dishOnBoard(view, dishId)
  if (!found) return
  removeCooking(found.dish, cookingId)
  const target = back && view.columns.find(c => c.id === back.columnId)
  if (!target) return
  found.column.dishes.splice(found.column.dishes.indexOf(found.dish), 1)
  place(found.dish, target, back.index)
}

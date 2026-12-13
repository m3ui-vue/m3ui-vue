/*
 * Internal (not exported from index.ts): drags between separate game components that share a `dragGroup`
 * (MInventoryGrid ↔ MEquipmentPanel, MInventoryGrid ↔ another MInventoryGrid). Each component keeps its own
 * press → drag handling (_useDragPress) and its own model; this module only tells the others where the item is and
 * hands it over on release:
 *
 * - every component with a group registers itself as a drop target;
 * - the source calls `dragMove()` while its item is outside itself, so the targets under the pointer can show where it
 *   would land, and `dragEnd()` on release, which asks the target under the pointer to take it;
 * - a target may give an item back (an equipped sword swapped out by the one dropped on its slot): the source says
 *   up front whether it has room for it (`canTake`), and puts it where the dragged item was.
 *
 * Module-level on purpose: the two components don't know about each other.
 */

/** The item being carried across components (an inventory item; extra fields travel along) */
export interface GameDragItem {
  id: string | number
  name?: string
  icon?: string
  image?: string
  rarity?: string
  /** Kind of item, for equipment slots' `accept` */
  type?: string
  [key: string]: unknown
}

export interface GameDropProbe {
  /** It can go there */
  ok: boolean
  /** What the target would give back (a swap) */
  displaced?: GameDragItem
}

export interface GameDropTarget {
  group: () => string | undefined
  /** The component itself, so a source never drops onto itself through the bus */
  owner: object
  /** What dropping `item` at the viewport point would do, or null when the point isn't over this target */
  probe: (x: number, y: number, item: GameDragItem) => GameDropProbe | null
  /** Shows (or with a null item, clears) where the carried item would land */
  hover: (x: number, y: number, item: GameDragItem | null) => void
  /** Takes the item (after a successful probe) */
  accept: (x: number, y: number, item: GameDragItem) => void
}

const targets = new Set<GameDropTarget>()

/** Adds a drop target; returns the function that removes it */
export function registerDropTarget(t: GameDropTarget): () => void {
  targets.add(t)
  return () => { targets.delete(t) }
}

function others(group: string, owner: object) {
  return [...targets].filter((t) => t.owner !== owner && t.group() === group)
}

/** The carried item is at the viewport point (outside its source) */
export function dragMove(group: string, owner: object, item: GameDragItem, x: number, y: number) {
  for (const t of others(group, owner)) t.hover(x, y, item)
}

/** The drag left every target or was cancelled */
export function dragClear(group: string, owner: object) {
  for (const t of others(group, owner)) t.hover(0, 0, null)
}

/**
 * Released at the viewport point: the target under it takes the item if it can and the source can take back what it
 * gives in exchange. Returns `{ displaced }` when handed over (the source then removes the item and puts `displaced`,
 * if any, in its place), or null when nothing took it.
 */
export function dragEnd(
  group: string,
  owner: object,
  item: GameDragItem,
  x: number,
  y: number,
  canTake: (displaced: GameDragItem) => boolean = () => false,
): { displaced?: GameDragItem } | null {
  const list = others(group, owner)
  let done: { displaced?: GameDragItem } | null = null
  for (const t of list) {
    const p = t.probe(x, y, item)
    if (!p) continue
    if (p.ok && (!p.displaced || canTake(p.displaced))) {
      t.accept(x, y, item)
      done = { displaced: p.displaced }
    }
    break
  }
  for (const t of list) t.hover(0, 0, null)
  return done
}

/** For tests */
export function __resetDragBus() {
  targets.clear()
}

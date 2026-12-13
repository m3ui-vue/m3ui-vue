/*
 * The rules of MInventoryGrid, as pure functions (testable without mounting): where an item sits, what dropping it
 * on a slot does (move, swap, stack or nothing) and the resulting item list.
 *
 * Slots are numbered row by row from the top-start corner (`row * cols + col`). An item `w` cells wide and `h` tall
 * sits with its top-start cell on `slot`.
 */

export interface InventoryItem {
  /** What the item is: two stacks with the same id merge when one is dropped on the other */
  id: string | number
  /** Index of its top-start cell, row by row */
  slot: number
  /** How many there are in this stack (1 when unset) */
  quantity?: number
  /** Name, for the tooltip and screen readers (the id when unset) */
  name?: string
  /** Material Symbol name */
  icon?: string
  /** Image URL (instead of an icon) */
  image?: string
  /** Rarity: `common`, `uncommon`, `rare`, `epic`, `legendary`, an M3 role or any CSS color */
  rarity?: string
  /** Width in cells (1 when unset) */
  w?: number
  /** Height in cells (1 when unset) */
  h?: number
  /** Largest stack of this item (the grid's `maxStack` when unset); 1 never stacks */
  maxStack?: number
  [key: string]: unknown
}

export type InventoryDropKind = 'move' | 'swap' | 'stack'

export interface InventoryDrop<T extends InventoryItem = InventoryItem> {
  kind: InventoryDropKind
  /** The item list after the drop */
  items: T[]
  /** The item that was on the target (swap, stack) */
  other?: T
}

export interface InventoryRules<T extends InventoryItem = InventoryItem> {
  rows: number
  cols: number
  maxStack: number
  accept?: (item: T, slot: number) => boolean
}

import { resolveColor } from './_gameMotion'

export const itemW = (it: InventoryItem) => Math.max(1, Math.floor(it.w ?? 1))
export const itemH = (it: InventoryItem) => Math.max(1, Math.floor(it.h ?? 1))
export const itemQty = (it: InventoryItem) => Math.max(1, Math.floor(it.quantity ?? 1))
export const stackLimit = (it: InventoryItem, maxStack: number) => Math.max(1, Math.floor(it.maxStack ?? maxStack))

/** Every slot `item` covers if its top-start cell were `slot`, or null when it would stick out of the grid */
export function cellsAt(item: InventoryItem, slot: number, rows: number, cols: number): number[] | null {
  const r = Math.floor(slot / cols)
  const c = slot % cols
  const w = itemW(item)
  const h = itemH(item)
  if (slot < 0 || r + h > rows || c + w > cols) return null
  const out: number[] = []
  for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) out.push(y * cols + x)
  return out
}

/** Slot → index in `items` of the item covering it */
export function occupancy(items: InventoryItem[], rows: number, cols: number): Map<number, number> {
  const map = new Map<number, number>()
  items.forEach((it, i) => cellsAt(it, it.slot, rows, cols)?.forEach((s) => map.set(s, i)))
  return map
}

/**
 * What dropping `items[index]` with its top-start cell on `slot` does, and the list after it; null when it can't go
 * there (outside the grid, over several items, refused by `accept`, or a swap the other item doesn't fit back from).
 * Stacking merges into a same-id stack sitting on exactly that slot, up to the stack limit; what doesn't fit stays
 * behind. Dropping it where it already is returns null too.
 */
export function resolveDrop<T extends InventoryItem>(items: T[], index: number, slot: number, rules: InventoryRules<T>): InventoryDrop<T> | null {
  const { rows, cols, maxStack, accept } = rules
  const item = items[index]
  if (!item || slot === item.slot) return null
  const cells = cellsAt(item, slot, rows, cols)
  if (!cells) return null
  const hit = new Set<number>()
  const occ = occupancy(items, rows, cols)
  for (const c of cells) {
    const o = occ.get(c)
    if (o !== undefined && o !== index) hit.add(o)
  }
  if (hit.size > 1) return null

  if (hit.size === 0) {
    if (accept && !accept(item, slot)) return null
    return { kind: 'move', items: items.map((it, i) => (i === index ? { ...it, slot } : it)) }
  }

  const oi = [...hit][0]!
  const other = items[oi]!
  // Same item on that very slot, with room left: stack onto it
  const limit = stackLimit(other, maxStack)
  if (other.id === item.id && other.slot === slot && limit > 1 && itemQty(other) < limit) {
    const moved = Math.min(itemQty(item), limit - itemQty(other))
    const rest = itemQty(item) - moved
    const next: T[] = []
    items.forEach((it, i) => {
      if (i === oi) next.push({ ...it, quantity: itemQty(it) + moved })
      else if (i === index) { if (rest > 0) next.push({ ...it, quantity: rest }) }
      else next.push(it)
    })
    return { kind: 'stack', items: next, other }
  }

  // Swap: the other item goes where this one was, and must fit there without touching anything else
  if (accept && (!accept(item, slot) || !accept(other, item.slot))) return null
  const back = cellsAt(other, item.slot, rows, cols)
  if (!back) return null
  const taken = new Set(cells)
  for (const c of back) {
    const o = occ.get(c)
    if (taken.has(c) || (o !== undefined && o !== index && o !== oi)) return null
  }
  return {
    kind: 'swap',
    other,
    items: items.map((it, i) => (i === index ? { ...it, slot } : i === oi ? { ...it, slot: item.slot } : it)),
  }
}

/** Named rarities, in the colors games have settled on (public as `INVENTORY_RARITY_COLORS`, to color the rest of an app's UI the same) */
export const RARITY_COLORS: Record<string, string> = {
  common: '#9e9e9e',
  uncommon: '#43a047',
  rare: '#1e88e5',
  epic: '#8e24aa',
  legendary: '#fb8c00',
}

/** An item's rarity as a CSS color (named rarity, M3 role or CSS color), or null */
export function rarityColor(it: { rarity?: string }): string | null {
  if (!it.rarity) return null
  return RARITY_COLORS[it.rarity] ?? resolveColor(it.rarity)?.fill ?? null
}

/** The face of an item tile: its rarity's ring and glow (or a plain outline), lifted to elevation 4 while dragged */
export function itemFaceStyle(it: { rarity?: string }, lifted: boolean) {
  const c = rarityColor(it)
  // Lifted: elevation level 4, M3's dragged elevation
  const lift = lifted ? ', var(--shadow-elevation-4)' : ''
  return c
    ? {
        background: `linear-gradient(to top, color-mix(in srgb, ${c} 30%, transparent), transparent 75%), var(--color-surface-container-highest)`,
        boxShadow: `inset 0 0 0 2px ${c}${lift}`,
      }
    : { background: 'var(--color-surface-container-highest)', boxShadow: `inset 0 0 0 1px var(--color-outline-variant)${lift}` }
}

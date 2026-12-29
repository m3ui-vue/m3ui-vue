// MTreemap's geometry: the squarified layout (Bruls, Huizing & van Wijk), nested groups with a header, the zoom
// between two views and the nearest tile in a direction.
import type { HierarchyItem } from './chartHierarchy'

export interface Box { x: number; y: number; w: number; h: number }

export interface TreemapTile<T = unknown> extends Box {
  key: string
  item: HierarchyItem<T>
  /** 1 for the current node's children */
  level: number
  /** Its children are drawn inside */
  group: boolean
  /** Height of the group's header, 0 when it doesn't fit */
  header: number
}

/** Splits `box` among `values` (largest first reads best) keeping the rectangles close to squares */
export function squarify(values: readonly number[], box: Box): Box[] {
  const out: Box[] = []
  const total = values.reduce((s, v) => s + v, 0)
  if (!(total > 0) || box.w <= 0 || box.h <= 0) return values.map(() => ({ x: box.x, y: box.y, w: 0, h: 0 }))
  const scale = (box.w * box.h) / total
  let { x, y, w, h } = box
  let i = 0
  while (i < values.length) {
    const side = Math.min(w, h)
    let sum = 0
    let lo = Infinity
    let hi = 0
    let worst = Infinity
    let end = i
    // Adds to the row while its worst aspect ratio improves
    while (end < values.length) {
      const a = values[end]! * scale
      const s = sum + a
      const l = Math.min(lo, a)
      const m = Math.max(hi, a)
      const ratio = l > 0 ? Math.max((side * side * m) / (s * s), (s * s) / (side * side * l)) : Infinity
      if (end > i && ratio > worst) break
      sum = s
      lo = l
      hi = m
      worst = ratio
      end++
    }
    const thick = side > 0 ? sum / side : 0
    let at = w >= h ? y : x
    for (; i < end; i++) {
      const len = thick > 0 ? (values[i]! * scale) / thick : 0
      out.push(w >= h ? { x, y: at, w: thick, h: len } : { x: at, y, w: len, h: thick })
      at += len
    }
    if (w >= h) {
      x += thick
      w = Math.max(0, w - thick)
    } else {
      y += thick
      h = Math.max(0, h - thick)
    }
  }
  return out
}

export interface TreemapOptions {
  /** Levels drawn at once */
  depth: number
  /** Space between tiles, px */
  gap: number
  /** Space between a group's edge and its tiles, px */
  padding: number
  /** Height of a group's header, px; 0 for none */
  header: number
}

/** Tiles of `root`'s descendants filling `width` × `height`, parents before their children */
export function treemapLayout<T>(root: HierarchyItem<T>, width: number, height: number, o: TreemapOptions): TreemapTile<T>[] {
  const out: TreemapTile<T>[] = []
  function place(parent: HierarchyItem<T>, box: Box, level: number) {
    const rects = squarify(parent.children.map((c) => c.value), { x: box.x, y: box.y, w: box.w + o.gap, h: box.h + o.gap })
    parent.children.forEach((item, i) => {
      const r = rects[i]!
      const w = r.w - o.gap
      const h = r.h - o.gap
      // Too small to see or to hit
      if (w < 1 || h < 1) return
      const tile: TreemapTile<T> = { key: item.key, item, level, group: false, header: 0, x: r.x, y: r.y, w, h }
      out.push(tile)
      if (level >= o.depth || !item.children.length) return
      const header = o.header > 0 && h >= o.header + 24 && w >= 40 ? o.header : 0
      const top = header || o.padding
      const inner = { x: r.x + o.padding, y: r.y + top, w: w - 2 * o.padding, h: h - top - o.padding }
      // No room for tiles inside: the group is one tile, and its children wait for the zoom
      if (inner.w < 16 || inner.h < 16) return
      tile.group = true
      tile.header = header
      place(item, inner, level + 1)
    })
  }
  if (width > 0 && height > 0) place(root, { x: 0, y: 0, w: width, h: height }, 1)
  return out
}

/** `r` carried along when the box `from` becomes the box `to` */
export function mapBox(r: Box, from: Box, to: Box): Box {
  const sx = to.w / (from.w || 1)
  const sy = to.h / (from.h || 1)
  return { x: to.x + (r.x - from.x) * sx, y: to.y + (r.y - from.y) * sy, w: r.w * sx, h: r.h * sy }
}

/** What stands for a tile when moving by arrows: a group is its header (the rest of it is its children) */
function handle(t: TreemapTile<unknown>): Box {
  return t.group ? { x: t.x, y: t.y, w: t.w, h: Math.max(1, t.header) } : t
}

/** The nearest tile in a direction: the closest edge, preferring tiles that line up with the current one */
export function nearestTile<T>(tiles: readonly TreemapTile<T>[], from: TreemapTile<T>, dir: 'left' | 'right' | 'up' | 'down'): TreemapTile<T> | undefined {
  const a = handle(from)
  const horizontal = dir === 'left' || dir === 'right'
  let best: TreemapTile<T> | undefined
  let bestScore = Infinity
  for (const tile of tiles) {
    if (tile.key === from.key) continue
    const b = handle(tile)
    const ahead =
      dir === 'right' ? b.x - (a.x + a.w) : dir === 'left' ? a.x - (b.x + b.w) : dir === 'down' ? b.y - (a.y + a.h) : a.y - (b.y + b.h)
    // Half a pixel of rounding still counts as next to it
    if (ahead < -0.5) continue
    const [a0, a1, b0, b1] = horizontal ? [a.y, a.y + a.h, b.y, b.y + b.h] : [a.x, a.x + a.w, b.x, b.x + b.w]
    const apart = Math.max(0, b0 - a1, a0 - b1)
    const offset = Math.abs((b0 + b1) / 2 - (a0 + a1) / 2)
    const score = Math.max(0, ahead) + apart * 4 + offset * 0.05
    if (score < bestScore) {
      best = tile
      bestScore = score
    }
  }
  return best
}

const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/

/** About how wide `text` is at `size` px, medium weight; East Asian characters take a full em */
export function textWidth(text: string, size: number): number {
  let ems = 0
  for (const c of text) ems += WIDE.test(c) ? 1 : 0.58
  return Math.ceil(ems * size)
}

/** Lines `text` takes wrapped at `width`, or 0 when a word doesn't fit in it */
export function wrapLines(text: string, width: number, size: number): number {
  if (!text.trim() || width <= 0) return 0
  let lines = 1
  let used = 0
  const space = size * 0.3
  for (const word of text.trim().split(/\s+/)) {
    // East Asian text wraps between any two characters
    const parts = WIDE.test(word) ? [...word] : [word]
    parts.forEach((part, i) => {
      const w = textWidth(part, size)
      if (w > width) lines = Infinity
      const lead = used > 0 && i === 0 ? space : 0
      if (used + lead + w > width) {
        lines++
        used = w
      } else used += lead + w
    })
  }
  return Number.isFinite(lines) ? lines : 0
}

/** The type styles a tile's label may take, largest first */
export const TILE_TYPE = [
  { name: 'title', size: 16, line: 24 },
  { name: 'large', size: 14, line: 20 },
  { name: 'medium', size: 12, line: 16 },
  { name: 'small', size: 11, line: 16 },
] as const
export type TileType = (typeof TILE_TYPE)[number]['name']

export interface TileLabel {
  type: TileType
  /** Lines the label may take */
  lines: number
  /** The value fits under it */
  value: boolean
}

/**
 * How a tile shows its label: the largest type that fits whole, with the value under it when there's room. With
 * `truncate` a label that doesn't fit is cut on one line; otherwise it's null, and the tile goes without
 */
export function fitTile(label: string, value: string, w: number, h: number, truncate = false): TileLabel | null {
  const iw = w - 12
  const ih = h - 8
  for (const t of TILE_TYPE) {
    // Large type is for large tiles, not for any tile with a short name
    if (t.name === 'title' && (w < 140 || h < 88)) continue
    if (t.name === 'large' && (w < 88 || h < 56)) continue
    const lines = wrapLines(label, iw, t.size)
    if (!lines || lines * t.line > ih) continue
    return { type: t.name, lines, value: !!value && lines * t.line + 16 <= ih && textWidth(value, 12) <= iw }
  }
  if (truncate && iw >= 24 && ih >= 16) return { type: 'small', lines: 1, value: ih >= 32 && !!value && textWidth(value, 12) <= iw }
  return null
}

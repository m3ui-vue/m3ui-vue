import { computed, ref } from 'vue'

/**
 * Internal: the row engine shared by the virtualized components (`MVirtualList`, `MVirtualGrid`). Rows are laid
 * out end to end along the scroll axis, each with a measured size (by key) or the estimate until it's measured,
 * plus a gap after each one. The pure helpers below are what the composable is built from, testable on their own.
 */

export type VirtualAlign = 'start' | 'center' | 'end' | 'auto'

/** `offsets[i]` = where row `i` starts; `offsets[n]` = the total (every row's size plus a gap after it) */
export function buildOffsets(n: number, sizeOf: (i: number) => number, gap: number): Float64Array {
  const out = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) out[i + 1] = out[i]! + sizeOf(i) + gap
  return out
}

/** The first row whose end is past `y` (`n` when `y` is past them all) */
export function indexAt(offsets: Float64Array, n: number, y: number): number {
  let lo = 0, hi = n
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (offsets[mid + 1]! <= y) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Rows to render for a view of `viewport` px starting at `y`, with `overscan` more beyond each edge; `end` is exclusive */
export function visibleRange(offsets: Float64Array, n: number, y: number, viewport: number, overscan: number) {
  const start = Math.max(0, indexAt(offsets, n, y) - overscan)
  const end = Math.min(n, indexAt(offsets, n, y + viewport) + 1 + overscan)
  return { start, end }
}

/**
 * Where to scroll so the span `top`–`bottom` is in a view of `view` px now scrolled to `scroll`: at its start, center
 * or end, or just enough (`auto`, `null` when it's already in view). Not clamped.
 */
export function alignScroll(top: number, bottom: number, align: VirtualAlign, scroll: number, view: number): number | null {
  if (align === 'center') return (top + bottom) / 2 - view / 2
  if (align === 'end') return bottom - view
  if (align === 'auto') {
    if (top >= scroll && bottom <= scroll + view) return null
    return top < scroll ? top : bottom - view
  }
  return top
}

export interface VirtualRangeOptions {
  /** How many rows */
  count: () => number
  /** Row `i`'s key, which its measured size is kept under */
  keyOf: (i: number) => string | number
  /** A row's size until it's measured */
  estimate: () => number
  /** Space after each row */
  gap: () => number
  /** Rows rendered beyond each edge of the view */
  overscan: () => number
  /** How far the view is scrolled past the first row's start (negative before it) */
  offset: () => number
  /** The view's size; 0 (not measured yet, or on the server) stands for 600px */
  viewport: () => number
}

export function useVirtualRange(o: VirtualRangeOptions) {
  // Measured sizes by key; `version` makes the offsets recompute when one changes
  const sizes = new Map<string | number, number>()
  const version = ref(0)

  const offsets = computed(() => {
    void version.value
    return buildOffsets(o.count(), (i) => sizes.get(o.keyOf(i)) ?? o.estimate(), o.gap())
  })
  const range = computed(() => visibleRange(offsets.value, o.count(), Math.max(0, o.offset()), o.viewport() || 600, o.overscan()))

  /** Records a row's measured size; true when it changed (call `invalidate()` once after a batch) */
  function setSize(key: string | number, size: number) {
    if (size > 0 && sizes.get(key) !== size) {
      sizes.set(key, size)
      return true
    }
    return false
  }
  function invalidate() { version.value++ }
  /** Drops the sizes kept for rows that are gone for good (a log's trimmed lines), so a long stream doesn't keep them all */
  function forget(keys: Iterable<string | number>) {
    for (const k of keys) sizes.delete(k)
  }
  /** Forgets every measured size (a new width can rewrap every row) */
  function reset() {
    sizes.clear()
    version.value++
  }

  /**
   * The scroll position that brings row `i` into a view of `view` px scrolled to `scroll`, where the rows start
   * `base` px into the scroller; `null` when `align` is `auto` and it's already in view
   */
  function scrollTarget(i: number, align: VirtualAlign, scroll: number, view: number, base = 0): number | null {
    const top = base + (offsets.value[i] ?? 0)
    const bottom = base + (offsets.value[i + 1] ?? top)
    const to = alignScroll(top, bottom, align, scroll, view)
    return to === null ? null : Math.max(0, to)
  }

  return {
    offsets,
    range,
    indexAt: (y: number) => indexAt(offsets.value, o.count(), y),
    setSize,
    invalidate,
    forget,
    reset,
    scrollTarget,
  }
}

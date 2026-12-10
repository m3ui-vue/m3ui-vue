/*
 * Internal (not exported from index.ts): how many items of a row (or column) fit before the rest go into an
 * overflow menu. A port of androidx `OverflowMeasurePolicy` (AppBarDsl.kt), behind `AppBarRow`/`AppBarColumn`,
 * and so behind MAppBarRow / MAppBarColumn and any other bar that collapses its extra items into a ⋮ menu.
 *
 * The overflow indicator's room is reserved first; items then take the rest in order until one doesn't fit. The
 * last item may also use the indicator's room, since with every item shown there's no indicator. `maxItemCount`
 * caps the items shown: with more items than that, at most `maxItemCount - 1` show, the last place going to the
 * indicator.
 */
export function overflowFit(sizes: number[], available: number, indicator: number, maxItemCount = Infinity): number {
  let remaining = Math.max(0, available - indicator)
  let visible = 0
  for (let i = 0; i < sizes.length; i++) {
    const last = i === sizes.length - 1
    if (!last && i === maxItemCount - 1) break
    const size = sizes[i]!
    if (size <= remaining || (last && size <= remaining + indicator)) {
      visible++
      remaining = Math.max(0, remaining - size)
    } else break
  }
  return visible
}

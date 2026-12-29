// MHeatmap's data: a matrix, or a list of points put in one, and the totals of its rows and columns.

export type HeatmapCategory = string | number

export interface HeatmapGrid<T> {
  xs: HeatmapCategory[]
  ys: HeatmapCategory[]
  /** `values[row][column]`; null where there's none */
  values: (number | null)[][]
  /** The point behind each cell, when the data was a list */
  points: (T | undefined)[][] | null
}

const clean = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Categories in order of appearance; numbers in ascending order */
function categories(values: HeatmapCategory[]): HeatmapCategory[] {
  const out = [...new Set(values)]
  return out.every((v) => typeof v === 'number') ? (out as number[]).sort((a, b) => a - b) : out
}

export function heatmapGrid<T extends { x: HeatmapCategory; y: HeatmapCategory; value?: number | null }>(
  data: readonly (readonly (number | null | undefined)[])[] | readonly T[] | null | undefined,
  xs?: readonly HeatmapCategory[],
  ys?: readonly HeatmapCategory[],
): HeatmapGrid<T> {
  const list = data ?? []
  if (!list.length || Array.isArray(list[0])) {
    const rows = list as readonly (readonly (number | null | undefined)[])[]
    let width = 0
    for (const row of rows) width = Math.max(width, row.length)
    const cols = xs ? [...xs] : Array.from({ length: width }, (_, i) => i + 1)
    const names = ys ? [...ys] : rows.map((_, i) => i + 1)
    return { xs: cols, ys: names, values: names.map((_, r) => cols.map((_, c) => clean(rows[r]?.[c]))), points: null }
  }
  const points = list as readonly T[]
  const cols = xs ? [...xs] : categories(points.map((p) => p.x))
  const names = ys ? [...ys] : categories(points.map((p) => p.y))
  const col = new Map(cols.map((v, i) => [v, i]))
  const row = new Map(names.map((v, i) => [v, i]))
  const values = names.map(() => cols.map((): number | null => null))
  const at = names.map(() => cols.map((): T | undefined => undefined))
  for (const p of points) {
    const r = row.get(p.y)
    const c = col.get(p.x)
    // A category left out of `xs` or `ys` isn't drawn
    if (r === undefined || c === undefined) continue
    values[r]![c] = clean(p.value)
    at[r]![c] = p
  }
  return { xs: cols, ys: names, values, points: at }
}

export interface HeatmapTotals { rows: (number | null)[]; columns: (number | null)[]; all: number | null }

/** Sum or mean of each row, each column and everything; missing cells don't count, and all missing is null */
export function heatmapTotals(values: readonly (readonly (number | null)[])[], columns: number, by: 'sum' | 'mean'): HeatmapTotals {
  const reduce = (sum: number, n: number) => (n ? (by === 'mean' ? sum / n : sum) : null)
  const cs = new Array<number>(columns).fill(0)
  const cn = new Array<number>(columns).fill(0)
  let total = 0
  let count = 0
  const rows = values.map((row) => {
    let sum = 0
    let n = 0
    row.forEach((v, c) => {
      if (v === null) return
      sum += v
      n++
      cs[c]! += v
      cn[c]!++
    })
    total += sum
    count += n
    return reduce(sum, n)
  })
  return { rows, columns: cs.map((s, c) => reduce(s, cn[c]!)), all: reduce(total, count) }
}

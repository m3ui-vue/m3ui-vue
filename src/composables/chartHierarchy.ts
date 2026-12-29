// The hierarchy behind MTreemap and MSunburst: sums, paths, the values parents don't bring, and the small items
// grouped into "Other". Plain functions over plain data, so the numbers can be tested without drawing anything.

/** One node of the data. Leaves bring a `value`; a parent's is the sum of its children's when it has none */
export interface HierarchyNode {
  /** Identifies the node in `v-model` and the events; without one it's the path of labels ("Europe/Spain") */
  id?: string | number
  label: string
  /** Its size. A parent's value over the sum of its children's shows the difference as "Unlisted" */
  value?: number
  /** What `color-by="metric"` colors by (a change, a score); a parent's defaults to its children's weighted average */
  metric?: number
  /** An M3 role or any CSS color, for the node and everything under it */
  color?: string
  children?: HierarchyNode[]
}

/** A node as the slots and events of MTreemap and MSunburst get it */
export interface HierarchyEntry<T = HierarchyNode> {
  /** The node's id, or its path of labels; null for the whole */
  id: string | number | null
  label: string
  value: number
  metric: number | undefined
  /** 1 for the first level, 0 for the whole */
  depth: number
  /** Fraction of its parent, 0 to 1 */
  share: number
  /** Fraction of the whole, 0 to 1 */
  totalShare: number
  /** From the first level down to the node itself */
  path: { id: string | number; label: string }[]
  /** The node in your data; undefined for "Other", "Unlisted" and the root of an array */
  node: T | undefined
  /** `other` groups the small ones, `rest` is the part of a parent's value its children don't add up to */
  kind: 'node' | 'other' | 'rest'
  /** The nodes grouped in an "Other" */
  grouped: T[]
  hasChildren: boolean
}

/** A built node (internal: the entries above are what leaves the components) */
export interface HierarchyItem<T = HierarchyNode> {
  /** Unique in the tree; '' for the root */
  key: string
  id: string | number | null
  label: string
  value: number
  metric: number | undefined
  /** Its own color or the nearest ancestor's */
  color: string | undefined
  depth: number
  /** Position of its first-level ancestor in the data, which picks its series color */
  branch: number
  parent: HierarchyItem<T> | null
  children: HierarchyItem<T>[]
  node: T | undefined
  kind: 'node' | 'other' | 'rest'
}

export interface HierarchyOptions {
  /** Children under this fraction of their parent go into "Other" (when there are at least two, and bigger ones stay) */
  minShare?: number
  /** At most this many children per node, "Other" included */
  maxItems?: number
  /** Largest first; false keeps the data's order. "Other" and "Unlisted" always go last */
  sort?: boolean
  otherLabel?: string
  restLabel?: string
  rootLabel?: string
}

export interface Hierarchy<T = HierarchyNode> {
  root: HierarchyItem<T>
  byKey: Map<string, HierarchyItem<T>>
}

const amount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

/** Builds the tree of `data`: a root node, or an array of first-level nodes. Nodes worth nothing are left out */
export function buildHierarchy<T extends HierarchyNode>(data: T | readonly T[] | null | undefined, options: HierarchyOptions = {}): Hierarchy<T> {
  const { minShare = 0, maxItems = Infinity, sort = true, otherLabel = 'Other', restLabel = 'Unlisted', rootLabel = '' } = options
  const byKey = new Map<string, HierarchyItem<T>>()
  const list = Array.isArray(data) ? (data as T[]) : null
  const top = list ? undefined : (data as T | null | undefined) ?? undefined

  /** A key nothing else has: two siblings with the same label and no id still are two nodes */
  function claim(wanted: string) {
    let key = wanted
    for (let n = 2; byKey.has(key); n++) key = `${wanted}~${n}`
    return key
  }

  function create(node: T | undefined, parent: HierarchyItem<T> | null, branch: number, kind: HierarchyItem['kind'], label: string, suffix = label): HierarchyItem<T> {
    const key = !parent ? '' : claim(node?.id != null ? String(node.id) : parent.key ? `${parent.key}/${suffix}` : suffix)
    const item: HierarchyItem<T> = {
      key,
      id: !parent ? null : (node?.id ?? key),
      label,
      value: 0,
      metric: Number.isFinite(node?.metric) ? node!.metric : undefined,
      color: node?.color ?? parent?.color,
      depth: parent ? parent.depth + 1 : 0,
      branch,
      parent,
      children: [],
      node,
      kind,
    }
    byKey.set(key, item)
    return item
  }

  function drop(item: HierarchyItem<T>) {
    byKey.delete(item.key)
    item.children.forEach(drop)
  }

  function deepen(item: HierarchyItem<T>) {
    item.depth++
    item.children.forEach(deepen)
  }

  function fill(item: HierarchyItem<T>, nodes: readonly HierarchyNode[] | undefined, own: number) {
    let sum = 0
    nodes?.forEach((n, i) => {
      if (!n) return
      const child = create(n as T, item, item.parent ? item.branch : i, 'node', n.label)
      fill(child, n.children, amount(n.value))
      if (child.value <= 0) return drop(child)
      item.children.push(child)
      sum += child.value
    })
    if (sort) item.children.sort((a, b) => b.value - a.value)
    item.value = Math.max(own, sum)
    if (item.children.length) {
      group(item)
      // Floating point sums (0.1 + 0.2) aren't a missing part
      if (own - sum > own * 1e-9) {
        const rest = create(undefined, item, item.parent ? item.branch : item.children.length, 'rest', restLabel, '…rest')
        rest.value = own - sum
        item.children.push(rest)
      }
      if (item.metric === undefined) item.metric = average(item.children)
    }
  }

  function group(item: HierarchyItem<T>) {
    const kids = item.children
    const ranked = [...kids].sort((a, b) => b.value - a.value)
    let keep = ranked.findIndex((c) => c.value < minShare * item.value)
    if (keep < 0) keep = ranked.length
    if (ranked.length > maxItems) keep = Math.min(keep, Math.max(1, Math.floor(maxItems) - 1))
    // Nothing stands out (a thousand equal items): grouping would hide everything. A single one stays as it is
    if (keep === 0 || ranked.length - keep < 2) return
    const small = new Set(ranked.slice(keep))
    const other = create(undefined, item, item.parent ? item.branch : kids.length, 'other', otherLabel, '…other')
    other.children = kids.filter((c) => small.has(c))
    other.children.forEach((c) => {
      c.parent = other
      deepen(c)
    })
    other.value = other.children.reduce((s, c) => s + c.value, 0)
    other.metric = average(other.children)
    item.children = [...kids.filter((c) => !small.has(c)), other]
  }

  const root = create(top, null, 0, 'node', top?.label ?? rootLabel)
  fill(root, list ?? top?.children, amount(top?.value))
  // A lone node with no children is drawn as its own only child rather than as nothing
  if (top && !root.children.length && root.value > 0) {
    const only = create({ ...top, id: undefined }, root, 0, 'node', top.label)
    only.id = top.id ?? only.key
    only.node = top
    only.value = root.value
    root.children = [only]
  }
  return { root, byKey }
}

function average(items: HierarchyItem<any>[]): number | undefined {
  let weight = 0
  let sum = 0
  for (const c of items) {
    if (c.metric === undefined) continue
    weight += c.value
    sum += c.metric * c.value
  }
  return weight > 0 ? sum / weight : undefined
}

/** From the first level down to `item` (without the root) */
export function hierarchyPath<T>(item: HierarchyItem<T>): HierarchyItem<T>[] {
  const out: HierarchyItem<T>[] = []
  for (let i: HierarchyItem<T> | null = item; i?.parent; i = i.parent) out.unshift(i)
  return out
}

/** Whether `item` is `ancestor` or sits somewhere under it */
export function isWithin<T>(item: HierarchyItem<T> | null | undefined, ancestorKey: string): boolean {
  for (let i = item ?? null; i; i = i.parent) if (i.key === ancestorKey) return true
  return false
}

/** Levels under `item` (0 for a leaf) */
export function hierarchyHeight<T>(item: HierarchyItem<T>): number {
  let h = 0
  for (const c of item.children) h = Math.max(h, 1 + hierarchyHeight(c))
  return h
}

export function toEntry<T>(item: HierarchyItem<T>): HierarchyEntry<T> {
  let root = item
  while (root.parent) root = root.parent
  return {
    id: item.id,
    label: item.label,
    value: item.value,
    metric: item.metric,
    depth: item.depth,
    share: item.parent ? item.value / item.parent.value : 1,
    totalShare: root.value > 0 ? item.value / root.value : 0,
    path: hierarchyPath(item).map((i) => ({ id: i.id!, label: i.label })),
    node: item.node,
    kind: item.kind,
    grouped: item.kind === 'other' ? item.children.map((c) => c.node!).filter(Boolean) : [],
    hasChildren: item.children.length > 0,
  }
}

/**
 * How the view changed between two roots, for the zoom: which mark the camera goes into (`in`, taken from the old
 * view) or comes out of (`out`, from the new one). When that node isn't drawn (deeper than the levels shown) its
 * nearest drawn ancestor stands in; `none` when neither root holds the other
 */
export function zoomPivot<T, M>(
  prev: HierarchyItem<T> | undefined,
  next: HierarchyItem<T>,
  prevMarks: ReadonlyMap<string, M>,
  nextMarks: ReadonlyMap<string, M>,
): { dir: 'in' | 'out' | 'none'; mark?: M } {
  if (!prev || prev.key === next.key) return { dir: 'none' }
  const into = isWithin(next, prev.key)
  if (!into && !isWithin(prev, next.key)) return { dir: 'none' }
  const marks = into ? prevMarks : nextMarks
  const stop = into ? prev.key : next.key
  for (let i: HierarchyItem<T> | null = into ? next : prev; i && i.key !== stop; i = i.parent) {
    const mark = marks.get(i.key)
    if (mark) return { dir: into ? 'in' : 'out', mark }
  }
  return { dir: 'none' }
}

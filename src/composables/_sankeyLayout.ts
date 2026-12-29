/**
 * MSankey's layout, as pure functions: nodes in columns by their depth, ordered and moved to reduce crossings, links
 * stacked on their ends. It works along two axes, `main` (the way things flow) and `cross`; the component turns them
 * into x/y or y/x. Links that would go backwards (part of a cycle, or to a column that isn't further on) are kept as
 * loops routed past the end of the cross axis, so a cycle never hangs the layout.
 */

export interface SankeyNode {
  id: string | number
  /** Defaults to the id */
  label?: string
  /** An M3 color role or any CSS color; by default the next one of `colors` */
  color?: string
  /** Put it in this column (0 is the first) instead of the one its links give */
  column?: number
}

export interface SankeyLink {
  /** The id of the node it leaves */
  source: string | number
  /** The id of the node it enters */
  target: string | number
  value: number
  /** Its own color, over `linkColor` */
  color?: string
  /** What flows, for the tooltip */
  label?: string
}

export type SankeyAlign = 'justify' | 'start' | 'end' | 'center'

export interface SankeyLayoutNode {
  key: string
  node: SankeyNode
  index: number
  column: number
  /** The larger of what comes in and what goes out */
  value: number
  in: number
  out: number
  /** Extent along the flow */
  m0: number
  m1: number
  /** Extent across it */
  c0: number
  c1: number
  inLinks: SankeyLayoutLink[]
  outLinks: SankeyLayoutLink[]
}

export interface SankeyLayoutLink {
  key: string
  link: SankeyLink
  index: number
  source: SankeyLayoutNode
  target: SankeyLayoutNode
  value: number
  width: number
  /** Center on the source's side, across the flow */
  s: number
  /** Center on the target's side */
  t: number
  /** Goes back or stays in its column: drawn as a loop */
  back: boolean
  /** Loops: the center of the lane they return by, and how far past each node they turn */
  lane: number
  sOut: number
  tOut: number
}

export interface SankeyLayout {
  nodes: SankeyLayoutNode[]
  links: SankeyLayoutLink[]
  /** Nodes of each column, in order across the flow */
  columns: SankeyLayoutNode[][]
  /** The links that close a cycle, in data order */
  cycles: SankeyLink[]
  /** Length across the flow the nodes have, without the loops' lanes */
  cross: number
  /** Length the loops take after (`out`) and before (`in`) each column, by column */
  loops: { out: number; in: number }[]
}

export interface SankeyLayoutOptions {
  nodes?: readonly SankeyNode[]
  links: readonly SankeyLink[]
  /** Length along the flow */
  main: number
  /** Length across it */
  cross: number
  /** Kept free after the last column (its labels; past its loops) */
  mainEnd?: number
  /** Thickness of a node, along the flow */
  nodeWidth?: number
  nodeGap?: number
  align?: SankeyAlign
  /** Relaxation passes */
  iterations?: number
  /** `auto` orders each column to reduce crossings; `input` keeps the data's order */
  sort?: 'auto' | 'input'
  /** Nodes moved by hand: where their center sits, 0–1 across the flow */
  positions?: Readonly<Record<string, number>>
}

const LOOP_GAP = 6

/**
 * Places items in a row, each as close as it can be to where it wants its center, `gap` apart and inside `lo`–`hi`,
 * keeping their order. Items that push on each other settle around their (weighted) mean. Returns the starts.
 */
export function packLine(items: readonly { center: number; size: number; weight?: number }[], gap: number, lo: number, hi: number): number[] {
  if (!items.length) return []
  // With the space the items before it take subtracted, "don't overlap" is "don't decrease": isotonic regression
  const before: number[] = []
  let sum = 0
  for (const it of items) {
    before.push(sum)
    sum += it.size + gap
  }
  const slack = Math.max(0, hi - lo - (sum - gap))
  const blocks: { mean: number; weight: number; n: number }[] = []
  items.forEach((it, i) => {
    const weight = it.weight ?? 1
    let b = { mean: it.center - it.size / 2 - before[i]!, weight, n: 1 }
    while (blocks.length && blocks[blocks.length - 1]!.mean > b.mean) {
      const a = blocks.pop()!
      const w = a.weight + b.weight
      b = { mean: (a.mean * a.weight + b.mean * b.weight) / w, weight: w, n: a.n + b.n }
    }
    blocks.push(b)
  })
  const out: number[] = []
  for (const b of blocks) {
    const at = Math.min(lo + slack, Math.max(lo, b.mean))
    for (let k = 0; k < b.n; k++) out.push(at + before[out.length]!)
  }
  return out
}

/**
 * Which labels of a row fit, and where: the ones with less `priority` are dropped until the rest fit in `lo`–`hi`
 * without overlapping. A label pushed further than `reach` from its mark is dropped too: it would read as another
 * mark's. Returns each label's center, or null for a dropped one.
 */
export function spreadLabels(items: readonly { center: number; size: number; priority: number; reach?: number }[], lo: number, hi: number): (number | null)[] {
  const kept = items.map((it, i) => ({ ...it, i })).sort((a, b) => a.center - b.center)
  let total = kept.reduce((s, it) => s + it.size, 0)
  const drop = (at: number) => { total -= kept.splice(at, 1)[0]!.size }
  const least = (list: number[]) => list.reduce((m, k) => (kept[k]!.priority < kept[m]!.priority ? k : m), list[0]!)
  while (kept.length && total > hi - lo + 0.01) drop(least(kept.map((_, k) => k)))
  for (;;) {
    const at = packLine(kept, 0, lo, hi).map((s, k) => s + kept[k]!.size / 2)
    const far = kept.findIndex((it, k) => Math.abs(at[k]! - it.center) > (it.reach ?? Infinity) + 0.01)
    if (far < 0) {
      const out: (number | null)[] = items.map(() => null)
      kept.forEach((it, k) => (out[it.i] = at[k]!))
      return out
    }
    // Of the labels touching the one that ended up too far, the least important gives way
    const touching = [far]
    for (let k = far; k > 0 && at[k]! - at[k - 1]! <= (kept[k]!.size + kept[k - 1]!.size) / 2 + 0.01; k--) touching.push(k - 1)
    for (let k = far; k < kept.length - 1 && at[k + 1]! - at[k]! <= (kept[k]!.size + kept[k + 1]!.size) / 2 + 0.01; k++) touching.push(k + 1)
    drop(least(touching))
  }
}

export function sankeyLayout(o: SankeyLayoutOptions): SankeyLayout {
  const { nodes, links } = connect(o.nodes, o.links)
  const cycles = findCycles(nodes)
  const columns = assignColumns(nodes, new Set(cycles), o.align ?? 'justify')
  for (const l of links) l.back = l.target.column <= l.source.column

  const nodeWidth = Math.max(1, o.nodeWidth ?? 16)
  const rows = Math.max(1, ...columns.map((c) => c.length))
  // Gaps may take half of the space at most, however many nodes a column has
  const gap = Math.max(0, Math.min(o.nodeGap ?? 16, rows > 1 ? o.cross / 2 / (rows - 1) : Infinity))
  const back = links.filter((l) => l.back)
  const backSum = back.reduce((s, l) => s + l.value, 0)
  // The loops' lanes are as wide as their links, so they share the scale with the tallest column
  const free = o.cross - (back.length ? LOOP_GAP * (back.length + 1) : 0)
  let scale = Infinity
  for (const c of columns) {
    const sum = c.reduce((s, n) => s + n.value, 0) + backSum
    if (sum > 0) scale = Math.min(scale, (free - (c.length - 1) * gap) / sum)
  }
  if (!Number.isFinite(scale)) scale = 0
  scale = Math.max(0, scale)
  const cross = Math.max(0, back.length ? free - backSum * scale : o.cross)
  for (const l of links) l.width = l.value * scale

  // Loops turn past their nodes, each outside the one before; the shorter ones inside
  const outOf = new Map<number, number>()
  const into = new Map<number, number>()
  let lane = cross
  back.sort((a, b) => a.source.column - a.target.column - (b.source.column - b.target.column) || a.index - b.index)
  for (const l of back) {
    const s = outOf.get(l.source.column) ?? 0
    const t = into.get(l.target.column) ?? 0
    l.sOut = s + LOOP_GAP + l.width / 2
    l.tOut = t + LOOP_GAP + l.width / 2
    outOf.set(l.source.column, s + LOOP_GAP + l.width)
    into.set(l.target.column, t + LOOP_GAP + l.width)
    l.lane = lane + LOOP_GAP + l.width / 2
    lane += LOOP_GAP + l.width
  }

  const lastColumn = columns.length - 1
  const pad0 = into.get(0) ?? 0
  const pad1 = (o.mainEnd ?? 0) + (outOf.get(lastColumn) ?? 0)
  const step = lastColumn > 0 ? Math.max(0, o.main - pad0 - pad1 - nodeWidth) / lastColumn : 0
  for (const n of nodes) {
    n.m0 = pad0 + n.column * step
    n.m1 = n.m0 + nodeWidth
    const size = n.value * scale
    n.c0 = 0
    n.c1 = size
  }

  order(columns, links, cross, gap, o.iterations ?? 24, o.sort ?? 'auto')
  if (o.positions) pin(columns, o.positions, cross, gap)
  stackLinks(nodes)
  return { nodes, links, columns, cycles: cycles.map((l) => l.link), cross, loops: columns.map((_, i) => ({ out: outOf.get(i) ?? 0, in: into.get(i) ?? 0 })) }
}

const center = (n: SankeyLayoutNode) => (n.c0 + n.c1) / 2
const byIndex = (a: { index: number }, b: { index: number }) => a.index - b.index

function connect(given: readonly SankeyNode[] | undefined, data: readonly SankeyLink[]) {
  const byId = new Map<string, SankeyLayoutNode>()
  const add = (node: SankeyNode) => {
    const key = String(node.id)
    let n = byId.get(key)
    if (!n) byId.set(key, (n = { key, node, index: byId.size, column: 0, value: 0, in: 0, out: 0, m0: 0, m1: 0, c0: 0, c1: 0, inLinks: [], outLinks: [] }))
    return n
  }
  for (const n of given ?? []) add(n)
  const links: SankeyLayoutLink[] = []
  const seen = new Map<string, number>()
  data.forEach((link, index) => {
    if (!(link.value > 0) || !Number.isFinite(link.value)) return
    const source = add(byId.get(String(link.source))?.node ?? { id: link.source })
    const target = add(byId.get(String(link.target))?.node ?? { id: link.target })
    // Two links between the same nodes are fine; the key follows the pair, so new data keeps its springs
    const pair = JSON.stringify([source.key, target.key])
    const nth = seen.get(pair) ?? 0
    seen.set(pair, nth + 1)
    const l: SankeyLayoutLink = { key: nth ? `${pair}#${nth}` : pair, link, index, source, target, value: link.value, width: 0, s: 0, t: 0, back: false, lane: 0, sOut: 0, tOut: 0 }
    links.push(l)
    source.outLinks.push(l)
    target.inLinks.push(l)
    source.out += link.value
    target.in += link.value
  })
  const nodes = [...byId.values()]
  for (const n of nodes) n.value = Math.max(n.in, n.out)
  return { nodes, links }
}

/**
 * The links to leave out so nothing goes round in circles: from each cycle, its smallest link (the last one of equals),
 * which is what a return flow usually is. No recursion: chains can be long.
 */
function findCycles(nodes: SankeyLayoutNode[]): SankeyLayoutLink[] {
  const cut = new Set<SankeyLayoutLink>()
  // Nodes known to lead into no cycle, which cutting more links can't change
  const clear = new Set<SankeyLayoutNode>()
  for (const root of nodes) {
    while (!clear.has(root)) {
      const stack: { n: SankeyLayoutNode; i: number; by?: SankeyLayoutLink }[] = [{ n: root, i: 0 }]
      const open = new Map([[root, 0]])
      let cycle: SankeyLayoutLink[] | undefined
      while (stack.length && !cycle) {
        const top = stack[stack.length - 1]!
        const l = top.n.outLinks[top.i++]
        if (!l) {
          clear.add(top.n)
          open.delete(top.n)
          stack.pop()
        } else if (!cut.has(l) && !clear.has(l.target)) {
          const at = open.get(l.target)
          if (at !== undefined) cycle = [...stack.slice(at + 1).map((x) => x.by!), l]
          else {
            open.set(l.target, stack.length)
            stack.push({ n: l.target, i: 0, by: l })
          }
        }
      }
      if (cycle) cut.add(cycle.reduce((m, l) => (l.value < m.value || (l.value === m.value && l.index > m.index) ? l : m)))
    }
  }
  return [...cut].sort(byIndex)
}

/** The longest way from the first nodes (or to the last ones, walking the links backwards) */
function depths(nodes: SankeyLayoutNode[], skip: Set<SankeyLayoutLink>, forward: boolean) {
  const next = (n: SankeyLayoutNode) => (forward ? n.outLinks : n.inLinks).filter((l) => !skip.has(l))
  const other = (l: SankeyLayoutLink) => (forward ? l.target : l.source)
  const depth = new Map(nodes.map((n) => [n, 0]))
  const waiting = new Map(nodes.map((n) => [n, (forward ? n.inLinks : n.outLinks).filter((l) => !skip.has(l)).length]))
  const queue = nodes.filter((n) => !waiting.get(n))
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i]!
    for (const l of next(n)) {
      const m = other(l)
      depth.set(m, Math.max(depth.get(m)!, depth.get(n)! + 1))
      waiting.set(m, waiting.get(m)! - 1)
      if (!waiting.get(m)) queue.push(m)
    }
  }
  return depth
}

function assignColumns(nodes: SankeyLayoutNode[], skip: Set<SankeyLayoutLink>, align: SankeyAlign): SankeyLayoutNode[][] {
  const depth = depths(nodes, skip, true)
  const height = depths(nodes, skip, false)
  const last = Math.max(0, ...depth.values())
  for (const n of nodes) {
    const d = depth.get(n)!
    const outs = n.outLinks.filter((l) => !skip.has(l))
    const ins = n.inLinks.some((l) => !skip.has(l))
    if (align === 'end') n.column = last - height.get(n)!
    else if (align === 'justify') n.column = outs.length || !ins ? d : last
    else if (align === 'center') n.column = ins || !outs.length ? d : Math.min(...outs.map((l) => depth.get(l.target)!)) - 1
    else n.column = d
    const own = n.node.column
    if (own != null && Number.isFinite(own)) n.column = Math.max(0, Math.min(nodes.length - 1, Math.round(own)))
  }
  const columns: SankeyLayoutNode[][] = Array.from({ length: nodes.length ? Math.max(...nodes.map((n) => n.column)) + 1 : 0 }, () => [])
  for (const n of nodes) columns[n.column]!.push(n)
  return columns
}

function place(column: SankeyLayoutNode[], centers: (n: SankeyLayoutNode) => number, cross: number, gap: number, weight?: (n: SankeyLayoutNode) => number) {
  const starts = packLine(column.map((n) => ({ center: centers(n), size: n.c1 - n.c0, weight: weight?.(n) })), gap, 0, cross)
  column.forEach((n, i) => {
    const size = n.c1 - n.c0
    n.c0 = starts[i]!
    n.c1 = n.c0 + size
  })
}

/**
 * Pulls each node toward the (weighted) middle of its neighbors, sweeping back and forth, and keeps the arrangement
 * whose links cross the least. The first one is the data's order, so the result is never worse than that.
 */
function order(columns: SankeyLayoutNode[][], links: SankeyLayoutLink[], cross: number, gap: number, iterations: number, sort: 'auto' | 'input') {
  for (const c of columns) place(c, () => cross / 2, cross, gap)
  const flow = links.filter((l) => !l.back)
  if (!flow.length) return
  // Counting crossings compares every pair of links: past a few hundred the last sweep is taken as it is
  const compare = sort === 'auto' && flow.length <= 300
  let best = compare ? crossings(flow) : Infinity
  let kept = columns.map((c) => c.map((n) => ({ n, c0: n.c0, c1: n.c1 })))
  for (let i = 0; i < iterations; i++) {
    const pull = 0.99 ** i
    const forward = i % 2 === 0
    const sweep = forward ? columns : [...columns].reverse()
    for (const column of sweep) {
      const want = new Map(column.map((n) => {
        let sum = 0
        let weight = 0
        for (const l of forward ? n.inLinks : n.outLinks) {
          if (l.back) continue
          sum += center(forward ? l.source : l.target) * l.value
          weight += l.value
        }
        return [n, weight ? center(n) + (sum / weight - center(n)) * pull : center(n)] as const
      }))
      if (sort === 'auto') column.sort((a, b) => want.get(a)! - want.get(b)! || a.index - b.index)
      place(column, (n) => want.get(n)!, cross, gap)
    }
    if (!compare) continue
    const now = crossings(flow)
    if (now <= best) {
      best = now
      kept = columns.map((c) => c.map((n) => ({ n, c0: n.c0, c1: n.c1 })))
    }
  }
  if (!compare) return
  kept.forEach((c, i) => {
    columns[i] = c.map(({ n, c0, c1 }) => Object.assign(n, { c0, c1 }))
  })
}

/** How much links cross: for each pair that does, the smaller of the two widths */
export function crossings(links: readonly SankeyLayoutLink[]): number {
  let sum = 0
  for (let i = 0; i < links.length; i++) {
    const a = links[i]!
    for (let j = i + 1; j < links.length; j++) {
      const b = links[j]!
      const from = Math.max(a.source.column, b.source.column)
      const to = Math.min(a.target.column, b.target.column)
      if (from >= to) continue
      // Links leaving or entering the same node are stacked in order there, so they don't cross at it
      const at = (l: SankeyLayoutLink, column: number) => {
        const f = (column - l.source.column) / (l.target.column - l.source.column)
        return center(l.source) + (center(l.target) - center(l.source)) * f
      }
      if ((at(a, from) - at(b, from)) * (at(a, to) - at(b, to)) < -1e-6) sum += Math.min(a.value, b.value)
    }
  }
  return sum
}

/** Nodes moved by hand stay where they were put; the rest of their column makes room */
function pin(columns: SankeyLayoutNode[][], positions: Readonly<Record<string, number>>, cross: number, gap: number) {
  for (const column of columns) {
    const pinned = (n: SankeyLayoutNode) => Number.isFinite(positions[n.key])
    if (!column.some(pinned)) continue
    const want = new Map(column.map((n) => [n, pinned(n) ? positions[n.key]! * cross : center(n)]))
    column.sort((a, b) => want.get(a)! - want.get(b)!)
    place(column, (n) => want.get(n)!, cross, gap, (n) => (pinned(n) ? 1e6 : 1))
  }
}

/** Stacks the links on each side of a node by where their other end is; loops go last, next to their lanes */
function stackLinks(nodes: SankeyLayoutNode[]) {
  const by = (other: 'source' | 'target') => (a: SankeyLayoutLink, b: SankeyLayoutLink) =>
    Number(a.back) - Number(b.back) || (a.back ? b.lane - a.lane : center(a[other]) - center(b[other])) || a.index - b.index
  for (const n of nodes) {
    let at = n.c0
    for (const l of n.outLinks.sort(by('target'))) {
      l.s = at + l.width / 2
      at += l.width
    }
    at = n.c0
    for (const l of n.inLinks.sort(by('source'))) {
      l.t = at + l.width / 2
      at += l.width
    }
  }
}

/**
 * Everything connected to a node or a link, up and down the flow: the node, what feeds it (and what feeds that…) and
 * what it feeds. With `deep` false, only its direct links and neighbors.
 */
export function sankeyConnected(layout: SankeyLayout, key: string, deep = true): Set<string> {
  const out = new Set<string>([key])
  const link = layout.links.find((l) => l.key === key)
  const node = layout.nodes.find((n) => n.key === key)
  const walk = (from: SankeyLayoutNode, up: boolean) => {
    const seen = new Set([from])
    const queue = [from]
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]!
      out.add(n.key)
      if (!deep && (i > 0 || link)) continue
      for (const l of up ? n.inLinks : n.outLinks) {
        out.add(l.key)
        const m = up ? l.source : l.target
        if (!seen.has(m)) {
          seen.add(m)
          queue.push(m)
        }
      }
    }
  }
  if (link) {
    walk(link.source, true)
    walk(link.target, false)
  } else if (node) {
    walk(node, true)
    walk(node, false)
  }
  return out
}

const f = (n: number) => (Math.abs(n) < 0.005 ? '0' : n.toFixed(2))

/**
 * A link as a filled ribbon from (m0, c0) to (m1, c1), as wide across the flow at every point. Filled rather than
 * stroked: a thick stroke along a steep curve would come out thicker in the middle than at its ends.
 */
export function ribbonPath(m0: number, c0: number, m1: number, c1: number, width: number, vertical = false): string {
  const p = (m: number, c: number) => (vertical ? `${f(c)},${f(m)}` : `${f(m)},${f(c)}`)
  const w = Math.max(0.5, width) / 2
  const mid = (m0 + m1) / 2
  return `M${p(m0, c0 - w)}C${p(mid, c0 - w)} ${p(mid, c1 - w)} ${p(m1, c1 - w)}`
    + `L${p(m1, c1 + w)}C${p(mid, c1 + w)} ${p(mid, c0 + w)} ${p(m0, c0 + w)}Z`
}

/** A loop's center line (to stroke with its width): out of the source, back along its lane, into the target */
export function loopPath(m0: number, c0: number, m1: number, c1: number, width: number, lane: number, sOut: number, tOut: number, vertical = false): string {
  const p = (m: number, c: number) => (vertical ? `${f(c)},${f(m)}` : `${f(m)},${f(c)}`)
  const r = (c: number, out: number) => Math.max(0, Math.min(width / 2 + 4, out, Math.abs(lane - c) / 2))
  const rs = r(c0, sOut)
  const rt = r(c1, tOut)
  const a = m0 + sOut
  const b = m1 - tOut
  return `M${p(m0, c0)}L${p(a - rs, c0)}Q${p(a, c0)} ${p(a, c0 + rs)}L${p(a, lane - rs)}Q${p(a, lane)} ${p(a - rs, lane)}`
    + `L${p(b + rt, lane)}Q${p(b, lane)} ${p(b, lane - rt)}L${p(b, c1 + rt)}Q${p(b, c1)} ${p(b + rt, c1)}L${p(m1, c1)}`
}

import { describe, expect, it } from 'vitest'
import { crossings, loopPath, packLine, ribbonPath, sankeyConnected, sankeyLayout, spreadLabels, type SankeyLayoutOptions } from '../composables/_sankeyLayout'

const L = (source: string, target: string, value = 1) => ({ source, target, value })
const layout = (links: SankeyLayoutOptions['links'], o: Partial<SankeyLayoutOptions> = {}) => sankeyLayout({ links, main: 400, cross: 300, ...o })
const col = (l: ReturnType<typeof layout>) => Object.fromEntries(l.nodes.map((n) => [n.key, n.column]))

describe('packLine', () => {
  it('leaves items that fit where they want to be', () => {
    expect(packLine([{ center: 10, size: 10 }, { center: 50, size: 10 }], 5, 0, 100)).toEqual([5, 45])
  })
  it('spreads items that collide around their middle, inside the bounds', () => {
    expect(packLine([{ center: 50, size: 10 }, { center: 50, size: 10 }], 0, 0, 100)).toEqual([40, 50])
    expect(packLine([{ center: 0, size: 10 }, { center: 0, size: 10 }], 2, 0, 100)).toEqual([0, 12])
    expect(packLine([{ center: 100, size: 10 }, { center: 100, size: 10 }], 2, 0, 100)).toEqual([78, 90])
  })
  it('keeps a heavy item in place and moves the others', () => {
    const [a, b] = packLine([{ center: 50, size: 10 }, { center: 50, size: 10, weight: 1e6 }], 0, 0, 100)
    expect(b).toBeCloseTo(45, 2)
    expect(a).toBeCloseTo(35, 2)
  })
  it('takes no items', () => expect(packLine([], 5, 0, 10)).toEqual([]))
})

describe('spreadLabels', () => {
  it('separates labels that would overlap', () => {
    expect(spreadLabels([{ center: 20, size: 16, priority: 1 }, { center: 22, size: 16, priority: 2 }], 0, 100)).toEqual([13, 29])
  })
  it('drops the least important ones when they do not fit', () => {
    expect(spreadLabels([{ center: 5, size: 16, priority: 3 }, { center: 10, size: 16, priority: 1 }, { center: 15, size: 16, priority: 2 }], 0, 32)).toEqual([8, null, 24])
  })
  it('drops one that would end up too far from its mark', () => {
    const at = spreadLabels([0, 1, 2, 3].map((i) => ({ center: 50 + i, size: 16, priority: i, reach: 10 })), 0, 200)
    expect(at.filter((x) => x === null)).toHaveLength(2)
    expect(at[3]).not.toBeNull()
  })
})

describe('sankeyLayout', () => {
  it('puts nodes in columns by depth, by alignment', () => {
    // a → b → c, a → d (d is a leaf at depth 1), e → c (e only feeds the last one)
    const links = [L('a', 'b', 2), L('b', 'c', 2), L('a', 'd', 1), L('e', 'c', 1)]
    expect(col(layout(links))).toEqual({ a: 0, b: 1, c: 2, d: 2, e: 0 })
    expect(col(layout(links, { align: 'start' }))).toEqual({ a: 0, b: 1, c: 2, d: 1, e: 0 })
    expect(col(layout(links, { align: 'end' }))).toEqual({ a: 0, b: 1, c: 2, d: 2, e: 1 })
    expect(col(layout(links, { align: 'center' }))).toEqual({ a: 0, b: 1, c: 2, d: 1, e: 1 })
    expect(col(layout(links, { nodes: [{ id: 'd', column: 1 }] })).d).toBe(1)
  })

  it('sizes nodes and links on one scale, without overlap and inside the box', () => {
    const l = layout([L('a', 'x', 30), L('a', 'y', 10), L('b', 'y', 20), L('b', 'z', 5), L('c', 'z', 15)], { nodeGap: 10 })
    const scale = l.links[0]!.width / 30
    for (const n of l.nodes) expect(n.c1 - n.c0).toBeCloseTo(n.value * scale, 5)
    for (const c of l.columns) {
      c.forEach((n, i) => {
        expect(n.c0).toBeGreaterThanOrEqual(-1e-6)
        expect(n.c1).toBeLessThanOrEqual(300 + 1e-6)
        if (i) expect(n.c0 - c[i - 1]!.c1).toBeGreaterThanOrEqual(10 - 1e-6)
      })
    }
    // Links are stacked inside their node's side
    const a = l.nodes[0]!
    expect(a.outLinks.reduce((s, x) => s + x.width, 0)).toBeCloseTo(a.c1 - a.c0, 5)
  })

  it('orders columns to undo crossings, unless told to keep the order', () => {
    const links = [L('a', 'z', 5), L('b', 'y', 5), L('c', 'x', 5)]
    const nodes = ['a', 'b', 'c', 'x', 'y', 'z'].map((id) => ({ id }))
    expect(crossings(layout(links, { nodes, sort: 'input' }).links)).toBeGreaterThan(0)
    expect(crossings(layout(links, { nodes }).links)).toBe(0)
    expect(layout(links, { nodes, sort: 'input' }).columns[1]!.map((n) => n.key)).toEqual(['x', 'y', 'z'])
  })

  it('draws a cycle as a loop and reports it, instead of hanging', () => {
    const l = layout([L('a', 'b', 4), L('b', 'c', 3), L('c', 'a', 1)])
    expect(l.cycles).toEqual([L('c', 'a', 1)])
    expect(col(l)).toEqual({ a: 0, b: 1, c: 2 })
    const back = l.links.filter((x) => x.back)
    expect(back).toHaveLength(1)
    // Its lane is past every node and still inside the box
    expect(back[0]!.lane).toBeGreaterThan(Math.max(...l.nodes.map((n) => n.c1)))
    expect(back[0]!.lane + back[0]!.width / 2).toBeLessThanOrEqual(300)
    expect(l.nodes[0]!.m0).toBeGreaterThan(0)
  })

  it('takes a self link and a graph that is nothing but a cycle', () => {
    expect(layout([L('a', 'a', 2)]).links[0]!.back).toBe(true)
    const ring = layout([L('a', 'b'), L('b', 'a')])
    expect(ring.cycles).toHaveLength(1)
    for (const n of ring.nodes) expect(Number.isFinite(n.c0 + n.c1 + n.m0)).toBe(true)
  })

  it('ignores links without a positive value, and takes empty data', () => {
    expect(layout([L('a', 'b', 0), L('a', 'c', -1), L('a', 'd', NaN)]).links).toEqual([])
    const none = layout([])
    expect(none.nodes).toEqual([])
    expect(none.columns).toEqual([])
  })

  it('keeps nodes moved by hand where they are and makes room', () => {
    const links = [L('a', 'x', 1), L('a', 'y', 1), L('a', 'z', 1)]
    const l = layout(links, { positions: { x: 0.9 } })
    const x = l.nodes.find((n) => n.key === 'x')!
    expect(l.columns[1]!.at(-1)).toBe(x)
    const free = layout(links).nodes.find((n) => n.key === 'x')!
    expect(x.c0).toBeGreaterThan(free.c0)
  })

  it('handles a long chain and a big graph', () => {
    const chain = layout(Array.from({ length: 3000 }, (_, i) => L(`n${i}`, `n${i + 1}`)), { iterations: 2 })
    expect(chain.columns).toHaveLength(3001)
    const big = layout(Array.from({ length: 1000 }, (_, i) => L(`s${i % 40}`, `t${(i * 7) % 50}`, 1 + (i % 9))))
    expect(big.nodes).toHaveLength(90)
    for (const n of big.nodes) expect(n.c1).toBeLessThanOrEqual(300 + 1e-6)
  })

  it('does not change the data it is given', () => {
    const links = Object.freeze([Object.freeze(L('a', 'b')), Object.freeze(L('b', 'c'))])
    const nodes = Object.freeze([Object.freeze({ id: 'a' })])
    expect(() => layout(links, { nodes })).not.toThrow()
  })
})

describe('sankeyConnected', () => {
  const l = layout([L('a', 'b'), L('b', 'c'), L('b', 'd'), L('e', 'd')])
  const key = (s: string, t: string) => l.links.find((x) => x.source.key === s && x.target.key === t)!.key
  it('follows a node up and down, not sideways', () => {
    expect(sankeyConnected(l, 'c')).toEqual(new Set(['c', 'b', 'a', key('b', 'c'), key('a', 'b')]))
  })
  it('follows a link', () => {
    expect(sankeyConnected(l, key('b', 'd'))).toEqual(new Set([key('b', 'd'), 'b', 'a', key('a', 'b'), 'd']))
    expect(sankeyConnected(l, key('b', 'd'), false)).toEqual(new Set([key('b', 'd'), 'b', 'd']))
  })
  it('stops at the direct neighbors, and in a cycle', () => {
    expect(sankeyConnected(l, 'a', false)).toEqual(new Set(['a', 'b', key('a', 'b')]))
    const ring = layout([L('a', 'b'), L('b', 'a')])
    expect(sankeyConnected(ring, 'a').size).toBe(4)
  })
})

describe('paths', () => {
  it('swaps the axes when vertical', () => {
    expect(ribbonPath(0, 10, 100, 20, 4)).toMatch(/^M0,8.00C50.00,8.00 50.00,18.00 100.00,18.00/)
    expect(ribbonPath(0, 10, 100, 20, 4, true)).toMatch(/^M8.00,0C8.00,50.00 18.00,50.00 18.00,100.00/)
  })
  it('loops back past the nodes', () => {
    const d = loopPath(100, 10, 20, 12, 6, 80, 10, 10)
    expect(d.startsWith('M100.00,10.00')).toBe(true)
    expect(d.endsWith('L20.00,12.00')).toBe(true)
    expect(d).toContain('80.00')
    expect(d).not.toContain('NaN')
  })
})

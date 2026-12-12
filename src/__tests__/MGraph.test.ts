import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MGraph from '../components/MGraph.vue'
import { graphDegrees, graphShortestPath, layoutCircular, layoutForce, type GraphEdge, type GraphNode } from '../composables/graph'
import { sizePlot } from './plotTestUtils'

const nodes: GraphNode[] = ['A', 'B', 'C', 'D'].map((id) => ({ id }))
const edges: GraphEdge[] = [
  { source: 'A', target: 'B', weight: 4 },
  { source: 'A', target: 'C', weight: 1 },
  { source: 'C', target: 'B', weight: 1 },
  { source: 'B', target: 'D', weight: 5 },
]

describe('graph helpers', () => {
  it('finds the shortest weighted path', () => {
    expect(graphShortestPath(nodes, edges, 'A', 'D')).toEqual({ path: ['A', 'C', 'B', 'D'], distance: 7 })
    // directed: D can't go back
    expect(graphShortestPath(nodes, edges, 'D', 'A', { directed: true })).toBeNull()
    expect(graphShortestPath(nodes, edges, 'D', 'A')!.distance).toBe(7)
  })

  it('lays out on a circle and by force, the same every time', () => {
    const c = layoutCircular(nodes, { radius: 100 })
    expect(c.A!.y).toBeCloseTo(-100)
    const f1 = layoutForce(nodes, edges)
    const f2 = layoutForce(nodes, edges)
    expect(f1).toEqual(f2)
    // connected nodes end up closer than the ideal length times a few
    const d = Math.hypot(f1.A!.x - f1.C!.x, f1.A!.y - f1.C!.y)
    expect(d).toBeGreaterThan(30)
    expect(d).toBeLessThan(300)
  })

  it('keeps pinned and fixed nodes put', () => {
    const f = layoutForce([{ id: 'A', x: 5, y: 5, fixed: true }, { id: 'B' }], [{ source: 'A', target: 'B' }], { initial: { A: { x: 5, y: 5 }, B: { x: 300, y: 0 } } })
    expect(f.A!.x).toBeCloseTo(5, 0)
    expect(graphDegrees(nodes, edges)).toEqual({ A: 2, B: 3, C: 2, D: 1 })
  })
})

describe('MGraph', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-graph', 400, 300) })
  afterEach(() => restore())

  it('draws nodes, weights and arrows, and highlights a path', async () => {
    const path = graphShortestPath(nodes, edges, 'A', 'D')!.path
    const w = mount(MGraph, { props: { nodes, edges, directed: true, highlight: path }, attachTo: document.body })
    await nextTick()
    expect(w.findAll('[data-graph-node]').length).toBe(4)
    expect(w.findAll('.m3-graph-weight').map((t) => t.text())).toEqual(['4', '1', '1', '5'])
    expect(w.findAll('.m3-graph-weight-hi').length).toBe(3)
    // arrowheads are closed paths
    expect(w.findAll('path[d$="Z"]').length).toBe(4)
    expect(w.findAll('.m3-graph-node.is-hi').length).toBe(4)
    w.unmount()
  })

  it('writes the layout back, and moves a focused node with the keys', async () => {
    const w = mount(MGraph, { props: { nodes, edges, layout: 'circular' }, attachTo: document.body })
    await nextTick()
    const laid = w.emitted('update:nodes')!.at(-1)![0] as GraphNode[]
    expect(laid.every((n) => n.x != null && n.y != null)).toBe(true)
    const a = laid.find((n) => n.id === 'A')!
    await w.find('[data-graph-node]').trigger('keydown', { key: 'ArrowRight' })
    const moved = (w.emitted('update:nodes')!.at(-1)![0] as GraphNode[]).find((n) => n.id === 'A')!
    expect(moved.x).toBeCloseTo(a.x! + 10)
    w.unmount()
  })

  it('selects a node on click and Enter', async () => {
    const w = mount(MGraph, { props: { nodes, edges, layout: 'circular' }, attachTo: document.body })
    await nextTick()
    const node = w.findAll('[data-graph-node]')[2]!
    node.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 10, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    node.element.dispatchEvent(new PointerEvent('pointerup', { clientX: 10, clientY: 10, pointerId: 1, button: 0, pointerType: 'mouse', bubbles: true }))
    expect(w.emitted('node-click')!.at(-1)).toEqual(['C'])
    await w.findAll('[data-graph-node]')[1]!.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:selected')!.at(-1)).toEqual(['B'])
    w.unmount()
  })

  it('lays out a tree with MFlow\'s layout, top to bottom', async () => {
    const tree: GraphEdge[] = [{ source: 'A', target: 'B' }, { source: 'A', target: 'C' }, { source: 'C', target: 'D' }]
    const w = mount(MGraph, { props: { nodes, edges: tree, layout: 'tree' }, attachTo: document.body })
    await nextTick()
    const laid = w.emitted('update:nodes')!.at(-1)![0] as GraphNode[]
    const y = (id: string) => laid.find((n) => n.id === id)!.y!
    expect(y('B')).toBeGreaterThan(y('A'))
    expect(y('D')).toBeGreaterThan(y('C'))
    w.unmount()
  })
})

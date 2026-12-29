import { describe, expect, it } from 'vitest'
import { buildHierarchy, hierarchyHeight, hierarchyPath, toEntry, zoomPivot, type HierarchyNode } from '../composables/chartHierarchy'

const sales: HierarchyNode[] = [
  { label: 'Asia', value: 10 },
  { label: 'Europe', children: [{ label: 'Spain', value: 30 }, { label: 'France', value: 20, children: [{ label: 'Paris', value: 20 }] }] },
]
const labels = (i: { children: { label: string }[] }) => i.children.map((c) => c.label)

describe('buildHierarchy', () => {
  it('adds up the parents, sorts and keys by path', () => {
    const { root, byKey } = buildHierarchy(sales)
    expect(root.value).toBe(60)
    expect(labels(root)).toEqual(['Europe', 'Asia'])
    expect(byKey.get('Europe/France/Paris')).toMatchObject({ depth: 3, value: 20, branch: 1 })
    expect(hierarchyPath(byKey.get('Europe/France/Paris')!).map((i) => i.label)).toEqual(['Europe', 'France', 'Paris'])
    expect(hierarchyHeight(root)).toBe(3)
    expect(labels(buildHierarchy(sales, { sort: false }).root)).toEqual(['Asia', 'Europe'])
  })

  it('uses ids when given and tells apart siblings with the same label', () => {
    const { byKey } = buildHierarchy([{ id: 7, label: 'a', value: 1 }, { label: 'b', value: 1 }, { label: 'b', value: 1 }])
    expect(byKey.get('7')!.id).toBe(7)
    expect(byKey.has('b')).toBe(true)
    expect(byKey.has('b~2')).toBe(true)
  })

  it('leaves out what is worth nothing', () => {
    const { root, byKey } = buildHierarchy([{ label: 'a', value: 0 }, { label: 'b', value: -3 }, { label: 'c', value: NaN }, { label: 'd', children: [] }, { label: 'e', value: 1 }])
    expect(labels(root)).toEqual(['e'])
    expect([...byKey.keys()]).toEqual(['', 'e'])
    expect(buildHierarchy([]).root.value).toBe(0)
    expect(buildHierarchy(undefined).root.children).toEqual([])
  })

  it('shows what a parent has over its children, and lets the children win when they add up to more', () => {
    const { root } = buildHierarchy([{ label: 'disk', value: 100, children: [{ label: 'used', value: 60 }] }, { label: 'x', value: 5, children: [{ label: 'y', value: 9 }] }], { restLabel: 'Rest' })
    const disk = root.children[0]!
    expect(disk.children.map((c) => [c.label, c.value, c.kind])).toEqual([['used', 60, 'node'], ['Rest', 40, 'rest']])
    expect(root.children[1]!.value).toBe(9)
    // 0.1 + 0.2 is 0.30000000000000004: no part missing
    const floats = buildHierarchy([{ label: 'f', value: 0.1 + 0.2, children: [{ label: 'a', value: 0.1 }, { label: 'b', value: 0.2 }] }])
    expect(floats.root.children[0]!.children).toHaveLength(2)
  })

  it('groups the small ones in an Other that holds them', () => {
    const data = [{ label: 'big', value: 96 }, ...['a', 'b', 'c', 'd'].map((label) => ({ label, value: 1, children: [{ label: 'in', value: 1 }] }))]
    const { root, byKey } = buildHierarchy(data, { minShare: 0.02 })
    expect(labels(root)).toEqual(['big', 'Other'])
    const other = root.children[1]!
    expect(other).toMatchObject({ kind: 'other', value: 4, depth: 1 })
    expect(byKey.get('a')).toMatchObject({ depth: 2, parent: other, branch: 1 })
    expect(byKey.get('a/in')!.depth).toBe(3)
    expect(toEntry(other).grouped.map((n) => n.label)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('does not group a lone small one, nor everything', () => {
    expect(labels(buildHierarchy([{ label: 'big', value: 99 }, { label: 'a', value: 1 }], { minShare: 0.05 }).root)).toEqual(['big', 'a'])
    const equal = Array.from({ length: 1000 }, (_, i) => ({ label: `n${i}`, value: 1 }))
    expect(buildHierarchy(equal, { minShare: 0.01 }).root.children).toHaveLength(1000)
    expect(buildHierarchy(equal, { maxItems: 10 }).root.children).toHaveLength(10)
  })

  it('inherits colors and averages the metric by value', () => {
    const { root, byKey } = buildHierarchy([{ label: 'p', color: 'error', children: [{ label: 'a', value: 3, metric: 2 }, { label: 'b', value: 1, metric: -2 }] }])
    expect(byKey.get('p/a')!.color).toBe('error')
    expect(byKey.get('p')!.metric).toBe(1)
    expect(root.metric).toBe(1)
  })

  it('takes a root node, alone too', () => {
    expect(buildHierarchy({ label: 'All of it', children: [{ label: 'a', value: 1 }] }).root).toMatchObject({ label: 'All of it', id: null, value: 1 })
    const only = buildHierarchy({ id: 'x', label: 'one', value: 4 }).root
    expect(only.children).toHaveLength(1)
    expect(toEntry(only.children[0]!)).toMatchObject({ id: 'x', share: 1, value: 4 })
  })

  it('gives entries their shares', () => {
    const e = toEntry(buildHierarchy(sales).byKey.get('Europe/Spain')!)
    expect(e.share).toBeCloseTo(0.6)
    expect(e.totalShare).toBeCloseTo(0.5)
    expect(e.path).toEqual([{ id: 'Europe', label: 'Europe' }, { id: 'Europe/Spain', label: 'Spain' }])
  })
})

describe('zoomPivot', () => {
  const { root, byKey } = buildHierarchy(sales)
  const marks = (...keys: string[]) => new Map(keys.map((k) => [k, k]))
  const paris = byKey.get('Europe/France')!
  it('finds the node the camera goes into, or its nearest drawn ancestor', () => {
    expect(zoomPivot(root, paris, marks('Europe', 'Europe/France'), marks())).toEqual({ dir: 'in', mark: 'Europe/France' })
    expect(zoomPivot(root, paris, marks('Europe'), marks())).toEqual({ dir: 'in', mark: 'Europe' })
    expect(zoomPivot(paris, root, marks(), marks('Europe'))).toEqual({ dir: 'out', mark: 'Europe' })
  })
  it('has none between unrelated nodes, or without a change', () => {
    expect(zoomPivot(byKey.get('Asia')!, paris, marks('Asia'), marks()).dir).toBe('none')
    expect(zoomPivot(root, root, marks('Europe'), marks('Europe')).dir).toBe('none')
    expect(zoomPivot(undefined, root, marks(), marks()).dir).toBe('none')
  })
})

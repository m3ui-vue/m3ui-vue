import { describe, expect, it } from 'vitest'
import { gitGraphLayout } from '../composables/gitGraphLayout'

describe('gitGraphLayout', () => {
  it('keeps a linear history on one lane', () => {
    const { rows, lanes } = gitGraphLayout([
      { hash: 'c', parents: ['b'] },
      { hash: 'b', parents: ['a'] },
      { hash: 'a' },
    ])
    expect(lanes).toBe(1)
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 0])
    // Top commit: only a line down; middle: in and out; root: only in
    expect(rows[0]!.segments).toEqual([{ from: 0, to: 0, part: 'bottom', color: 0 }])
    expect(rows[1]!.segments.map((s) => s.part)).toEqual(['top', 'bottom'])
    expect(rows[2]!.segments.map((s) => s.part)).toEqual(['top'])
    expect(new Set(rows.map((r) => r.color))).toEqual(new Set([0]))
  })

  it('opens a lane for a merged branch and closes it at the fork point', () => {
    // m merges f into main; f and b both come from a
    const { rows, lanes } = gitGraphLayout([
      { hash: 'm', parents: ['b', 'f'] },
      { hash: 'f', parents: ['a'] },
      { hash: 'b', parents: ['a'] },
      { hash: 'a' },
    ])
    expect(lanes).toBe(2)
    expect(rows[0]!.merge).toBe(true)
    expect(rows[0]!.segments.filter((s) => s.part === 'bottom').map((s) => s.to)).toEqual([0, 1])
    // f sits on lane 1, with main's line passing on lane 0
    expect(rows[1]!.lane).toBe(1)
    expect(rows[1]!.segments).toContainEqual({ from: 0, to: 0, part: 'full', color: rows[0]!.color })
    // f's parent a is not expected yet: it waits on lane 1; then b (lane 0) also points at a, which joins on lane 0
    expect(rows[2]!.lane).toBe(0)
    expect(rows[3]!.lane).toBe(0)
    const into = rows[3]!.segments.filter((s) => s.part === 'top').map((s) => s.from).sort()
    expect(into).toEqual([0, 1])
    // The merged branch has its own color
    expect(rows[1]!.color).not.toBe(rows[0]!.color)
  })

  it('reuses a freed lane instead of widening the graph', () => {
    const { rows, lanes } = gitGraphLayout([
      { hash: 'm2', parents: ['m1', 'y'] },
      { hash: 'y', parents: ['m1'] },
      { hash: 'm1', parents: ['base', 'x'] },
      { hash: 'x', parents: ['base'] },
      { hash: 'base' },
    ])
    expect(lanes).toBe(2)
    expect(rows[1]!.lane).toBe(1)
    expect(rows[3]!.lane).toBe(1)
  })

  it('keeps a missing parent open to the end and starts new tips on new lanes', () => {
    const { rows } = gitGraphLayout([
      { hash: 'a', parents: ['gone'] },
      { hash: 'tip', parents: ['other'] },
    ])
    expect(rows[1]!.lane).toBe(1)
    expect(rows[1]!.segments).toContainEqual({ from: 0, to: 0, part: 'full', color: rows[0]!.color })
  })

  it('cycles through the given number of colors', () => {
    const commits = Array.from({ length: 5 }, (_, i) => ({ hash: `t${i}`, parents: [`p${i}`] }))
    const { rows } = gitGraphLayout(commits, { colors: 3 })
    expect(rows.map((r) => r.color)).toEqual([0, 1, 2, 0, 1])
  })

  it('reports each row width', () => {
    const { rows } = gitGraphLayout([
      { hash: 'm', parents: ['a', 'b'] },
      { hash: 'b', parents: ['a'] },
      { hash: 'a' },
    ])
    expect(rows.map((r) => r.width)).toEqual([2, 2, 2])
  })
})

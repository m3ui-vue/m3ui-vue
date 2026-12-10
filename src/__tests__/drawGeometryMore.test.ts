import { describe, expect, it } from 'vitest'
import {
  drawId, hitItem, itemSvg, shapePath, simulatePressure, smoothPoints, sortByLayer, textBox, toDrawSvg, unionBox,
  type DrawItem, type DrawPoint, type DrawShape, type DrawText,
} from '../composables/drawGeometry'

const shape = (s: DrawShape['shape'], extra: Partial<DrawShape> = {}): DrawShape =>
  ({ id: 'sh', type: 'shape', shape: s, from: [10, 20], to: [50, 80], size: 2, color: '#000', ...extra })
const text = (t: string, extra: Partial<DrawText> = {}): DrawText => ({ id: 't', type: 'text', at: [0, 0], text: t, size: 10, color: '#000', ...extra })

describe('drawGeometry: smoothing and pressure', () => {
  it('smoothPoints keeps the ends, merges close points, keeps pressure', () => {
    const raw: DrawPoint[] = Array.from({ length: 21 }, (_, i) => [i * 0.1, 0, 0.3])
    raw.push([10, 0, 0.9])
    const out = smoothPoints(raw, 0.5, 4)
    expect(out[0]).toEqual(raw[0])
    expect(out.at(-1)).toEqual([10, 0, 0.9])
    // Points 0.1 apart are closer than the minimum (0.5): most go
    expect(out.length).toBeLessThan(raw.length / 2)
  })

  it('smoothPoints with 0 smoothing follows the input; more smoothing lags behind it', () => {
    const zig: DrawPoint[] = [[0, 0, 1], [10, 10, 1], [20, 0, 1], [30, 10, 1], [40, 0, 1]]
    expect(smoothPoints(zig, 0, 1)).toEqual(zig)
    const lazy = smoothPoints(zig, 1, 1)
    // A smoothed corner doesn't reach the raw peak
    expect(lazy[1]![1]).toBeLessThan(10)
    expect(smoothPoints([[1, 2, 0.5]])).toEqual([[1, 2, 0.5]])
  })

  it('simulatePressure: slow movement is heavier than fast, clamped to 0.2–1', () => {
    const slow: DrawPoint[] = Array.from({ length: 20 }, (_, i) => [i * 0.2, 0, 0])
    const fast: DrawPoint[] = Array.from({ length: 20 }, (_, i) => [i * 50, 0, 0])
    const ps = simulatePressure(slow, 4)
    const pf = simulatePressure(fast, 4)
    expect(ps[0]![2]).toBe(0.5)
    expect(ps.at(-1)![2]).toBeGreaterThan(0.8)
    expect(pf.at(-1)![2]).toBe(0.2)
    for (const p of [...ps, ...pf]) expect(p[2]).toBeGreaterThanOrEqual(0.2)
    // Coordinates untouched
    expect(pf.map((p) => p[0])).toEqual(fast.map((p) => p[0]))
  })
})

describe('drawGeometry: shapes, text, boxes', () => {
  it('rect and ellipse outlines whichever way they were dragged', () => {
    expect(shapePath(shape('rect')).d).toBe('M10 20h40v60h-40Z')
    expect(shapePath(shape('rect', { from: [50, 80], to: [10, 20] })).d).toBe('M10 20h40v60h-40Z')
    expect(shapePath(shape('ellipse')).d).toBe('M10 50a20 30 0 1 0 40 0a20 30 0 1 0 -40 0Z')
    expect(shapePath(shape('line')).d).toBe('M10 20L50 80')
    expect(shapePath(shape('line')).head).toBeUndefined()
  })

  it("an arrow's head points at its end and its shaft stops at the head", () => {
    const { d, head } = shapePath({ shape: 'arrow', from: [0, 0], to: [100, 0], size: 2 })
    expect(head).toBe('M100 0L90 5.5L90 -5.5Z')
    expect(d).toBe('M0 0L90.5 0')
    // A short arrow: the head is at most 60% of it
    expect(shapePath({ shape: 'arrow', from: [0, 0], to: [10, 0], size: 4 }).head).toBe('M10 0L4 3.3L4 -3.3Z')
  })

  it('textBox grows with the longest line and the line count', () => {
    const one = textBox(text('ab'))
    expect(one).toMatchObject({ x: 0, y: 0, height: 12.5 })
    expect(one.width).toBeCloseTo(11.2)
    const two = textBox(text('a\nlonger line'))
    expect(two.height).toBe(25)
    expect(two.width).toBeCloseTo(11 * 10 * 0.56)
    // Never narrower than one em
    expect(textBox(text('')).width).toBe(10)
  })

  it('unionBox covers every box; none for an empty list', () => {
    expect(unionBox([])).toBeNull()
    expect(unionBox([{ x: 0, y: 0, width: 10, height: 10 }, { x: -5, y: 20, width: 5, height: 5 }])).toEqual({ x: -5, y: 0, width: 15, height: 25 })
  })

  it('a filled ellipse is hit inside, an unfilled one only near its outline', () => {
    const filled = shape('ellipse', { from: [0, 0], to: [100, 50], fill: '#f00' })
    const empty = shape('ellipse', { from: [0, 0], to: [100, 50] })
    expect(hitItem(filled, 50, 25)).toBe(true)
    expect(hitItem(empty, 50, 25)).toBe(false)
    expect(hitItem(empty, 0, 25)).toBe(true)
    // Inside the box but outside the ellipse's corner
    expect(hitItem(filled, 3, 3, 0)).toBe(false)
  })
})

describe('drawGeometry: layers and SVG', () => {
  const items: DrawItem[] = [
    { ...text('top'), id: 'a', layer: 'top' },
    { ...text('base'), id: 'b' },
    { ...text('mid'), id: 'c', layer: 'mid' },
    { ...text('unknown'), id: 'd', layer: 'gone' },
  ]

  it('sortByLayer draws by layer order, keeping order within a layer', () => {
    expect(sortByLayer(items).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(sortByLayer(items, ['base', 'mid', 'top']).map((i) => i.id)).toEqual(['b', 'd', 'c', 'a'])
  })

  it('itemSvg escapes text and colors, and draws a highlighter translucent', () => {
    const svg = itemSvg(text('<b> & "x"', { color: 'a"b' }))
    expect(svg).toContain('&lt;b&gt; &amp; &quot;x&quot;')
    expect(svg).toContain('fill="a&quot;b"')
    expect(svg).not.toContain('<b>')
    const hl = itemSvg({ id: 's', type: 'stroke', pen: 'highlighter', size: 8, color: '#ff0', points: [[0, 0, 1], [20, 0, 1]] })
    expect(hl).toContain('fill-opacity="0.35"')
    const pen = itemSvg({ id: 's', type: 'stroke', pen: 'pen', size: 8, color: '#000', points: [[0, 0, 1], [20, 0, 1]] })
    expect(pen).not.toContain('fill-opacity')
  })

  it('itemSvg: a fill only on rects and ellipses, an arrow gets its head', () => {
    expect(itemSvg(shape('rect', { fill: '#0f0' }))).toContain('fill="#0f0"')
    expect(itemSvg(shape('line', { fill: '#0f0' }))).toContain('fill="none"')
    expect(itemSvg(shape('arrow')).match(/<path/g)).toHaveLength(2)
    // An empty line of text still gets a tspan
    expect(itemSvg(text('a\n\nb')).match(/<tspan/g)).toHaveLength(3)
  })

  it('toDrawSvg: page and hidden layers filter, the box pads the items, background drawn', () => {
    const svg = toDrawSvg(
      [
        { ...shape('rect'), id: 'p0' },
        { ...shape('rect', { from: [0, 0], to: [10, 10] }), id: 'p1', page: 1 },
        { ...shape('rect'), id: 'hidden', layer: 'h' },
      ],
      { page: 0, hiddenLayers: ['h'], background: '#fff', padding: 10 },
    )
    expect(svg.match(/<path/g)).toHaveLength(1)
    // Item box: 9,19 to 51,81 (stroke half-width 1), plus 10 padding
    expect(svg).toContain('viewBox="-1 9 62 82"')
    expect(svg).toContain('<rect x="-1" y="9" width="62" height="82" fill="#fff"/>')
    expect(toDrawSvg([], {})).toContain('viewBox="-16 -16 33 33"')
  })

  it('drawId gives unique ids', () => {
    const ids = new Set(Array.from({ length: 100 }, drawId))
    expect(ids.size).toBe(100)
  })
})

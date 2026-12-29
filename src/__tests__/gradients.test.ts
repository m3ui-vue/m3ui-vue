import { describe, expect, it } from 'vitest'
import { cssColorToHex } from '../composables/_cssColors'
import { distributeGradientStops, gradientColorAt, gradientToCss, parseGradient, reverseGradient, type Gradient } from '../composables/gradients'

const positions = (css: string) => parseGradient(css)?.stops.map((s) => s.position)

describe('cssColorToHex', () => {
  it('reads every plain CSS color form', () => {
    const cases: Record<string, string> = {
      '#F00': '#ff0000', '#ff000080': '#ff000080', red: '#ff0000', RebeccaPurple: '#663399', transparent: '#00000000',
      'rgb(255, 0, 0)': '#ff0000', 'rgba(255,0,0,.5)': '#ff000080', 'rgb(255 0 0 / 50%)': '#ff000080', 'rgb(100% 0% 0%)': '#ff0000',
      'hsl(120, 100%, 50%)': '#00ff00', 'hsl(-120deg 100% 50%)': '#0000ff', 'hsla(0.5turn, 100%, 50%, 1)': '#00ffff', 'rgb(300, -5, 0)': '#ff0000',
    }
    for (const [css, hex] of Object.entries(cases)) expect(cssColorToHex(css), css).toBe(hex)
  })
  it('gives null for the rest', () => {
    for (const bad of ['', '#12345', 'nope', 'rgb(1, 2)', 'rgb(a, b, c)', 'rgb(1,2,3,4,5)', 'var(--x)', 'oklch(0.7 0.1 200)', 'hsl(10px 1% 1%)']) {
      expect(cssColorToHex(bad), bad).toBeNull()
    }
  })
})

describe('parseGradient', () => {
  it('reads linear gradients: angles, directions, no direction', () => {
    expect(parseGradient('linear-gradient(90deg, #ff0000 0%, #0000ff 100%)')).toEqual({
      type: 'linear', angle: 90, stops: [{ color: '#ff0000', position: 0 }, { color: '#0000ff', position: 100 }],
    })
    expect(parseGradient('linear-gradient(red, blue)')!.angle).toBeUndefined()
    expect(parseGradient('linear-gradient(to right, red, blue)')!.angle).toBe(90)
    expect(parseGradient('linear-gradient(to left top, red, blue)')!.angle).toBe(315)
    expect(parseGradient('linear-gradient(0.25turn, red, blue)')!.angle).toBe(90)
    expect(parseGradient('linear-gradient(0, red, blue)')!.angle).toBe(0)
    expect(parseGradient('background: LINEAR-GRADIENT(\n  45deg,\n  red,\n  blue\n);')!.angle).toBe(45)
  })

  it('reads radial and conic heads', () => {
    expect(parseGradient('radial-gradient(circle closest-side at 25% bottom, red, blue)')).toMatchObject({
      shape: 'circle', extent: 'closest-side', center: { x: 25, y: 100 },
    })
    expect(parseGradient('radial-gradient(at top, red, blue)')!.center).toEqual({ x: 50, y: 0 })
    expect(parseGradient('radial-gradient(at top left, red, blue)')!.center).toEqual({ x: 0, y: 0 })
    expect(parseGradient('radial-gradient(red, blue)')!.stops).toHaveLength(2)
    expect(parseGradient('conic-gradient(from 45deg at 10% 20%, red 0deg, blue 180deg)')).toEqual({
      type: 'conic', angle: 45, center: { x: 10, y: 20 }, stops: [{ color: '#ff0000', position: 0 }, { color: '#0000ff', position: 50 }],
    })
    expect(parseGradient('repeating-linear-gradient(red, blue 10%)')).toMatchObject({ repeating: true })
  })

  it('fills in positions as CSS does', () => {
    expect(positions('linear-gradient(red, lime, blue)')).toEqual([0, 50, 100])
    expect(positions('linear-gradient(red 20%, lime, yellow, blue 80%)')).toEqual([20, 40, 60, 80])
    expect(positions('linear-gradient(red 60%, lime 20%, blue)')).toEqual([60, 60, 100])
    expect(positions('linear-gradient(red 0% 50%, blue 50% 100%)')).toEqual([0, 50, 50, 100])
  })

  it('turns a color hint into its middle color', () => {
    expect(parseGradient('linear-gradient(#000000, 30%, #ffffff)')!.stops[1]).toEqual({ color: '#808080', position: 30 })
    expect(parseGradient('linear-gradient(30%, red, blue)')).toBeNull()
  })

  it('keeps colors only a browser can work out', () => {
    expect(parseGradient('linear-gradient(var(--Brand, rgb(1, 2, 3)) 10%, oklch(0.7 0.1 200))')!.stops).toEqual([
      { color: 'var(--Brand, rgb(1, 2, 3))', position: 10 }, { color: 'oklch(0.7 0.1 200)', position: 100 },
    ])
  })

  it('gives null rather than something else', () => {
    for (const bad of ['', 'red', 'linear-gradient()', 'linear-gradient(red)', 'linear-gradient(red, blue', 'linear-gradient(red,, blue)',
      'linear-gradient(red 10px, blue)', 'linear-gradient(red calc(1% + 2px), blue)', 'linear-gradient(in oklch, red, blue)',
      'linear-gradient(red, blue), linear-gradient(red, blue)', 'radial-gradient(circle 50px, red, blue)', 'radial-gradient(20% 30%, red, blue)',
      'linear-gradient(to nowhere, red, blue)', 'linear-gradient(to constructor, red, blue)', 'radial-gradient(at constructor, red, blue)',
      'linear-gradient(nope, blue)', 'url(x.png)', 'conic-gradient(from top, red, blue)', 'radial-gradient(at left right, red, blue)']) {
      expect(parseGradient(bad), bad).toBeNull()
    }
  })

  it('round-trips what gradientToCss writes', () => {
    const all: Gradient[] = [
      { type: 'linear', angle: 33.5, stops: [{ color: '#ff000080', position: 0 }, { color: '#00ff00', position: 50 }, { color: '#0000ff', position: 50 }] },
      { type: 'radial', shape: 'circle', extent: 'farthest-side', center: { x: 0, y: 12.5 }, stops: [{ color: '#111111', position: 10 }, { color: '#222222', position: 90 }] },
      { type: 'conic', angle: 0, center: { x: 50, y: 50 }, repeating: true, stops: [{ color: '#111111', position: 0 }, { color: '#222222', position: 25 }] },
    ]
    for (const g of all) expect(parseGradient(gradientToCss(g))).toEqual(g)
  })
})

describe('gradientToCss', () => {
  it('sorts the stops and fills in the defaults', () => {
    expect(gradientToCss({ type: 'linear', stops: [{ color: '#fff', position: 100 }, { color: '#000', position: 0 }] })).toBe('linear-gradient(180deg, #000 0%, #fff 100%)')
    expect(gradientToCss({ type: 'radial', stops: [{ color: '#fff', position: 0 }, { color: '#000', position: 33.3333 }] })).toBe('radial-gradient(ellipse at 50% 50%, #fff 0%, #000 33.33%)')
  })
  it('stays valid CSS with one stop or none', () => {
    expect(gradientToCss({ type: 'linear', angle: 0, stops: [{ color: '#fff', position: 5 }] })).toBe('linear-gradient(0deg, #fff 5%, #fff 5%)')
    expect(gradientToCss({ type: 'linear', stops: [] })).toBe('none')
  })
})

describe('colors and edits', () => {
  const g: Gradient = { type: 'linear', stops: [{ color: '#000000', position: 0 }, { color: '#ffffff', position: 40 }, { color: '#ff0000', position: 40 }] }

  it('finds the color at a position', () => {
    expect(gradientColorAt(g, 20)).toBe('#808080')
    expect(gradientColorAt(g, 40)).toBe('#ff0000')
    expect(gradientColorAt(g, -10)).toBe('#000000')
    expect(gradientColorAt(g.stops, 100)).toBe('#ff0000')
    expect(gradientColorAt([], 5)).toBe('#00000000')
    expect(gradientColorAt([{ color: 'var(--x)', position: 0 }, { color: '#fff', position: 100 }], 10)).toBe('var(--x)')
  })
  it('mixes transparent ends without darkening, like CSS', () => {
    expect(gradientColorAt([{ color: '#ff0000', position: 0 }, { color: '#00000000', position: 100 }], 50)).toBe('#ff000080')
  })
  it('reverses, keeping hard edges', () => {
    expect(reverseGradient(g).stops).toEqual([{ color: '#ff0000', position: 60 }, { color: '#ffffff', position: 60 }, { color: '#000000', position: 100 }])
    expect(reverseGradient(reverseGradient(g))).toEqual(g)
  })
  it('spreads the stops evenly', () => {
    expect(distributeGradientStops(g).stops.map((s) => s.position)).toEqual([0, 50, 100])
    expect(distributeGradientStops({ type: 'linear', stops: [{ color: '#fff', position: 7 }] }).stops[0]!.position).toBe(7)
  })
})

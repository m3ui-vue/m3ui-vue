import { describe, expect, it } from 'vitest'
import { clampViewport, clampZoom, fitViewport, interpolateViewport, zoomAround } from '../composables/_useZoomPan'

const toContent = (vp: { x: number; y: number; zoom: number }, px: number, py: number) => ({ x: (px - vp.x) / vp.zoom, y: (py - vp.y) / vp.zoom })

describe('_useZoomPan math', () => {
  it('zoomAround keeps the anchor point still', () => {
    const vp = { x: -40, y: 25, zoom: 1.3 }
    const before = toContent(vp, 120, 80)
    for (const z of [0.2, 1, 2.7, 9]) {
      const next = zoomAround(vp, z, 120, 80)
      expect(next.zoom).toBe(z)
      const after = toContent(next, 120, 80)
      expect(after.x).toBeCloseTo(before.x, 9)
      expect(after.y).toBeCloseTo(before.y, 9)
    }
  })

  it('clampZoom keeps the zoom in range', () => {
    expect(clampZoom(20, 0.5, 4)).toBe(4)
    expect(clampZoom(0.1, 0.5, 4)).toBe(0.5)
    expect(clampZoom(2, 0.5, 4)).toBe(2)
  })

  it('interpolates as a similarity: the anchor of a zoom stays still on the way, and the ends are exact', () => {
    const a = { x: 10, y: 20, zoom: 1 }
    const b = zoomAround(a, 4, 200, 150)
    const anchor = toContent(a, 200, 150)
    for (const p of [0, 0.25, 0.5, 0.9, 1, 1.05]) {
      const v = interpolateViewport(a, b, p)
      const c = toContent(v, 200, 150)
      expect(c.x).toBeCloseTo(anchor.x, 9)
      expect(c.y).toBeCloseTo(anchor.y, 9)
    }
    expect(interpolateViewport(a, b, 0)).toEqual({ x: a.x, y: a.y, zoom: a.zoom })
    const end = interpolateViewport(a, b, 1)
    expect(end.x).toBeCloseTo(b.x, 9)
    expect(end.y).toBeCloseTo(b.y, 9)
    expect(end.zoom).toBeCloseTo(b.zoom, 12)
    // Zoom grows geometrically: halfway from 1 to 4 is 2
    expect(interpolateViewport(a, b, 0.5).zoom).toBeCloseTo(2, 12)
    // A plain pan is linear
    expect(interpolateViewport({ x: 0, y: 0, zoom: 2 }, { x: 100, y: -50, zoom: 2 }, 0.3)).toEqual({ x: 30, y: -15, zoom: 2 })
  })

  it('fitViewport centers the rect at the zoom that shows it whole, within the limits', () => {
    const view = { width: 400, height: 300 }
    const vp = fitViewport(view, { x: 0, y: 0, width: 800, height: 400 }, 0, 0.1, 8)
    expect(vp.zoom).toBe(0.5)
    expect(vp.x).toBe(0)
    expect(vp.y).toBe(50)
    const padded = fitViewport(view, { x: 100, y: 100, width: 100, height: 100 }, 50, 0.1, 8)
    expect(padded.zoom).toBe(2)
    expect(padded.x + 150 * padded.zoom).toBe(200)
    expect(padded.y + 150 * padded.zoom).toBe(150)
    expect(fitViewport(view, { x: 0, y: 0, width: 10, height: 10 }, 0, 0.1, 3).zoom).toBe(3)
  })

  describe('clampViewport', () => {
    const view = { width: 400, height: 300 }
    const content = { x: 0, y: 0, width: 800, height: 600 }

    it('none leaves the viewport alone', () => {
      const vp = { x: 5000, y: -5000, zoom: 1 }
      expect(clampViewport(vp, view, content, 'none')).toBe(vp)
    })

    it('contain leaves no empty space while the content is bigger than the view', () => {
      expect(clampViewport({ x: 50, y: 20, zoom: 1 }, view, content, 'contain')).toEqual({ x: 0, y: 0, zoom: 1 })
      expect(clampViewport({ x: -900, y: -900, zoom: 1 }, view, content, 'contain')).toEqual({ x: -400, y: -300, zoom: 1 })
      expect(clampViewport({ x: -100, y: -50, zoom: 1 }, view, content, 'contain')).toEqual({ x: -100, y: -50, zoom: 1 })
    })

    it('contain centers content smaller than the view', () => {
      // 800 × 0.25 = 200 wide in a 400 view: centered at x 100; 600 × 0.25 = 150 tall in 300: y 75
      expect(clampViewport({ x: -300, y: 400, zoom: 0.25 }, view, content, 'contain')).toEqual({ x: 100, y: 75, zoom: 0.25 })
    })

    it('visible keeps the margin of content on screen', () => {
      const far = clampViewport({ x: 5000, y: -5000, zoom: 1 }, view, content, 'visible', 48)
      expect(far.x).toBe(400 - 48)
      expect(far.y).toBe(48 - 600)
      expect(clampViewport({ x: 10, y: 10, zoom: 1 }, view, content, 'visible', 48)).toEqual({ x: 10, y: 10, zoom: 1 })
    })
  })
})

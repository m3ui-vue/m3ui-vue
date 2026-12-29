import { describe, expect, it } from 'vitest'
import {
  alignmentGuides, boxBounds, boxCorners, boxInside, guideLines, handleDirection, keepInside, limitResize,
  normalizeAngle, pathDistance, pinchBox, pointInBox, pointInPolygon, polygonArea, resizeBox, resizeCursorAt, rotatePoint, simplifyPath,
  snapAngle, snapToTargets, TRANSFORM_HANDLES, type TransformBoxValue, type TransformHandle,
} from '../composables/transformGeometry'

const box = (over: Partial<TransformBoxValue> = {}): TransformBoxValue => ({ x: 100, y: 50, width: 200, height: 100, rotation: 0, ...over })
/** Where the point opposite to a handle shows */
function opposite(b: TransformBoxValue, h: TransformHandle) {
  const { sx, sy } = handleDirection(h)
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  return rotatePoint({ x: c.x - (sx * b.width) / 2, y: c.y - (sy * b.height) / 2 }, b.rotation ?? 0, c)
}

describe('angles', () => {
  it('normalizes into (-180, 180]', () => {
    expect([0, 180, -180, 190, -190, 720, 359].map(normalizeAngle)).toEqual([0, 180, 180, -170, 170, 0, -1])
  })
  it('snaps within a tolerance', () => {
    expect(snapAngle(43, 45, 3)).toBe(45)
    expect(snapAngle(40, 45, 3)).toBe(40)
    expect(snapAngle(22, 15)).toBe(15)
    expect(snapAngle(22, 0)).toBe(22)
  })
  it('names the cursor for the way a side faces', () => {
    expect([0, 45, 90, 135, 180, 270, -90, 360].map(resizeCursorAt)).toEqual([
      'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'ns-resize', 'ns-resize', 'ew-resize'])
  })
})

describe('boxes', () => {
  it('puts corners and bounds where a turned box shows', () => {
    expect(boxCorners(box({ rotation: 90 }))[0]).toEqual({ x: 250, y: 0 })
    expect(boxBounds(box({ rotation: 90 }))).toEqual({ x: 150, y: 0, width: 100, height: 200 })
  })
  it('hit-tests in the turned box, not its bounds', () => {
    const b = box({ width: 200, height: 20, y: 90, rotation: 45 })
    expect(pointInBox({ x: 200, y: 100 }, b)).toBe(true)
    expect(pointInBox({ x: 250, y: 60 }, b)).toBe(false)
    expect(pointInBox({ x: 260, y: 160 }, b)).toBe(true)
  })
})

describe('resizeBox', () => {
  it.each(TRANSFORM_HANDLES.flatMap((h) => [0, 30, 90, 137, -60].map((r) => [h, r] as const)))(
    'keeps the side opposite to %s still at %d°', (h, rotation) => {
      const start = box({ rotation })
      for (const ratio of [null, 2]) {
        const next = resizeBox(start, h, 37, 21, { ratio })
        expect(opposite(next, h).x).toBeCloseTo(opposite(start, h).x, 6)
        expect(opposite(next, h).y).toBeCloseTo(opposite(start, h).y, 6)
        expect(next.rotation).toBe(rotation)
      }
    })
  it('the dragged corner follows the pointer in a turned box', () => {
    const start = box({ rotation: 30 })
    const next = resizeBox(start, 'bottom-right', 40, 25)
    expect(boxCorners(next)[2].x).toBeCloseTo(boxCorners(start)[2].x + 40)
    expect(boxCorners(next)[2].y).toBeCloseTo(boxCorners(start)[2].y + 25)
  })
  it('resizes from the center', () => {
    expect(resizeBox(box(), 'right', 10, 99, { fromCenter: true })).toMatchObject({ x: 90, y: 50, width: 220, height: 100 })
  })
  it('keeps a ratio, within both limits', () => {
    const r = resizeBox(box(), 'bottom-right', 400, 0, { ratio: 2, maxHeight: 150 })
    expect([r.width, r.height]).toEqual([300, 150])
    const e = resizeBox(box(), 'right', 100, 0, { ratio: 2 })
    // An edge grows the other axis around its middle
    expect(e).toMatchObject({ x: 100, y: 25, width: 300, height: 150 })
  })
  it('stops at the smallest size, or mirrors past the opposite side with flip', () => {
    expect(resizeBox(box(), 'right', -900, 0, { minWidth: 20 })).toMatchObject({ x: 100, width: 20 })
    const f = resizeBox(box(), 'right', -260, 0, { minWidth: 20, flip: true })
    expect(f).toMatchObject({ x: 40, width: 60, flipX: true })
    expect(resizeBox(box({ flipX: true }), 'left', 260, 0, { flip: true })).toMatchObject({ x: 300, width: 60, flipX: false })
  })
  it('puts moving sides on lines and grid, also at quarter turns', () => {
    expect(resizeBox(box(), 'right', 47, 0, { lines: { x: [350], y: [] }, threshold: 5 }).width).toBe(250)
    expect(resizeBox(box(), 'right', 40, 0, { lines: { x: [350], y: [] }, threshold: 5 }).width).toBe(240)
    expect(resizeBox(box({ x: 105 }), 'left', 3, 0, { grid: 10 })).toMatchObject({ x: 110, width: 195 })
    const turned = resizeBox(box({ rotation: 90 }), 'right', 0, 48, { lines: { x: [], y: [250] }, threshold: 5 })
    expect(boxBounds(turned)).toEqual({ x: 150, y: 0, width: 100, height: 250 })
    // With a ratio, the nearest line decides both
    expect(resizeBox(box(), 'bottom-right', 0, 48, { ratio: 2, lines: { x: [], y: [200] }, threshold: 5 })).toMatchObject({ width: 300, height: 150 })
  })
})

describe('limits', () => {
  const area = { x: 0, y: 0, width: 400, height: 300 }
  it('moves a box back inside, and centers one that is too big', () => {
    expect(keepInside(box({ x: 350, y: -10 }), area)).toMatchObject({ x: 200, y: 0 })
    expect(keepInside(box({ width: 500 }), area).x).toBe(-50)
    expect(boxInside(keepInside(box({ x: 350, rotation: 45 }), area), area)).toBe(true)
  })
  it('stops a resize at the edge and lets the other side go on', () => {
    const next = resizeBox(box(), 'bottom-right', 500, 60)
    expect(limitResize(box(), next, 'bottom-right', area)).toMatchObject({ x: 100, y: 50, height: 160 })
    expect(limitResize(box(), next, 'bottom-right', area).width).toBeCloseTo(300, 2)
    const locked = limitResize(box(), resizeBox(box(), 'bottom-right', 500, 0, { ratio: 2 }), 'bottom-right', area, { locked: true })
    expect(locked.width / locked.height).toBeCloseTo(2)
    expect(locked.width).toBeCloseTo(300, 2)
    const turned = box({ rotation: 30 })
    expect(boxInside(limitResize(turned, resizeBox(turned, 'right', 900, 0), 'right', area), area)).toBe(true)
  })
})

describe('guides', () => {
  const other = { x: 400, y: 60, width: 50, height: 50 }
  it('snaps the nearest side or center', () => {
    expect(snapToTargets(box({ y: 58 }), [other], 5)).toEqual({ dx: 0, dy: 2 })
    expect(snapToTargets(box({ y: 300 }), [other], 5)).toEqual({ dx: 0, dy: 0 })
    expect(guideLines([other])).toEqual({ x: [400, 425, 450], y: [60, 85, 110] })
  })
  it('draws the shared lines across both boxes', () => {
    expect(alignmentGuides(box({ y: 60 }), [other])).toEqual([
      { axis: 'y', position: 60, from: 100, to: 450 },
      { axis: 'y', position: 110, from: 100, to: 450 },
    ])
  })
})

describe('pinchBox', () => {
  const a = { x: 150, y: 100 }
  const b = { x: 250, y: 100 }
  it('scales around the fingers and turns with them', () => {
    const big = pinchBox(box(), a, b, { x: 100, y: 100 }, { x: 300, y: 100 })
    expect(big).toMatchObject({ x: 0, y: 0, width: 400, height: 200, rotation: 0 })
    const turned = pinchBox(box(), a, b, { x: 200, y: 50 }, { x: 200, y: 150 })
    expect(turned).toMatchObject({ x: 100, y: 50, width: 200, rotation: 90 })
  })
  it('honors the limits and what is allowed', () => {
    expect(pinchBox(box(), a, b, { x: 0, y: 100 }, { x: 400, y: 100 }, { maxWidth: 300 }).width).toBe(300)
    expect(pinchBox(box(), a, b, { x: 200, y: 0 }, { x: 200, y: 200 }, { scale: false, rotate: false })).toMatchObject(box())
  })
})

describe('polygons and paths', () => {
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]
  it('measures and hit-tests', () => {
    expect(polygonArea(sq)).toBe(100)
    expect(polygonArea(sq.slice(0, 2))).toBe(0)
    expect(pointInPolygon({ x: 5, y: 5 }, sq)).toBe(true)
    expect(pointInPolygon({ x: 15, y: 5 }, sq)).toBe(false)
    expect(pathDistance({ x: -3, y: 5 }, sq)).toBeCloseTo(Math.hypot(3, 5))
    expect(pathDistance({ x: -3, y: 5 }, sq, true)).toBe(3)
    expect(pathDistance({ x: 0, y: 0 }, [])).toBe(Infinity)
  })
  it('simplifies a drawn line, keeping its corners', () => {
    const line = [...Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 })), ...Array.from({ length: 50 }, (_, i) => ({ x: 50, y: i }))]
    expect(simplifyPath(line, 0.5)).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 49 }])
    expect(simplifyPath(sq.slice(0, 2), 1)).toHaveLength(2)
  })
})

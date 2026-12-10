import { describe, expect, it } from 'vitest'
import { distanceToPoints, edgePathPoints, getRoutedPath, getStepPath } from '../composables/flowPaths'

const ends = { sourceX: 0, sourceY: 0, targetX: 100, targetY: 100 }

describe('flowPaths: step and routed edges', () => {
  it('a step edge from bottom to top turns halfway with sharp corners', () => {
    const p = getStepPath(ends)
    expect(p.path).toBe('M0,0 L0,50 L100,50 L100,100')
    // The label sits halfway along the path: in the middle of the crossing run
    expect(p.labelX).toBeCloseTo(50)
    expect(p.labelY).toBeCloseTo(50)
    expect(p.sourceAngle).toBeCloseTo(Math.PI / 2)
    expect(p.targetAngle).toBeCloseTo(Math.PI / 2)
  })

  it('centerY moves the middle run', () => {
    expect(getStepPath({ ...ends, centerY: 30 }).path).toBe('M0,0 L0,30 L100,30 L100,100')
  })

  it('a target behind the source goes out, across and back in', () => {
    const p = getStepPath({ sourceX: 0, sourceY: 100, targetX: 100, targetY: 0 })
    // Leaves downward by the offset (20), arrives from above
    expect(p.path).toBe('M0,100 L0,120 L50,120 L50,-20 L100,-20 L100,0')
    expect(p.targetAngle).toBeCloseTo(Math.PI / 2)
  })

  it('right to left with room: one vertical run halfway', () => {
    const p = getStepPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 100, targetY: 40, targetPosition: 'left' })
    expect(p.path).toBe('M0,0 L50,0 L50,40 L100,40')
    expect(p.sourceAngle).toBeCloseTo(0)
    expect(p.targetAngle).toBeCloseTo(0)
  })

  it('a step edge with a route follows it and stays orthogonal', () => {
    const p = getStepPath({ ...ends, route: [40] })
    expect(p.path).toBe('M0,0 L0,40 L100,40 L100,100')
  })

  it('a routed edge rounds its corners, never more than half a leg', () => {
    const p = getRoutedPath({ ...ends, route: [40] })
    expect(p.path).toBe('M0,0 L0,32 Q0,40 8,40 L92,40 Q100,40 100,48 L100,100')
    const tight = getRoutedPath({ ...ends, route: [6], borderRadius: 20 })
    // First leg is 6 long: radius 3
    expect(tight.path.startsWith('M0,0 L0,3 Q0,6 3,6')).toBe(true)
  })

  it('a routed edge adds a jog when the route ends off the target', () => {
    // Leaves right, the route sets x = 50 then y = 30; the target is reached from the left at y = 100
    const p = getStepPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 100, targetY: 100, targetPosition: 'left', route: [50, 30] })
    expect(p.path).toBe('M0,0 L50,0 L50,30 L75,30 L75,100 L100,100')
  })

  it('edgePathPoints: samples a bezier from end to end, uses corners for steps', () => {
    const bez = edgePathPoints(undefined, ends)
    expect(bez).toHaveLength(25)
    expect(bez[0]).toEqual([0, 0])
    expect(bez[24]![0]).toBeCloseTo(100)
    expect(bez[24]![1]).toBeCloseTo(100)
    expect(edgePathPoints('straight', ends)).toEqual([[0, 0], [100, 100]])
    expect(edgePathPoints('step', ends)).toEqual([[0, 0], [0, 50], [100, 50], [100, 100]])
    expect(edgePathPoints('smoothstep', { ...ends, route: [40] })).toEqual([[0, 0], [0, 40], [100, 40], [100, 100]])
  })

  it('distanceToPoints measures to the nearest segment, clamped at the ends', () => {
    const line: [number, number][] = [[0, 0], [100, 0], [100, 100]]
    expect(distanceToPoints(50, 0, line)).toBe(0)
    expect(distanceToPoints(50, 10, line)).toBe(10)
    expect(distanceToPoints(-30, -40, line)).toBe(50)
    expect(distanceToPoints(110, 50, line)).toBe(10)
    expect(distanceToPoints(3, 4, [[0, 0], [0, 0]])).toBe(5)
    expect(distanceToPoints(0, 0, [[1, 1]])).toBe(Infinity)
  })
})

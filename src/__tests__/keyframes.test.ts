import { describe, expect, it } from 'vitest'
import { clipsAt, easingFunction, mixValues, trackValueAt, type TimelineTrack } from '../composables/keyframes'
import { cloneItems, contentEnd, insertItems, itemsSpan, mapTracks, moveItems, patchTrack, pickItems, removeItems, resizeClip, setEasing, trackRows } from '../composables/_keyframeEdit'

const k = (time: number, value?: any, easing?: any) => ({ id: `k${time}`, time, value, easing })

describe('trackValueAt', () => {
  it('holds the ends and blends between, whatever the order', () => {
    const keys = [k(2, 100), k(1, 0)]
    expect([0, 1, 1.25, 2, 9].map((x) => trackValueAt(keys, x))).toEqual([0, 0, 25, 100, 100])
    expect(keys[0]!.time).toBe(2)
  })

  it('has nothing to say without values', () => {
    expect(trackValueAt([], 1)).toBeUndefined()
    expect(trackValueAt({}, 1)).toBeUndefined()
    expect(trackValueAt([k(1)], 1)).toBeUndefined()
    // One without a value doesn't interrupt the others
    expect(trackValueAt([k(0, 0), k(1), k(2, 10)], 1)).toBe(5)
  })

  it('eases by the keyframe being left, then the track, then not at all', () => {
    expect(trackValueAt([k(0, 0, 'hold'), k(1, 10)], 0.99)).toBe(0)
    expect(trackValueAt([k(0, 0, 'hold'), k(1, 10)], 1)).toBe(10)
    expect(trackValueAt({ keyframes: [k(0, 0), k(1, 10)], easing: 'step-start' }, 0.01)).toBe(10)
    expect(trackValueAt({ keyframes: [k(0, 0, 'linear'), k(1, 10)], easing: 'hold' }, 0.5)).toBe(5)
    expect(trackValueAt([k(0, 0, (p: number) => p * p), k(1, 100)], 0.5)).toBe(25)
    expect(trackValueAt([k(0, 0, [0.34, 1.56, 0.64, 1]), k(1, 100)], 0.7)).toBeGreaterThan(100)
  })

  it('takes the last of two at the same time', () => {
    expect(trackValueAt([{ id: 1, time: 1, value: 1 }, { id: 2, time: 1, value: 2 }], 1)).toBe(2)
  })
})

describe('easings', () => {
  it('start at 0, end at 1 and match CSS', () => {
    for (const e of ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end', 'hold', [0.2, 0, 0, 1], [0, 0, 1, 1], undefined, 'nonsense'] as any[]) {
      expect(easingFunction(e)(0)).toBe(0)
      expect(easingFunction(e)(1)).toBe(1)
    }
    expect(easingFunction('ease')(0.5)).toBeCloseTo(0.8024, 3)
    expect(easingFunction('ease-in')(0.5)).toBeCloseTo(0.3154, 3)
    expect(easingFunction('ease-in-out')(0.5)).toBeCloseTo(0.5, 5)
  })
  it('never turn back, for curves that shouldn\'t', () => {
    for (const e of [[1, 0, 0, 1], [0, 1, 1, 0], [0.9, 0, 0.1, 1], [0.2, 0, 0, 1], [0, 0, 0, 1], [1, 0, 1, 1]] as const) {
      const f = easingFunction(e)
      let prev = 0
      for (let p = 0; p <= 1; p += 0.01) {
        expect(f(p)).toBeGreaterThanOrEqual(prev - 1e-3)
        prev = f(p)
      }
    }
  })
})

describe('mixValues', () => {
  it('blends colors, strings with numbers, lists and objects', () => {
    expect(mixValues('#000', '#ffffff', 0.5)).toBe('rgba(128, 128, 128, 1)')
    expect(mixValues('translate(10px, -5%)', 'translate(20px, 5%)', 0.5)).toBe('translate(15px, 0%)')
    expect(mixValues([0, 10], [10, 20, 30], 0.5)).toEqual([5, 15])
    expect(mixValues({ x: 0, y: '1px' }, { x: 1, y: '3px' }, 0.5)).toEqual({ x: 0.5, y: '2px' })
  })
  it('switches at the end what it can\'t blend', () => {
    for (const [a, b] of [['10px', '5%'], ['left', 'right'], [true, false], [1, 'a'], [null, 3], ['#fff', '#12'], [[1], 2]] as any[]) {
      expect(mixValues(a, b, 0.9)).toEqual(a)
      expect(mixValues(a, b, 1)).toEqual(b)
    }
  })
  it('keeps color channels in range when an easing overshoots', () => {
    expect(mixValues('#000000', '#ffffff', 1.4)).toBe('rgba(255, 255, 255, 1)')
  })
})

it('clipsAt gives the clips playing, without their end', () => {
  const track = { clips: [{ id: 1, start: 0, duration: 2 }, { id: 2, start: 2, duration: 1 }] }
  expect(clipsAt(track, 2).map((c) => c.id)).toEqual([2])
  expect(clipsAt({}, 2)).toEqual([])
})

describe('edits', () => {
  const tracks = (): TimelineTrack[] => [
    { id: 'g', label: 'G', locked: true, collapsed: true, children: [{ id: 'a', label: 'A', keyframes: [k(0, 1), k(1, 2)] }] },
    { id: 'v', label: 'V', clips: [{ id: 'c1', start: 0, duration: 2 }, { id: 'c2', start: 3, duration: 1 }] },
    { id: 'w', label: 'W', clips: [] },
  ]
  const freeze = (o: any): any => { Object.values(o).forEach((v) => v && typeof v === 'object' && freeze(v)); return Object.freeze(o) }

  it('list rows with what they inherit', () => {
    expect(trackRows(tracks()).map((r) => r.track.id)).toEqual(['g', 'v', 'w'])
    const all = trackRows(tracks(), true)
    expect(all[1]).toMatchObject({ depth: 1, locked: true, track: { id: 'a' }, parent: { id: 'g' } })
    expect(contentEnd(tracks())).toBe(4)
    expect(contentEnd([])).toBe(0)
  })

  it('never touch their input, and share what didn\'t change', () => {
    const base = freeze(tracks())
    const next = moveItems(base, new Set(['k0', 'c1']), 0.5)
    expect(next[0]!.children![0]!.keyframes!.map((x) => x.time)).toEqual([0.5, 1])
    expect(next[1]!.clips![0]!.start).toBe(0.5)
    expect(next[2]).toBe(base[2])
    expect(moveItems(base, new Set(['nope']), 1)).toBe(base)
    expect(mapTracks(base, (x) => x)).toBe(base)
    expect(patchTrack(base, 'a', { muted: true })[0]!.children![0]!.muted).toBe(true)
    expect(setEasing(base, new Set(['k0']), 'ease')[0]!.children![0]!.keyframes![0]!.easing).toBe('ease')
    expect(resizeClip(base, 'c1', 1, 1)[1]!.clips![0]).toMatchObject({ start: 1, duration: 1 })
    expect(removeItems(base, new Set(['c1', 'k1'])).slice(0, 2).map((x) => x.clips?.length ?? x.children![0]!.keyframes!.length)).toEqual([1, 1])
  })

  it('keep time order after a move, and take clips to another track', () => {
    const base = tracks()
    expect(moveItems(base, new Set(['k0']), 3)[0]!.children![0]!.keyframes!.map((x) => x.id)).toEqual(['k1', 'k0'])
    const next = moveItems(base, new Set(['c1']), 1, 'w')
    expect(next[1]!.clips!.map((c) => c.id)).toEqual(['c2'])
    expect(next[2]!.clips).toEqual([{ id: 'c1', start: 1, duration: 2 }])
    // Onto the track it's already on
    expect(moveItems(base, new Set(['c1']), 1, 'v')[1]!.clips!.map((c) => c.id)).toEqual(['c1', 'c2'])
  })

  it('copy with new ids', () => {
    const base = tracks()
    let n = 0
    const items = pickItems(base, new Set(['c2', 'k1']))
    expect(itemsSpan(items)).toEqual({ start: 1, end: 4 })
    expect(itemsSpan([])).toBeNull()
    const copies = cloneItems(items, 1, () => `n${n++}`)
    const next = insertItems(base, copies)
    expect(next[1]!.clips!.map((c) => [c.id, c.start])).toEqual([['c1', 0], ['c2', 3], ['n1', 4]])
    expect(next[0]!.children![0]!.keyframes!.at(-1)).toMatchObject({ id: 'n0', time: 2, value: 2 })
  })
})

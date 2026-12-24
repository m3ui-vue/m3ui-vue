import { describe, expect, it } from 'vitest'
import { pickSide, placeBeside, placeDocked, roundedRect, scrimClip } from '../composables/_tourLayout'

const b = { left: 0, top: 0, right: 1000, bottom: 800 }
const card = { width: 320, height: 200 }

describe('tour layout', () => {
  it('keeps the preferred side when it fits, else its opposite, else one that does', () => {
    expect(pickSide({ left: 400, top: 300, width: 100, height: 40 }, card, b, 'bottom')).toBe('bottom')
    expect(pickSide({ left: 400, top: 700, width: 100, height: 40 }, card, b, 'bottom')).toBe('top')
    // A full-height rail: neither above nor below
    expect(pickSide({ left: 0, top: 0, width: 80, height: 800 }, card, b, 'bottom')).toBe('right')
  })
  it('stays in the window, over a target that leaves no room, without an arrow', () => {
    const big = { left: 0, top: 0, width: 1000, height: 800 }
    const p = placeBeside(big, card, b, pickSide(big, card, b, 'bottom'))
    expect(p.y).toBeGreaterThanOrEqual(8)
    expect(p.y + card.height).toBeLessThanOrEqual(792)
    expect(p.arrow).toBeNull()
  })
  it('points the arrow at the target when the card is pushed from the edge', () => {
    const p = placeBeside({ left: 10, top: 100, width: 60, height: 40 }, card, b, 'bottom')
    expect(p).toEqual({ x: 8, y: 152, arrow: 32 })
  })
  it('docks across from the target', () => {
    expect(placeDocked(card, b, { left: 0, top: 100, width: 50, height: 50 }).y).toBe(592)
    expect(placeDocked(card, b, { left: 0, top: 700, width: 50, height: 50 }).y).toBe(8)
  })
  it('cuts holes out of the scrim', () => {
    expect(scrimClip([], 100, 100)).toBe('none')
    expect(scrimClip([{ box: { left: 10, top: 10, width: 20, height: 20 }, radius: 99 }], 100, 100)).toContain('M20 10h0a10 10')
    expect(roundedRect({ left: 0, top: 0, width: 0, height: 5 }, 4)).toBe('')
  })
})

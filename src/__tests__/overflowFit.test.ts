import { describe, it, expect } from 'vitest'
import { overflowFit } from '../composables/_overflowFit'

// androidx OverflowMeasurePolicy: the room an AppBarRow/AppBarColumn gives its items before the ⋮ menu
describe('overflowFit', () => {
  const four = [48, 48, 48, 48]
  it('shows every item when they fit, the last one in the indicator\'s room', () => {
    expect(overflowFit(four, 192, 48)).toBe(4)
    expect(overflowFit(four, 500, 48)).toBe(4)
  })
  it('keeps the indicator\'s room when something has to go', () => {
    expect(overflowFit(four, 191, 48)).toBe(2)
    expect(overflowFit(four, 144, 48)).toBe(2)
    expect(overflowFit(four, 143, 48)).toBe(1)
  })
  it('stops at the first item that doesn\'t fit, even if a later one would', () => {
    expect(overflowFit([48, 120, 48], 150, 48)).toBe(1)
  })
  it('maxItemCount leaves its last place to the indicator', () => {
    expect(overflowFit(four, 1000, 48, 3)).toBe(2)
    expect(overflowFit(four, 1000, 48, 4)).toBe(4)
    expect(overflowFit([48, 48, 48], 1000, 48, 3)).toBe(3)
  })
  it('shows nothing in no room', () => {
    expect(overflowFit(four, 0, 48)).toBe(0)
    expect(overflowFit([], 100, 48)).toBe(0)
  })
})

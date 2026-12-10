import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MCircleProgressBar from '../components/MCircleProgressBar.vue'

// `thickness` is px and the ring spans size − stroke (ProgressIndicator.kt drawCircularIndicator)
const px = (props: Record<string, unknown>) => {
  const svg = mount(MCircleProgressBar, { props }).find('svg').element
  const vb = svg.getAttribute('viewBox')!.split(' ').map(Number)
  const c = svg.querySelector('g circle') ?? svg.querySelector('circle')!
  const scale = Number(svg.getAttribute('width')) / vb[2]!
  return { stroke: Number(c.getAttribute('stroke-width')) * scale, ring: 2 * Number(c.getAttribute('r')) * scale }
}

describe('MCircleProgressBar thickness', () => {
  it('draws the stroke at its px width, ring inset by half of it', () => {
    const r = px({ variant: 'circle', value: 40, size: 40, thickness: 4 })
    expect(r.stroke).toBeCloseTo(4, 3)
    expect(r.ring).toBeCloseTo(36, 3)
  })
  it('holds for a small indeterminate spinner', () => {
    const r = px({ variant: 'circle', indeterminate: true, size: 16, thickness: 2.5 })
    expect(r.stroke).toBeCloseTo(2.5, 3)
    expect(r.ring).toBeCloseTo(13.5, 3)
  })
  it('keeps the px stroke on the wavy ring', () => {
    expect(px({ value: 40, size: 48, thickness: 4 }).stroke).toBeCloseTo(4, 3)
  })
})

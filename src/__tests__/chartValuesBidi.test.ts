import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MKnob from '../components/MKnob.vue'
import ScaleLegend from '../components/_MScaleLegend.vue'

// Loose in a right-to-left line, "-0.31" is drawn "0.31-": each number is isolated in a <bdi>
describe('numbers in a right-to-left page', () => {
  it('isolates a knob value', () => {
    const w = mount(MKnob, { props: { modelValue: -20, min: -50, max: 50, label: 'Pan' } })
    expect(w.findAll('bdi').some((b) => b.text().includes('20'))).toBe(true)
  })
  it('isolates the ends and the middle of a color scale', () => {
    const scale = { steps: [], min: -1, mid: 0, max: 1, at: () => '#000', position: () => 0 }
    const w = mount(ScaleLegend, { props: { scale, format: (n: number) => n.toFixed(2), diverging: true } as never })
    expect(w.findAll('bdi').map((b) => b.text())).toEqual(['-1.00', '0.00', '1.00'])
  })
})

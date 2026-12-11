import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MCheckbox from '../components/MCheckbox.vue'

// Checkbox.kt's drawCheck: a traced path (square caps by default, round with the rounded-strokes stroke), pulled
// flat for indeterminate; drawn in on DefaultSpatial, snapped away 100ms after unchecking
const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms))
const path = (w: ReturnType<typeof mount>) => w.find('svg path').element as SVGPathElement

describe('MCheckbox checkmark', () => {
  it('draws the check path at its full length when checked', () => {
    const p = path(mount(MCheckbox, { props: { modelValue: true } }))
    expect(p.getAttribute('d')).toBe('M3.600 9.000L7.200 12.600L14.400 5.400')
    expect(p.style.strokeDashoffset).toBe('0')
    expect(p.getAttribute('stroke-linecap')).toBe('square')
  })
  it('is a centered dash when indeterminate', () => {
    const p = path(mount(MCheckbox, { props: { modelValue: false, indeterminate: true } }))
    expect(p.getAttribute('d')).toBe('M3.600 9.000L9.000 9.000L14.400 9.000')
  })
  it('traces in when checked', async () => {
    const w = mount(MCheckbox, { props: { modelValue: false } })
    expect(path(w).style.visibility).toBe('hidden')
    await w.setProps({ modelValue: true })
    await settle(50)
    const mid = parseFloat(path(w).style.strokeDashoffset)
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1)
    await settle()
    expect(parseFloat(path(w).style.strokeDashoffset)).toBeCloseTo(0, 2)
  })
  it('keeps the check 100ms after unchecking, then removes it', async () => {
    const w = mount(MCheckbox, { props: { modelValue: true } })
    await w.setProps({ modelValue: false })
    await settle(50)
    expect(path(w).style.visibility).toBe('')
    await settle(120)
    expect(path(w).style.visibility).toBe('hidden')
  })
  it('rounds the caps and joins with strokeCap round', () => {
    const p = path(mount(MCheckbox, { props: { modelValue: true, strokeCap: 'round' } }))
    expect(p.getAttribute('stroke-linecap')).toBe('round')
    expect(p.getAttribute('stroke-linejoin')).toBe('round')
  })
})

// Checkbox.kt: Checkbox(checkmarkStroke, outlineStroke); drawBox strokes the rounded box with outlineStroke's width
// (CheckboxDefaults.StrokeWidth, 2dp, without one)
describe('MCheckbox outlineWidth', () => {
  const box = (w: ReturnType<typeof mount>) => w.find('svg').element.parentElement as HTMLElement
  it('draws a 2px outline by default', () => {
    const w = mount(MCheckbox, { props: { modelValue: false } })
    expect(box(w).style.borderWidth).toBe('2px')
  })
  it('takes the outline width, keeping the checkmark on the whole box', () => {
    const w = mount(MCheckbox, { props: { modelValue: true, outlineWidth: 3 } })
    expect(box(w).style.borderWidth).toBe('3px')
    expect((w.find('svg').element as SVGElement).style.inset).toBe('-3px')
  })
})

// Checkbox.kt: checkmarkStroke's width (CheckboxDefaults.StrokeWidth, 2dp, without one)
describe('MCheckbox checkmarkWidth', () => {
  it('draws a 2px checkmark by default and takes its width', () => {
    expect(path(mount(MCheckbox, { props: { modelValue: true } })).getAttribute('stroke-width')).toBe('2')
    expect(path(mount(MCheckbox, { props: { modelValue: true, checkmarkWidth: 3 } })).getAttribute('stroke-width')).toBe('3')
  })
})

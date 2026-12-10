import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MButtonGroup from '../components/MButtonGroup.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

// Springs run on rAF; give them time to settle
const settle = () => new Promise((r) => setTimeout(r, 600))
const radius = (el: Element) => (el as HTMLElement).style.borderRadius

describe('MButtonGroup', () => {
  const options = [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }, { value: 'c', label: 'Three' }]

  it("unselected buttons use ToggleButton's colors (SurfaceContainer / OnSurfaceVariant)", () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options } })
    const [on, off] = wrapper.findAll('button')
    expect(off!.classes()).toEqual(expect.arrayContaining(['bg-surface-container', 'text-on-surface-variant']))
    expect(on!.classes()).toEqual(expect.arrayContaining(['bg-primary', 'text-on-primary']))
  })

  it('connected: 8px inner corners, 4px while pressed, a pill when selected', async () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'c', options, variant: 'connected' }, attachTo: document.body })
    const [a, b, c] = wrapper.findAll('button').map((x) => x.element)
    await settle()
    expect(radius(a!)).toBe('20px 8px 8px 20px')
    expect(radius(b!)).toBe('8px')
    expect(radius(c!)).toBe('20px')
    b!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    expect(radius(b!)).toBe('4px')
  })

  it('standard: a selected button squares off', async () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options }, attachTo: document.body })
    const [a, b] = wrapper.findAll('button').map((x) => x.element)
    await settle()
    expect(radius(a!)).toBe('12px')
    expect(radius(b!)).toBe('20px')
  })

  it('standard: the pressed button grows into its neighbors', async () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: null, options }, attachTo: document.body })
    const buttons = wrapper.findAll('button').map((x) => x.element as HTMLElement)
    buttons.forEach((el) => Object.defineProperty(el, 'offsetWidth', { value: 100, configurable: true }))
    buttons[1]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    // Middle: 15% of 100 split over both sides (7.5 → 8 each, rounded), capped by the 16px padding
    expect(buttons.map((el) => el.style.width)).toEqual(['92px', '116px', '92px'])
    buttons[1]!.dispatchEvent(new PointerEvent('pointerup'))
    await settle()
    expect(buttons.map((el) => el.style.width)).toEqual(['', '', ''])
  })
})

describe('MButtonGroup selected icon', () => {
  const icon = (b: { find: (s: string) => { exists: () => boolean; text: () => string; attributes: (n: string) => string | undefined } }) => b.find('.material-symbols-outlined')
  it('no ✓ by default: the icon filled, or checkedIcon; checkmark brings the ✓ back', async () => {
    const options = [{ value: 'a', label: 'A', icon: 'work' }, { value: 'b', label: 'B', icon: 'home', checkedIcon: 'cottage' }, { value: 'c', label: 'C' }]
    const w = mount(MButtonGroup, { props: { modelValue: ['a', 'b', 'c'], multiSelect: true, options } })
    const [a, b, c] = w.findAll('button')
    expect(icon(a!).text()).toBe('work')
    expect(icon(a!).attributes('style') ?? '').toContain("'FILL' 1")
    expect(icon(b!).text()).toBe('cottage')
    expect(icon(c!).exists()).toBe(false)
    await w.setProps({ checkmark: true })
    expect(w.findAll('button').map((x) => icon(x).text())).toEqual(['check', 'check', 'check'])
    w.unmount()
  })
})

describe('MButtonGroup buttonVariant', () => {
  it("takes MToggleButton's styles, and its disabled colors", () => {
    const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', disabled: true }]
    const w = mount(MButtonGroup, { props: { modelValue: 'a', options, buttonVariant: 'outlined' } })
    const [a, b, c] = w.findAll('button')
    expect(a!.classes()).toEqual(expect.arrayContaining(['bg-inverse-surface', 'text-inverse-on-surface']))
    expect(b!.classes()).toEqual(expect.arrayContaining(['border', 'border-outline-variant', 'text-on-surface-variant']))
    expect(c!.classes()).toEqual(expect.arrayContaining(['disabled:border-outline-variant/10', 'disabled:text-on-surface/38']))
    expect(c!.classes()).not.toContain('opacity-[0.38]')
    w.unmount()
  })
  it('tonal and elevated', () => {
    const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]
    const w = mount(MButtonGroup, { props: { modelValue: 'a', options, buttonVariant: 'tonal' } })
    expect(w.findAll('button')[1]!.classes()).toContain('bg-secondary-container')
    expect(w.findAll('button')[0]!.classes()).toContain('bg-secondary')
    w.unmount()
  })
  it('text (not M3): no container and a Primary label, SecondaryContainer when selected, no disabled container', () => {
    const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', disabled: true }]
    const w = mount(MButtonGroup, { props: { modelValue: 'a', options, buttonVariant: 'text' } })
    const [a, b, c] = w.findAll('button')
    expect(a!.classes()).toEqual(expect.arrayContaining(['bg-secondary-container', 'text-on-secondary-container']))
    expect(b!.classes()).toEqual(expect.arrayContaining(['bg-transparent', 'text-primary']))
    expect(b!.classes()).not.toContain('bg-surface-container')
    expect(c!.classes()).toContain('disabled:text-on-surface/38')
    expect(c!.classes()).not.toContain('disabled:bg-on-surface/10')
    w.unmount()
  })
})

describe('MButtonGroup a11y', () => {
  const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }, { value: 'c', label: 'C' }]
  it('single select: a radio group with one tab stop, arrows select the next enabled option', async () => {
    const w = mount(MButtonGroup, { props: { modelValue: 'a', options, 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as string }) }, attachTo: document.body })
    expect(w.attributes('role')).toBe('radiogroup')
    const btns = w.findAll('button')
    expect(btns.map((b) => b.attributes('role'))).toEqual(['radio', 'radio', 'radio'])
    expect(btns.map((b) => b.attributes('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(btns.map((b) => b.attributes('tabindex'))).toEqual(['0', '-1', '-1'])
    ;(btns[0]!.element as HTMLElement).focus()
    await btns[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.props('modelValue')).toBe('c')
    expect(document.activeElement).toBe(btns[2]!.element)
    await btns[2]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.props('modelValue')).toBe('a')
    w.unmount()
  })
  it('multi select: toggle buttons, icon-only ones named by ariaLabel', () => {
    const w = mount(MButtonGroup, { props: { modelValue: ['a'], multiSelect: true, options: [{ value: 'a', icon: 'format_bold', ariaLabel: 'Bold' }] } })
    expect(w.attributes('role')).toBe('group')
    const b = w.find('button')
    expect(b.attributes('aria-pressed')).toBe('true')
    expect(b.attributes('role')).toBeUndefined()
    expect(b.attributes('aria-label')).toBe('Bold')
    w.unmount()
  })
})

describe('MButtonGroup vertical', () => {
  it('connected column: full top / bottom outer corners, 8px inside, a pill when selected', async () => {
    const options = [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }, { value: 'c', label: 'Three' }]
    const w = mount(MButtonGroup, { props: { modelValue: 'b', options, variant: 'connected', orientation: 'vertical' }, attachTo: document.body })
    await settle()
    expect(w.classes()).toContain('flex-col')
    const [a, b, c] = w.findAll('button').map((x) => x.element)
    expect(radius(a!)).toBe('20px 20px 8px 8px')
    expect(radius(b!)).toBe('20px')
    expect(radius(c!)).toBe('8px 8px 20px 20px')
    w.unmount()
  })
})

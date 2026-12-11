import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MIconButton from '../components/MIconButton.vue'

describe('MIconButton', () => {
  it('is a plain button without checked', async () => {
    const w = mount(MIconButton, { props: { icon: 'favorite' } })
    expect(w.attributes('aria-pressed')).toBeUndefined()
    await w.trigger('click')
    expect(w.emitted('update:checked')).toBeUndefined()
    expect(w.find('.material-symbols-outlined').attributes('style')).not.toContain('FILL')
  })

  it('toggles through v-model:checked', async () => {
    const w = mount(MIconButton, { props: { icon: 'favorite', checked: false } })
    expect(w.attributes('aria-pressed')).toBe('false')
    await w.trigger('click')
    expect(w.emitted('update:checked')).toEqual([[true]])
  })

  it('does not toggle while disabled', async () => {
    const w = mount(MIconButton, { props: { icon: 'favorite', checked: false, disabled: true } })
    await w.trigger('click')
    expect(w.emitted('update:checked')).toBeUndefined()
  })

  it('fills the icon and swaps to checkedIcon when checked', () => {
    const w = mount(MIconButton, { props: { icon: 'play_arrow', checkedIcon: 'pause', checked: true } })
    const icon = w.find('.material-symbols-outlined')
    expect(icon.text()).toBe('pause')
    expect(icon.attributes('style')).toContain("'FILL' 1")
  })

  it('uses the selected colors of each variant', () => {
    const cases: [string, string, string][] = [
      ['standard', 'text-[color:var(--m3-content-color,var(--color-on-surface-variant))]', 'text-primary'],
      ['filled', 'bg-surface-container', 'bg-primary'],
      ['tonal', 'bg-secondary-container', 'bg-secondary'],
      ['outlined', 'border-current', 'bg-inverse-surface'],
    ]
    for (const [variant, off, on] of cases) {
      expect(mount(MIconButton, { props: { icon: 'x', variant: variant as any, checked: false } }).classes()).toContain(off)
      expect(mount(MIconButton, { props: { icon: 'x', variant: variant as any, checked: true } }).classes()).toContain(on)
    }
  })

  it('renders a button, not a link, when it is a toggle', () => {
    const w = mount(MIconButton, { props: { icon: 'x', checked: false, to: '/somewhere' } })
    expect(w.element.tagName).toBe('BUTTON')
  })

  it('sets the toggle shape on mount with morph: round squares off when checked', () => {
    const off = mount(MIconButton, { props: { icon: 'x', checked: false, morph: true } })
    expect((off.element as HTMLElement).style.borderRadius).toBe('20px')
    const on = mount(MIconButton, { props: { icon: 'x', checked: true, morph: true } })
    expect((on.element as HTMLElement).style.borderRadius).toBe('12px')
    const square = mount(MIconButton, { props: { icon: 'x', checked: true, shape: 'squared', morph: true } })
    expect((square.element as HTMLElement).style.borderRadius).toBe('20px')
  })

  // IconToggleButton's default overload takes a static `shape`; only the `shapes` one morphs
  it('keeps a toggle static without morph, checked or pressed', async () => {
    const on = mount(MIconButton, { props: { icon: 'x', checked: true } })
    expect((on.element as HTMLElement).style.borderRadius).toBe('')
    expect(on.classes()).toContain('rounded-full')
    await on.trigger('pointerdown')
    await new Promise((r) => setTimeout(r, 50))
    expect((on.element as HTMLElement).style.borderRadius).toBe('')
  })

  // iconButtonColors() / iconToggleButtonColors() / outlined*Colors(): contentColor = LocalContentColor.current,
  // disabled at 38% of it; the vibrant ones (and a morphing toggle's defaults) are fixed roles
  describe('content color', () => {
    const LOCAL = 'text-[color:var(--m3-content-color,var(--color-on-surface-variant))]'
    const LOCAL_DISABLED = 'disabled:text-[color:color-mix(in_srgb,var(--m3-content-color,var(--color-on-surface))_38%,transparent)]'
    const classes = (props: Record<string, unknown>) => mount(MIconButton, { props: { icon: 'x', ...props } }).classes()

    it('follows the container for standard and outlined buttons and unchecked standard/outlined toggles', () => {
      for (const props of [{}, { variant: 'outlined' }, { checked: false }, { variant: 'outlined', checked: false }]) {
        const c = classes(props)
        expect(c).toContain(LOCAL)
        expect(c).toContain(LOCAL_DISABLED)
        expect(c).not.toContain('text-on-surface-variant')
      }
      expect(classes({ variant: 'outlined' })).toContain('border-current')
      // Checked keeps its selected color, disabled at 38% of the container's
      expect(classes({ checked: true })).toEqual(expect.arrayContaining(['text-primary', LOCAL_DISABLED]))
    })

    it('keeps the fixed vibrant colors with vibrant, and on a morphing toggle', () => {
      for (const props of [{ vibrant: true }, { checked: false, morph: true }, { variant: 'outlined', checked: false, morph: true }]) {
        const c = classes(props)
        expect(c).toContain('text-on-surface-variant')
        expect(c).toContain('disabled:text-on-surface/38')
        expect(c).not.toContain(LOCAL)
      }
      expect(classes({ variant: 'outlined', checked: false, morph: true })).toContain('border-outline-variant')
      // A plain button's `shapes` overload keeps iconButtonColors()
      expect(classes({ morph: true })).toContain(LOCAL)
    })

    it('leaves filled and tonal buttons on their roles', () => {
      expect(classes({ variant: 'filled' })).toEqual(expect.arrayContaining(['text-on-primary', 'disabled:text-on-surface/38']))
      expect(classes({ variant: 'tonal', checked: false })).toEqual(expect.arrayContaining(['text-on-secondary-container', 'disabled:text-on-surface/38']))
      expect(classes({ variant: 'filled' })).not.toContain(LOCAL)
    })
  })

  describe('color', () => {
    const style = (props: Record<string, unknown>) => (mount(MIconButton, { props: { icon: 'close', ...props } }).element as HTMLElement).style

    it('colors the icon of standard and outlined buttons', () => {
      expect(style({ color: '#fff' }).color).toBe('#fff')
      expect(style({ color: 'primary', variant: 'outlined' }).color).toBe('var(--color-primary)')
    })

    it('fills a filled button with the color, white or the on-role on it', () => {
      const s = style({ color: 'rgb(0 0 0 / 0.3)', variant: 'filled' })
      expect(s.backgroundColor).toBe('rgb(0 0 0 / 0.3)')
      expect(s.color).toBe('#fff')
      expect(style({ color: 'tertiary', variant: 'filled' }).color).toBe('var(--color-on-tertiary)')
    })

    it('gives a tonal button a container of the color', () => {
      expect(style({ color: 'error', variant: 'tonal' }).backgroundColor).toBe('var(--color-error-container)')
      // (happy-dom drops color-mix() backgrounds, so only the content color is checked for a CSS color)
      expect(style({ color: '#e8590c', variant: 'tonal' }).color).toBe('#e8590c')
    })

    it('contentColor recolors the icon over color', () => {
      const s = style({ color: '#fff', variant: 'filled', contentColor: '#000' })
      expect(s.color).toBe('#000')
      expect(style({ contentColor: 'on-surface' }).color).toBe('var(--color-on-surface)')
    })

    it('leaves disabled buttons and toggles to their own colors', () => {
      expect(style({ color: 'primary', disabled: true }).color).toBe('')
      expect(style({ color: 'primary', checked: false }).color).toBe('')
    })
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { h } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import MSwitch from '../components/MSwitch.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('dir')
})

function setup(modelValue = false) {
  wrapper = mount(MSwitch, {
    props: { modelValue, label: 'Wi-Fi', 'onUpdate:modelValue': (v: boolean) => wrapper!.setProps({ modelValue: v }) },
    attachTo: document.body,
  })
  const track = wrapper.find('input').element.parentElement as HTMLElement
  const thumb = track.lastElementChild as HTMLElement
  return { wrapper, track, thumb }
}

// Moves in small steps, with real time between them so the release velocity is what we mean
async function drag(track: HTMLElement, dx: number, { stepMs = 40, steps = 6, holdMs = 120 } = {}) {
  const at = (type: string, x: number) =>
    track.dispatchEvent(new PointerEvent(type, { clientX: x, pointerId: 1, button: 0, bubbles: true }))
  at('pointerdown', 100)
  for (let i = 1; i <= steps; i++) {
    await new Promise((r) => setTimeout(r, stepMs))
    at('pointermove', 100 + (dx * i) / steps)
  }
  await new Promise((r) => setTimeout(r, holdMs))
  at('pointerup', 100 + dx)
  // The browser's click after the pointerup
  track.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await wrapper!.vm.$nextTick()
}

describe('MSwitch', () => {
  it('a click toggles it', async () => {
    const { wrapper } = setup()
    await wrapper.find('label').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
  })

  it('the thumb follows a drag, past the touch slop, and settles to the closer end without a second toggle', async () => {
    const { wrapper, track, thumb } = setup()
    track.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, pointerId: 1, button: 0, bubbles: true }))
    track.dispatchEvent(new PointerEvent('pointermove', { clientX: 105, pointerId: 1, bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(thumb.style.transform).toContain('translateX(calc(0px')
    track.dispatchEvent(new PointerEvent('pointermove', { clientX: 112, pointerId: 1, bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(thumb.style.transform).toContain('translateX(calc(12px')
    expect((thumb.firstElementChild as HTMLElement).style.transform).toBe(`scale(${28 / 24})`)
    track.dispatchEvent(new PointerEvent('pointerup', { clientX: 112, pointerId: 1, bubbles: true }))
    track.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
    expect(thumb.style.transform).toContain('translateX(calc(20px')
  })

  it('released short of halfway, slowly, it goes back', async () => {
    const { wrapper, track } = setup()
    await drag(track, 12, { stepMs: 80, steps: 3 })
    // 12px is past halfway (9): on. Now from on, a slow 8px drag back (to 10) stays on
    await drag(track, -8, { stepMs: 80, steps: 3 })
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
  })

  it('a fling decides even short of halfway', async () => {
    const { wrapper, track } = setup(true)
    await drag(track, -9, { stepMs: 16, steps: 3, holdMs: 0 })
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('right to left, dragging toward the left turns it on', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    const { wrapper, track } = setup()
    await drag(track, -15)
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
  })

  it('toggles with Enter as well as Space, once per press', async () => {
    const w = mount(MSwitch, { props: { modelValue: false } })
    const input = w.find('input')
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toEqual([[true]])
    await input.trigger('keydown', { key: 'Enter', repeat: true })
    expect(w.emitted('update:modelValue')).toHaveLength(1)
    await w.setProps({ disabled: true })
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toHaveLength(1)
  })

  describe('thumb content (Compose thumbContent)', () => {
    const thumbOf = (w: VueWrapper) => (w.find('input').element.parentElement as HTMLElement).lastElementChild as HTMLElement
    const discOf = (w: VueWrapper) => thumbOf(w).firstElementChild as HTMLElement
    const iconName = (w: VueWrapper) => thumbOf(w).querySelector('.material-symbols-outlined')?.textContent?.trim()

    it('the default check is 16px (SwitchDefaults.IconSize)', () => {
      const w = mount(MSwitch, { props: { modelValue: true } })
      const icon = thumbOf(w).querySelector('.material-symbols-outlined') as HTMLElement
      expect(icon.style.fontSize).toBe('16px')
    })

    it('checkedIcon / uncheckedIcon pick the icon per state, and an unchecked icon keeps the thumb 24dp', async () => {
      const w = mount(MSwitch, { props: { modelValue: false, checkedIcon: 'dark_mode', uncheckedIcon: 'light_mode' } })
      expect(iconName(w)).toBe('light_mode')
      expect(discOf(w).style.transform).toBe('scale(1)')
      await w.setProps({ modelValue: true })
      expect(iconName(w)).toBe('dark_mode')
    })

    it('without an unchecked icon the off thumb is still 16dp', () => {
      const w = mount(MSwitch, { props: { modelValue: false } })
      expect(discOf(w).style.transform).toBe(`scale(${16 / 24})`)
      expect(iconName(w)).toBeUndefined()
    })

    it('a #thumb slot replaces the icons, gets { checked }, and makes the off thumb 24dp', async () => {
      const w = mount(MSwitch, {
        props: { modelValue: false },
        slots: { thumb: ({ checked }: { checked: boolean }) => h('i', { class: 'custom' }, checked ? 'on' : 'off') },
      })
      expect(thumbOf(w).querySelector('.custom')?.textContent).toBe('off')
      expect(discOf(w).style.transform).toBe('scale(1)')
      await w.setProps({ modelValue: true })
      expect(thumbOf(w).querySelector('.custom')?.textContent).toBe('on')
      expect(thumbOf(w).querySelector('.material-symbols-outlined')).toBeNull()
    })
  })

  // happy-dom has no layout, so the geometry is worked out from the classes and inline transforms, the way a browser
  // would: the track's 2px border, the thumb box's start-* offset, its 24px size, its translateX and every scale
  // between the box and the icon. Compose (Switch.kt ThumbNode): the thumb is centered at SwitchHeight / 2 + offset
  // (16dp off, 36dp on, of the 52dp track) at every size, and its content is centered in it (Alignment.Center), 16dp
  describe('thumb and icon geometry, every state', () => {
    const BORDER = 2
    const SPACING: Record<string, number> = { '0': 0, '0.5': 2, '1': 4, '1.5': 6, '2': 8 }
    const px = (el: HTMLElement, re: RegExp) => Number(re.exec(el.style.transform)?.[1] ?? 0)
    function geometry(w: VueWrapper) {
      const track = w.find('input').element.parentElement as HTMLElement
      const box = track.lastElementChild as HTMLElement
      const start = /(?:^|\s)start-([\d.]+)(?:\s|$)/.exec(box.className)?.[1]
      expect(start, 'thumb box placed with a logical start-* offset').toBeDefined()
      expect(box.className).toMatch(/(?:^|\s)h-6(?:\s|$)/)
      expect(box.className).toMatch(/(?:^|\s)w-6(?:\s|$)/)
      expect(box.style.transform).toContain('var(--m3-dir, 1)')
      const boxCenter = BORDER + SPACING[start!]! + 12 + px(box, /translateX\(calc\(([\d.-]+)px/)
      const disc = box.firstElementChild as HTMLElement
      const discScale = px(disc, /scale\(([\d.]+)\)/) || 1
      const icon = box.querySelector('.material-symbols-outlined') as HTMLElement | null
      // Every scale from the icon up to (and including) the box: the icon's size is 16 times their product
      let iconScale = 1
      for (let el: HTMLElement | null = icon; el && el !== track; el = el.parentElement) {
        const m = /scale\(([\d.]+)\)/.exec(el.style.transform)
        if (m) iconScale *= Number(m[1])
      }
      return { boxCenter, discDiameter: 24 * discScale, iconSize: icon ? 16 * iconScale : null, iconInBox: !!icon && box.className.includes('items-center') && box.className.includes('justify-center') }
    }
    async function press(w: VueWrapper) {
      w.find('label').element.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))
      await w.vm.$nextTick()
    }

    const cases = [
      { name: 'off, no icon', props: { modelValue: false }, center: 16, disc: 16, icon: null },
      { name: 'on, check', props: { modelValue: true }, center: 36, disc: 24, icon: 16 },
      { name: 'off, unchecked icon', props: { modelValue: false, uncheckedIcon: 'close' }, center: 16, disc: 24, icon: 16 },
      { name: 'on, checked icon', props: { modelValue: true, checkedIcon: 'dark_mode' }, center: 36, disc: 24, icon: 16 },
    ]
    for (const dir of ['ltr', 'rtl'] as const) {
      for (const c of cases) {
        it(`${dir}, ${c.name}: rest, pressed and disabled`, async () => {
          document.documentElement.setAttribute('dir', dir)
          const w = mount(MSwitch, { props: c.props, attachTo: document.body })
          let g = geometry(w)
          expect(g).toEqual({ boxCenter: c.center, discDiameter: c.disc, iconSize: c.icon, iconInBox: c.icon !== null })
          await press(w)
          g = geometry(w)
          // Pressed: the disc grows to 28dp about the same center; the icon doesn't grow with it
          expect(g).toEqual({ boxCenter: c.center, discDiameter: 28, iconSize: c.icon, iconInBox: c.icon !== null })
          await w.setProps({ disabled: true })
          w.find('label').element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
          await w.vm.$nextTick()
          g = geometry(w)
          expect(g).toEqual({ boxCenter: c.center, discDiameter: c.disc, iconSize: c.icon, iconInBox: c.icon !== null })
          w.unmount()
        })
      }
    }

    it('the 40dp state layer is centered on the thumb (StateLayerSize, ripple radius 20dp)', async () => {
      for (const on of [false, true]) {
        const w = mount(MSwitch, { props: { modelValue: on } })
        const track = w.find('input').element.parentElement as HTMLElement
        const box = track.lastElementChild as HTMLElement
        const layer = track.querySelector('.h-10.w-10') as HTMLElement
        const start = -SPACING[/-start-([\d.]+)/.exec(layer.className)![1]!]!
        const layerCenter = BORDER + start + 20 + px(layer, /translateX\(calc\(([\d.-]+)px/)
        expect(layerCenter).toBe(geometry(w).boxCenter)
        expect(box).toBeTruthy()
        w.unmount()
      }
    })

    it('the on thumb has no shadow (Compose draws the handle with background only, no elevation)', () => {
      const w = mount(MSwitch, { props: { modelValue: true } })
      const box = (w.find('input').element.parentElement as HTMLElement).lastElementChild as HTMLElement
      expect(box.outerHTML).not.toMatch(/shadow-/)
      w.unmount()
    })
  })
})

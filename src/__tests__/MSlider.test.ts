import { describe, it, expect, afterEach, beforeAll, afterAll } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSlider from '../components/MSlider.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

// happy-dom has no layout: the slider's track is 880px long (the docs' Volume slider in the bug report)
const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('touch-none') ? 880 : 0 },
  })
})
afterAll(() => Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth))

// The track's pieces (inactive/active) and its end dots, in template order
const track = (w: VueWrapper) => w.find('.touch-none')
const bar = (w: VueWrapper) => track(w).element.firstElementChild as HTMLElement
const pieces = (w: VueWrapper) => [...bar(w).children].filter((c) => !c.classList.contains('rounded-full')) as HTMLElement[]
const endDot = (w: VueWrapper) => [...bar(w).children].filter((c) => c.classList.contains('rounded-full')).at(-1) as HTMLElement
const startDot = (w: VueWrapper) => [...bar(w).children].filter((c) => c.classList.contains('rounded-full'))[0] as HTMLElement

describe('MSlider', () => {
  it('shows the end dot while there is room for it in the inactive piece', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 90 } })
    await nextTick()
    expect(endDot(wrapper).style.opacity).toBe('1')
    expect(pieces(wrapper)[1]!.style.width).not.toBe('0px')
  })

  it('hides the end dot once it no longer fits in the inactive piece, instead of leaving it in the thumb gap', async () => {
    // 98 of 880px: an 11.6px piece, shorter than the dot's 12px inset + its radius
    wrapper = mount(MSlider, { props: { modelValue: 98 } })
    await nextTick()
    expect(endDot(wrapper).style.opacity).toBe('0')
    // The piece itself is still longer than its corner, so it stays (Compose draws it too)
    expect(pieces(wrapper)[1]!.style.width).not.toBe('0px')
  })

  it('drops the inactive piece once it is shorter than its corner, like Compose', async () => {
    // 99: a 3.2px piece
    wrapper = mount(MSlider, { props: { modelValue: 99 } })
    await nextTick()
    expect(pieces(wrapper)[1]!.style.width).toBe('0px')
    expect(endDot(wrapper).style.opacity).toBe('0')
  })

  it('applies the same to both ends of a range slider', async () => {
    wrapper = mount(MSlider, { props: { variant: 'range', modelValue: [1, 99] } })
    await nextTick()
    const [before, , after] = pieces(wrapper)
    expect(before!.style.width).toBe('0px')
    expect(after!.style.width).toBe('0px')
    expect(startDot(wrapper).style.opacity).toBe('0')
    expect(endDot(wrapper).style.opacity).toBe('0')
  })

  it('keeps both dots of a range slider away from the ends', async () => {
    wrapper = mount(MSlider, { props: { variant: 'range', modelValue: [20, 80] } })
    await nextTick()
    expect(startDot(wrapper).style.opacity).toBe('1')
    expect(endDot(wrapper).style.opacity).toBe('1')
  })

  describe('dragging', () => {
    // The track is 100px long from 0. Where the thumb is, read off the active piece, which ends at it (happy-dom
    // drops the thumb's own clamp() left)
    // (a discrete slider's steps sit between the end corners: calc(8px + (100% - 16px) * fraction))
    const thumbLeft = (w: VueWrapper) => {
      const width = pieces(w)[0]!.style.width
      const discrete = /\* ([\d.]+)\)/.exec(width)
      return discrete ? Number(discrete[1]) * 100 : Number(/clamp\([^,]+, ([\d.]+)%/.exec(width)![1])
    }
    const mountSingle = (props: Record<string, unknown>) => {
      const w = mount(MSlider, {
        props: { modelValue: 1, min: 1, max: 30, ...props, 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as number }) },
        attachTo: document.body,
      })
      ;(track(w).element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 46, right: 100, bottom: 46, x: 0, y: 0, toJSON() {} })
      return w
    }

    it('follows the pointer smoothly while dragging, emitting stepped values, and settles on the step when released', async () => {
      wrapper = mountSingle({})
      track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 20, bubbles: true }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 51 }))
      await nextTick()
      // 51% of 1–30 is 15.79: the value snaps to 16, the thumb stays under the pointer
      expect(wrapper.props('modelValue')).toBe(16)
      expect(thumbLeft(wrapper)).toBeCloseTo(51, 5)
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 51 }))
      await nextTick()
      expect(thumbLeft(wrapper)).toBeCloseTo((15 / 29) * 100, 5)
    })

    it('snaps from step to step with stops, like a discrete slider', async () => {
      wrapper = mountSingle({ stops: true })
      track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 20, bubbles: true }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 51 }))
      await nextTick()
      expect(thumbLeft(wrapper)).toBeCloseTo((15 / 29) * 100, 5)
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 51 }))
    })
  })

  describe('range', () => {
    // The track is 100px long from 0 for the pointer
    const press = async (w: VueWrapper, at: number, moves: number[] = []) => {
      const el = track(w).element as HTMLElement
      el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 46, right: 100, bottom: 46, x: 0, y: 0, toJSON() {} })
      el.dispatchEvent(new PointerEvent('pointerdown', { clientX: at, bubbles: true }))
      await nextTick()
      for (const x of moves) {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: x }))
        await nextTick()
      }
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: moves.at(-1) ?? at }))
    }
    // A v-model the component updates, as a parent would
    const mountRange = (value: [number, number]) => {
      const w = mount(MSlider, {
        props: { variant: 'range', modelValue: value, 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as [number, number] }) },
        attachTo: document.body,
      })
      return w
    }
    const last = (w: VueWrapper) => (w.emitted('update:modelValue') as unknown[][]).at(-1)![0]

    it('moves the end thumb for a press past two overlapping thumbs, keeping the pair ordered', async () => {
      wrapper = mountRange([50, 50])
      await press(wrapper, 70)
      expect(last(wrapper)).toEqual([50, 70])
      await press(wrapper, 30)
      expect(last(wrapper)).toEqual([30, 70])
    })

    it('picks the thumb by the drag direction on two overlapping thumbs', async () => {
      wrapper = mountRange([50, 50])
      await press(wrapper, 50, [40, 30])
      expect(last(wrapper)).toEqual([30, 50])
      await wrapper.setProps({ modelValue: [50, 50] })
      await press(wrapper, 50, [60, 75])
      expect(last(wrapper)).toEqual([50, 75])
    })

    it('never lets a dragged thumb pass the other one', async () => {
      wrapper = mountRange([20, 60])
      await press(wrapper, 22, [40, 90])
      expect(last(wrapper)).toEqual([60, 60])
      await wrapper.setProps({ modelValue: [20, 60] })
      await press(wrapper, 58, [10])
      expect(last(wrapper)).toEqual([20, 20])
    })

    it('makes each thumb a slider of its own, moved by its keys within the other', async () => {
      wrapper = mountRange([20, 60])
      const thumbs = wrapper.findAll('[role=slider]')
      expect(thumbs).toHaveLength(2)
      expect(thumbs.map((t) => t.attributes('aria-label'))).toEqual(['Range start', 'Range end'])
      expect(thumbs[0]!.attributes('aria-valuemax')).toBe('60')
      expect(thumbs[1]!.attributes('aria-valuemin')).toBe('20')
      await thumbs[1]!.trigger('keydown', { key: 'ArrowRight' })
      expect(last(wrapper)).toEqual([20, 61])
      await thumbs[1]!.trigger('keydown', { key: 'Home' })
      expect(last(wrapper)).toEqual([20, 20])
      await thumbs[0]!.trigger('keydown', { key: 'ArrowRight' })
      expect(last(wrapper)).toEqual([20, 20])
      await thumbs[0]!.trigger('keydown', { key: 'Home' })
      expect(last(wrapper)).toEqual([0, 20])
      expect(wrapper.find('[role=group]').exists()).toBe(true)
    })

    it('rings a thumb focused from the keyboard, not one a press focuses', async () => {
      wrapper = mountRange([20, 60])
      await press(wrapper, 70)
      await nextTick()
      const thumbs = wrapper.findAll('[role=slider]')
      expect(document.activeElement).toBe(thumbs[1]!.element)
      expect(thumbs[1]!.classes()).not.toContain('ring-2')
      // The keys after a press bring the ring back, as browsers do
      await thumbs[1]!.trigger('keydown', { key: 'ArrowLeft' })
      expect(thumbs[1]!.classes()).toContain('ring-2')
      // Tabbing to the other thumb
      ;(thumbs[0]!.element as HTMLElement).focus()
      await nextTick()
      expect(thumbs[0]!.classes()).toContain('ring-2')
      expect(thumbs[1]!.classes()).not.toContain('ring-2')
    })

    it('rings a thumb in the slider\'s own color', () => {
      wrapper = mount(MSlider, { props: { variant: 'range', modelValue: [20, 60], color: 'tertiary' } })
      const ring = (wrapper.find('[role=slider]').element as HTMLElement).style.getPropertyValue('--tw-ring-color')
      expect(ring).toBe('var(--color-tertiary)')
    })
  })
})

describe('MSlider vertical sizing', () => {
  it('takes the height it is given: 160px only as a shrinkable basis, no forced minimum', () => {
    wrapper = mount(MSlider, { props: { modelValue: 50, orientation: 'vertical' } })
    const style = (track(wrapper).element as HTMLElement).style
    expect(parseFloat(style.minHeight)).toBe(0)
    expect(style.flex).toBe('1 1 160px')
    expect(style.height).toBe('')
    expect(track(wrapper).element.parentElement!.classList.contains('min-h-0')).toBe(true)
  })
})

// The M3 re-audit against Compose's Slider.kt / SliderWithTrackIconsSample and the tier tokens (md.comp.slider.*)
describe('MSlider M3 details', () => {
  const icon = (w: VueWrapper, key: 'start' | 'end') => w.find(`[data-slider-icon="${key}"]`)
  const iconStyle = (w: VueWrapper, key: 'start' | 'end') => (icon(w, key).element as HTMLElement).style
  const thumb = (w: VueWrapper) => track(w).element.children[1] as HTMLElement
  const mockRect = (w: VueWrapper) => {
    ;(track(w).element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, width: 880, height: 48, right: 880, bottom: 48, x: 0, y: 0, toJSON() {} })
  }

  it('puts the start icon 10px into the active piece, in activeTickColor', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50, size: 'md', icon: 'volume_up' } })
    await nextTick()
    expect(iconStyle(wrapper, 'start').left).toBe('10px')
    // A 24px icon (md) centered on the 40px track
    expect(iconStyle(wrapper, 'start').top).toBe('8px')
    expect(iconStyle(wrapper, 'start').color).toBe('var(--color-secondary-container)')
  })

  it('moves the start icon past the thumb, onto the inactive piece and recolored, once the active one is too short', async () => {
    // 4 of 880: the thumb at 35.2px, an active piece of 27.2px, shorter than the 24px icon + 2 x 10px
    wrapper = mount(MSlider, { props: { modelValue: 4, size: 'md', icon: 'volume_up' } })
    await nextTick()
    expect(parseFloat(iconStyle(wrapper, 'start').left)).toBeCloseTo(35.2 + 8 + 10, 5)
    expect(iconStyle(wrapper, 'start').color).toBe('var(--color-primary)')
    await wrapper.setProps({ modelValue: 50 })
    expect(iconStyle(wrapper, 'start').left).toBe('10px')
  })

  it('draws an end icon at the end of the inactive piece, before the thumb once that is too short, instead of the end stop indicator', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50, size: 'md', endIcon: 'volume_off' } })
    await nextTick()
    expect(iconStyle(wrapper, 'end').left).toBe(`${880 - 10 - 24}px`)
    expect(iconStyle(wrapper, 'end').color).toBe('var(--color-primary)')
    expect(endDot(wrapper).style.opacity).toBe('0')
    // 97: an inactive piece of 18.4px
    await wrapper.setProps({ modelValue: 97 })
    expect(parseFloat(iconStyle(wrapper, 'end').left)).toBeCloseTo(853.6 - 8 - 10 - 24, 5)
    expect(iconStyle(wrapper, 'end').color).toBe('var(--color-secondary-container)')
  })

  it('takes the M3 size tier tokens: track, corner, handle and touch target', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50, size: 'lg' } })
    const bar = track(wrapper).element.firstElementChild as HTMLElement
    expect(bar.style.height).toBe('56px')
    expect(bar.style.borderRadius).toBe('16px')
    expect(thumb(wrapper).style.height).toBe('68px')
    expect(thumb(wrapper).style.width).toBe('4px')
    expect((track(wrapper).element as HTMLElement).style.height).toBe('68px')
    await wrapper.setProps({ size: 'xl' })
    expect(bar.style.height).toBe('96px')
    expect(bar.style.borderRadius).toBe('28px')
    expect(thumb(wrapper).style.height).toBe('108px')
    await wrapper.setProps({ size: 'xs' })
    // 48px minimum touch target
    expect((track(wrapper).element as HTMLElement).style.height).toBe('48px')
  })

  it('leaves 6px between the handle\'s edge and the track (2px half handle + 6px from its center)', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50 } })
    await nextTick()
    expect(pieces(wrapper)[0]!.style.width).toMatch(/- 8px\)$/)
    expect(pieces(wrapper)[1]!.style.width).toMatch(/- 8px\)$/)
  })

  it('narrows the pressed handle to half its width without growing its height', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50 }, attachTo: document.body })
    mockRect(wrapper)
    track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 440, bubbles: true }))
    await nextTick()
    expect(thumb(wrapper).style.transform).toContain('scaleX(0.5)')
    expect(thumb(wrapper).style.transform).not.toContain('scaleY')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 440 }))
  })

  it('centers the stop indicator a corner in from the track\'s end', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50 } })
    expect(endDot(wrapper).style.right).toBe('6px')
    await wrapper.setProps({ size: 'xl' })
    expect(endDot(wrapper).style.right).toBe('26px')
  })

  it('keeps the stop indicators on a discrete slider, and colors its ticks by the piece they are on', async () => {
    wrapper = mount(MSlider, { props: { variant: 'range', modelValue: [20, 60], step: 10, stops: true } })
    await nextTick()
    const ticks = wrapper.findAll('[data-slider-tick]').map((t) => t.element as HTMLElement)
    // 10 … 90 but the two under the thumbs; the steps sit between the end corners
    expect(ticks).toHaveLength(7)
    expect(ticks[0]!.style.left).toBe('calc(8px + (100% - 16px) * 0.1)')
    expect(ticks.map((t) => t.style.backgroundColor)).toEqual([
      'var(--color-primary)',
      'var(--color-secondary-container)', 'var(--color-secondary-container)', 'var(--color-secondary-container)',
      'var(--color-primary)', 'var(--color-primary)', 'var(--color-primary)',
    ])
    const dots = [...bar(wrapper).children].filter((c) => c.classList.contains('rounded-full') && !c.hasAttribute('data-slider-tick')) as HTMLElement[]
    expect(dots.map((d) => d.style.opacity)).toEqual(['1', '1'])
  })

  it('shows the value indicator in label large, 12px beyond the handle', async () => {
    wrapper = mount(MSlider, { props: { modelValue: 50, showTooltip: true }, attachTo: document.body })
    mockRect(wrapper)
    track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 440, bubbles: true }))
    await nextTick()
    const label = wrapper.find('.bg-inverse-surface')
    expect(label.classes()).toContain('text-label-large')
    expect((label.element as HTMLElement).style.bottom).toBe('calc(50% + 34px)')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 440 }))
  })
})

// Compose's Slider.kt: onValueChangeFinished, VerticalSlider(topToBottom = true), the thumb/track lambdas
describe('MSlider Compose parity (round 2)', () => {
  const rect = (w: VueWrapper, r: { width: number; height: number }) => {
    ;(track(w).element as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: r.width, bottom: r.height, x: 0, y: 0, toJSON() {}, ...r })
  }
  const mountModel = (props: Record<string, unknown>) => {
    const w: VueWrapper = mount(MSlider, {
      props: { modelValue: 50, ...props, 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as number }) },
      attachTo: document.body,
    })
    return w
  }

  it('emits change once when a drag is released, with the final value (onValueChangeFinished)', async () => {
    wrapper = mountModel({})
    rect(wrapper, { width: 100, height: 46 })
    track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 20, bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 30 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 42 }))
    expect(wrapper.emitted('change')).toBeUndefined()
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 42 }))
    expect(wrapper.emitted('change')).toEqual([[42]])
  })

  it('emits change on key up after each key step', async () => {
    wrapper = mountModel({})
    await track(wrapper).trigger('keydown', { key: 'ArrowRight' })
    await track(wrapper).trigger('keyup', { key: 'ArrowRight' })
    expect(wrapper.emitted('change')).toEqual([[51]])
    await track(wrapper).trigger('keyup', { key: 'a' })
    expect(wrapper.emitted('change')).toHaveLength(1)
  })

  // Slider.kt slideOnKeyEvents: PageUp/PageDown move (actualSteps / 10).coerceIn(1, 10) steps, and KeyUp finishes
  it('moves a page (a tenth of the steps, 1 to 10) with Page Up/Down, and emits change on key up', async () => {
    wrapper = mountModel({})
    await track(wrapper).trigger('keydown', { key: 'PageUp' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([60])
    await track(wrapper).trigger('keyup', { key: 'PageUp' })
    expect(wrapper.emitted('change')).toEqual([[60]])
    await nextTick()
    await track(wrapper).trigger('keydown', { key: 'PageDown' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([50])
    // 0–10 by 1: a tenth is one step
    const small = mount(MSlider, { props: { modelValue: 5, max: 10 } })
    await track(small).trigger('keydown', { key: 'PageUp' })
    expect(small.emitted('update:modelValue')![0]).toEqual([6])
    small.unmount()
  })

  it('moves a top-to-bottom vertical slider up with Page Up, like its up arrow', async () => {
    wrapper = mountModel({ orientation: 'vertical' })
    await track(wrapper).trigger('keydown', { key: 'PageUp' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([40])
  })

  it('puts a vertical slider\'s minimum at the top by default, like VerticalSlider(topToBottom = true)', async () => {
    wrapper = mountModel({ orientation: 'vertical' })
    rect(wrapper, { width: 48, height: 200 })
    track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientY: 50, bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientY: 50 }))
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([25])
    // Laid out from the top (not mirrored with scaleY(-1): Chrome left stray pixels in the mirrored box), and up
    // moves the thumb up: toward the minimum
    expect(track(wrapper).classes()).not.toContain('-scale-y-100')
    expect(track(wrapper).html()).not.toContain('scaleY(-1)')
    await nextTick()
    const indicator = wrapper.find('[data-slider-value-indicator]')
    if (indicator.exists()) expect(indicator.attributes('style')).toContain('top:')
    await nextTick()
    await track(wrapper).trigger('keydown', { key: 'ArrowUp' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([24])
  })

  it('keeps the minimum at the bottom with topToBottom false', async () => {
    wrapper = mountModel({ orientation: 'vertical', topToBottom: false })
    rect(wrapper, { width: 48, height: 200 })
    track(wrapper).element.dispatchEvent(new PointerEvent('pointerdown', { clientY: 50, bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientY: 50 }))
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([75])
    expect(track(wrapper).classes()).not.toContain('-scale-y-100')
    await nextTick()
    await track(wrapper).trigger('keydown', { key: 'ArrowUp' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([76])
  })

  it('renders a #thumb slot in place of the bar, with its state', () => {
    wrapper = mount(MSlider, {
      props: { modelValue: 30 },
      slots: { thumb: '<template #thumb="{ value, index }"><b class="my-thumb">{{ value }}/{{ index }}</b></template>' },
    })
    expect(wrapper.find('.my-thumb').text()).toBe('30/0')
    expect(wrapper.find('[data-slider-thumb]').exists()).toBe(true)
  })

  it('renders a #thumb slot in each thumb of a range', () => {
    wrapper = mount(MSlider, {
      props: { modelValue: [20, 70], variant: 'range' },
      slots: { thumb: '<template #thumb="{ value, index }"><b class="my-thumb">{{ value }}/{{ index }}</b></template>' },
    })
    expect(wrapper.findAll('.my-thumb').map((x) => x.text())).toEqual(['20/0', '70/1'])
  })

  it('renders a #track slot instead of the pieces, dots and ticks', () => {
    wrapper = mount(MSlider, {
      props: { modelValue: [20, 70], variant: 'range', stops: true, step: 10 },
      slots: { track: '<template #track="{ startPercent, endPercent }"><i class="my-track">{{ startPercent }}-{{ endPercent }}</i></template>' },
    })
    expect(wrapper.find('.my-track').text()).toBe('20-70')
    expect(bar(wrapper).children).toHaveLength(1)
  })
})

// Chrome left stray pixels of the handle's end (it reaches past a large track) and of the value indicator along
// their path while dragging: both moved at fractional pixels inside the slider's own layer. On a layer of their own,
// moving them never repaints the slider's
describe('MSlider moving parts on their own layer', () => {
  it('gives the handle and the value indicator will-change: transform', async () => {
    const w = mount(MSlider, { props: { modelValue: 40, size: 'lg', showTooltip: true }, attachTo: document.body })
    const handle = w.findAll('div').find((d) => (d.attributes('style') ?? '').includes('translateY(-50%) scaleX('))!
    expect(handle.attributes('style')).toContain('will-change: transform')
    track(w).element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, bubbles: true }))
    await nextTick()
    expect(w.find('[data-slider-value-indicator]').attributes('style')).toContain('will-change: transform')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 10 }))
    w.unmount()
  })

  it('puts each piece of the track on its own layer (their antialiased edge was left behind while they resized)', () => {
    for (const props of [{ modelValue: 40 }, { modelValue: 40, variant: 'centered', min: -50, max: 50 }, { modelValue: [20, 60] }]) {
      const w = mount(MSlider, { props: { size: 'md', ...props } as never })
      const pieces = w.findAll('div').filter((d) => /width: calc\(/.test(d.attributes('style') ?? '') && (d.attributes('style') ?? '').includes('background-color'))
      expect(pieces.length).toBeGreaterThanOrEqual(2)
      for (const piece of pieces) expect(piece.attributes('style')).toContain('will-change: transform')
      w.unmount()
    }
  })

  it('centers the track without a transform (the fill repainted inside it left stray pixels at its edge)', () => {
    for (const orientation of ['horizontal', 'vertical'] as const) {
      const w = mount(MSlider, { props: { modelValue: 40, size: 'md', orientation } })
      const box = w.findAll('div').find((d) => /(top|left): calc\(50% - 20px\)/.test(d.attributes('style') ?? ''))
      expect(box, orientation).toBeTruthy()
      expect(box!.attributes('style')).not.toContain('transform')
      w.unmount()
    }
  })
})

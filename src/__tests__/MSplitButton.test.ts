import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSplitButton from '../components/MSplitButton.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  delete document.documentElement.dataset.m3Motion
  document.body.innerHTML = ''
})

function make(props: Record<string, unknown> = {}) {
  wrapper = mount(MSplitButton, {
    props: { label: 'Save', items: [{ label: 'Save as' }], ...props },
    attachTo: document.body,
  })
  const [leading, trailing] = wrapper.findAll('button').map((b) => b.element as HTMLButtonElement)
  return { leading: leading!, trailing: trailing! }
}

const radius = (el: HTMLElement, corner: string) => el.style.getPropertyValue(`border-${corner}-radius`)
const pointer = (el: HTMLElement, type: string, pointerType = 'mouse') =>
  el.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: type !== 'pointerenter' && type !== 'pointerleave' }))

describe('MSplitButton inner-corner morph', () => {
  it('rests at InnerCornerCornerSize with a pill outer edge, written as logical corners', () => {
    const { leading, trailing } = make()
    // sm: ContainerHeight 40 → outer 20, inner 4
    expect(radius(leading, 'start-start')).toBe('20px')
    expect(radius(leading, 'end-start')).toBe('20px')
    expect(radius(leading, 'start-end')).toBe('4px')
    expect(radius(leading, 'end-end')).toBe('4px')
    expect(radius(trailing, 'start-start')).toBe('4px')
    expect(radius(trailing, 'end-start')).toBe('4px')
    expect(radius(trailing, 'start-end')).toBe('20px')
    expect(leading.getAttribute('style') ?? '').not.toContain('border-radius:')
  })

  it('a pressed or hovered half opens its inner corners to the pressed/hovered size', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const { leading, trailing } = make({ size: 'lg' })
    pointer(leading, 'pointerdown')
    await nextTick()
    expect(radius(leading, 'start-end')).toBe('20px')
    expect(radius(trailing, 'start-start')).toBe('8px')
    pointer(leading, 'pointerup')
    await nextTick()
    expect(radius(leading, 'start-end')).toBe('8px')

    pointer(trailing, 'pointerenter')
    await nextTick()
    expect(radius(trailing, 'start-start')).toBe('20px')
    expect(radius(leading, 'start-end')).toBe('8px')
    pointer(trailing, 'pointerleave')
    await nextTick()
    expect(radius(trailing, 'start-start')).toBe('8px')
  })

  it('a finger does not hover', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const { leading } = make({ size: 'xs' })
    pointer(leading, 'pointerenter', 'touch')
    await nextTick()
    expect(radius(leading, 'start-end')).toBe('4px')
  })

  it('Enter and Space press too', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const { leading } = make({ size: 'xl' })
    leading.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(radius(leading, 'start-end')).toBe('20px')
    leading.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(radius(leading, 'start-end')).toBe('12px')
  })

  it('open makes the trailing button a circle with a checked layer; a press still wins over it', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const { trailing } = make()
    trailing.click()
    await nextTick()
    expect(radius(trailing, 'start-start')).toBe('20px')
    expect(radius(trailing, 'start-end')).toBe('20px')
    expect(trailing.querySelector('[data-checked-layer]')).not.toBeNull()
    pointer(trailing, 'pointerdown')
    await nextTick()
    expect(radius(trailing, 'start-start')).toBe('12px')
    pointer(trailing, 'pointerup')
    await nextTick()
    expect(radius(trailing, 'start-start')).toBe('20px')
  })

  it('press morphs on the spring, open/close on the CSS transition (data-morph), never both', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { trailing } = make()
      pointer(trailing, 'pointerdown')
      await nextTick()
      // Spring path: no CSS transition on the radius, value gets there over frames
      expect(trailing.hasAttribute('data-morph')).toBe(false)
      await vi.waitFor(() => expect(radius(trailing, 'start-start')).toBe('12px'), { timeout: 2000, interval: 20 })
      expect(trailing.hasAttribute('data-morph')).toBe(false)
      pointer(trailing, 'pointerup')
      trailing.click()
      await nextTick()
      // Open: jumps to the circle at once under data-morph, the CSS transition animates it
      expect(trailing.hasAttribute('data-morph')).toBe(true)
      expect(radius(trailing, 'start-start')).toBe('20px')
      vi.advanceTimersByTime(300)
      pointer(trailing, 'pointerdown')
      await nextTick()
      await vi.waitFor(() => expect(radius(trailing, 'start-start')).toBe('12px'), { timeout: 2000, interval: 20 })
      expect(trailing.hasAttribute('data-morph')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('MSplitButton tokens', () => {
  it('xs/sm trailing button is 48 wide (13 + 22 + 13, TrailingButtonMinWidth)', () => {
    expect(make({ size: 'xs' }).trailing.className).toContain('w-12')
    wrapper!.unmount()
    expect(make({ size: 'sm' }).trailing.className).toContain('w-12')
  })

  it('leading padding is asymmetric on xs/sm (LeadingButtonLeadingSpace/TrailingSpace)', () => {
    const xs = make({ size: 'xs' }).leading.className.split(' ')
    expect(xs).toEqual(expect.arrayContaining(['ps-3', 'pe-2.5']))
    wrapper!.unmount()
    const sm = make({ size: 'sm' }).leading.className.split(' ')
    expect(sm).toEqual(expect.arrayContaining(['ps-4', 'pe-3']))
  })

  it('text style and icon spacing follow ButtonDefaults.textStyleFor / iconSpacingFor', () => {
    const cases = [
      ['xs', 'text-label-large', 'gap-1'],
      ['sm', 'text-label-large', 'gap-2'],
      ['md', 'text-title-medium', 'gap-2'],
      ['lg', 'text-headline-small', 'gap-3'],
      ['xl', 'text-headline-large', 'gap-4'],
    ]
    for (const [size, text, gap] of cases) {
      const cls = make({ size }).leading.className.split(' ')
      expect(cls).toEqual(expect.arrayContaining([text, gap]))
      wrapper!.unmount()
      wrapper = undefined
    }
  })

  it('outlined border is OutlineVariant; hover is a state layer, not a recolor', () => {
    const { leading } = make({ variant: 'outlined' })
    const cls = leading.className.split(' ')
    expect(cls).toContain('border-outline-variant')
    expect(cls).not.toContain('border-outline')
    expect(cls).toContain('enabled:hover:before:opacity-[0.08]')
    expect(leading.className).not.toMatch(/hover:bg-|brightness/)
  })
})

// SplitButton.kt TrailingButton: Modifier.horizontalCenterOptically(shape); AnimatedShape.kt offset() =
// 0.11 × (avg start corners − avg end corners), corners capped at height/2, rounded, placed relative to direction.
describe('MSplitButton trailing button (Compose TrailingButton)', () => {
  const optical = (el: HTMLElement) => (el.querySelector('[data-optical]') as HTMLElement | null)?.style.getPropertyValue('translate')

  it('centers its content optically, toward the flatter inner side, and not at all as a circle', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    // sm: inner 4, outer 20 → 0.11 × (4 − 20) = −1.76 → −2
    let { trailing } = make()
    expect(optical(trailing)).toBe('calc(-2px * var(--m3-dir, 1)) 0')
    // Hovered: inner 12 → 0.11 × (12 − 20) = −0.88 → −1
    pointer(trailing, 'pointerenter')
    await nextTick()
    expect(optical(trailing)).toBe('calc(-1px * var(--m3-dir, 1)) 0')
    pointer(trailing, 'pointerleave')
    await nextTick()
    trailing.click()
    await nextTick()
    // Open: a circle, symmetric
    expect(optical(trailing)).toBe('calc(0px * var(--m3-dir, 1)) 0')
    wrapper!.unmount()
    // xl: inner 12, outer 68 → 0.11 × (12 − 68) = −6.16 → −6
    ;({ trailing } = make({ size: 'xl' }))
    expect(optical(trailing)).toBe('calc(-6px * var(--m3-dir, 1)) 0')
  })

  it('trailing-action: a plain action button, no menu and never checked (TrailingButton(onClick))', async () => {
    const { trailing } = make({ trailingAction: true, trailingIcon: 'expand_more', trailingLabel: 'More options' })
    expect(trailing.getAttribute('aria-haspopup')).toBeNull()
    expect(trailing.getAttribute('aria-expanded')).toBeNull()
    expect(trailing.getAttribute('aria-label')).toBe('More options')
    expect(trailing.textContent).toContain('expand_more')
    trailing.click()
    await nextTick()
    expect(wrapper!.emitted('trailing-click')).toHaveLength(1)
    expect(trailing.querySelector('[data-checked-layer]')).toBeNull()
    expect(document.body.textContent).not.toContain('Save as')
  })

  it('takes any leading and trailing content (SplitButtonLayout)', async () => {
    wrapper = mount(MSplitButton, {
      slots: { leading: '<img class="avatar" alt="">Send to Ana', trailing: '<span class="custom-trailing">{{ params.open }}</span>' },
      attachTo: document.body,
    })
    const [leading, trailing] = wrapper.findAll('button')
    expect(leading!.find('.avatar').exists()).toBe(true)
    expect(leading!.text()).toBe('Send to Ana')
    expect(trailing!.find('.custom-trailing').text()).toBe('false')
  })
})

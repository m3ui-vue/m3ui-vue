import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MCard from '../components/MCard.vue'
import MButton from '../components/MButton.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const classes = (w: VueWrapper) => w.element.className.split(/\s+/)

// Values from androidx Card.kt (CardDefaults.*CardElevation / *CardColors) and {Filled,Elevated,Outlined}CardTokens
describe('MCard vs Compose CardDefaults', () => {
  it('outlined: outlinedCardElevation() keeps hover at Level0, no hover shadow', () => {
    wrapper = mount(MCard, { props: { variant: 'outlined', clickable: true } })
    expect(wrapper.element.className).not.toContain('hover:shadow-elevation')
    // filled does lift on hover (Level1), elevated to Level2
    const filled = mount(MCard, { props: { variant: 'filled', clickable: true } })
    expect(classes(filled)).toContain('hover:shadow-elevation-1')
    const elevated = mount(MCard, { props: { variant: 'elevated', clickable: true } })
    expect(classes(elevated)).toContain('hover:shadow-elevation-2')
  })

  it('disabled elevated keeps Level1 elevation and an opaque surface container', () => {
    wrapper = mount(MCard, { props: { variant: 'elevated', disabled: true } })
    const c = classes(wrapper)
    expect(c).toContain('shadow-elevation-1')
    expect(c).toContain('bg-surface')
    expect(c).not.toContain('bg-surface/38')
  })

  it('disabled filled is surface-variant 38% composited over surface-container-highest (opaque)', () => {
    wrapper = mount(MCard, { props: { variant: 'filled', disabled: true } })
    expect(wrapper.element.className).toContain('var(--color-surface-variant)_38%,var(--color-surface-container-highest)')
    expect(classes(wrapper)).not.toContain('bg-surface-variant/38')
  })

  it('disabled outlined border is outline 12% composited over surface-container-low', () => {
    wrapper = mount(MCard, { props: { variant: 'outlined', disabled: true } })
    expect(wrapper.element.className).toContain('var(--color-outline)_12%,var(--color-surface-container-low)')
  })

  it('content color is on-surface, on-surface at 38% when disabled', () => {
    wrapper = mount(MCard, { props: { title: 'T' } })
    expect(classes(wrapper)).toContain('text-on-surface')
    const off = mount(MCard, { props: { title: 'T', subtitle: 'S', disabled: true } })
    expect(classes(off)).toContain('text-on-surface/38')
    expect(off.find('h3').classes()).not.toContain('text-on-surface')
    expect(off.find('p').classes()).not.toContain('text-on-surface-variant')
  })

  it.each([
    ['elevated', 'shadow-elevation-4'],
    ['filled', 'shadow-elevation-3'],
    ['outlined', 'shadow-elevation-3'],
  ] as const)('dragged %s: DraggedContainerElevation %s and the dragged state layer (16 percent)', (variant, shadow) => {
    wrapper = mount(MCard, { props: { variant, dragged: true, clickable: true } })
    const c = classes(wrapper)
    expect(c).toContain(shadow)
    expect(c).toContain('before:opacity-[0.16]')
    expect(c.some((k) => k.startsWith('hover:shadow'))).toBe(false)
    expect(wrapper.attributes('data-dragged')).toBe('')
  })
})

describe('MCard with controls inside', () => {
  const mountWithButton = (onClick = () => {}) =>
    mount(MCard, {
      props: { clickable: true, title: 'Card', onClick },
      slots: { actions: () => h(MButton, null, () => 'Share') },
      attachTo: document.body,
    })

  it('clicking a nested button does not click the card; clicking the card does', async () => {
    const calls: MouseEvent[] = []
    wrapper = mountWithButton((e?: MouseEvent) => calls.push(e!))
    wrapper.find('button').element.click()
    expect(calls).toHaveLength(0)
    wrapper.find('h3').element.click()
    expect(calls).toHaveLength(1)
  })

  it('Enter on a nested button does not activate the card', async () => {
    const calls: unknown[] = []
    wrapper = mountWithButton(() => calls.push(1))
    const btn = wrapper.find('button').element
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    btn.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(calls).toHaveLength(0)
    const own = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    wrapper.element.dispatchEvent(own)
    expect(own.defaultPrevented).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('pressing a nested button leaves the card unpressed; pressing the card presses it', async () => {
    wrapper = mountWithButton()
    const down = (el: Element) => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))
    down(wrapper.find('button').element)
    await nextTick()
    expect(classes(wrapper)).not.toContain('before:opacity-[0.1]')
    down(wrapper.find('h3').element)
    await nextTick()
    expect(classes(wrapper)).toContain('before:opacity-[0.1]')
    window.dispatchEvent(new PointerEvent('pointerup'))
    await nextTick()
    expect(classes(wrapper)).not.toContain('before:opacity-[0.1]')
    // the CSS :active state layer would light up the card for a nested press too
    expect(wrapper.element.className).not.toContain('active:before')
  })
})

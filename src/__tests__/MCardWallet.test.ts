import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MCardWallet, { type WalletCard } from '../components/MCardWallet.vue'

const cards: WalletCard[] = [
  { id: 'a', number: '4242424242424242', holder: 'Ada Lovelace', expiry: '04/29', label: 'Personal' },
  { id: 'b', number: '378282246310005', holder: 'Ada Lovelace', expiry: '11/27', color: 'secondary' },
  { id: 'c', brand: 'mastercard', last4: '4444', holder: 'Ada Lovelace' },
]

function setup(extra: Record<string, unknown> = {}) {
  const w = mount(MCardWallet, {
    props: {
      cards,
      modelValue: 'a',
      'onUpdate:modelValue': (v: string | number) => w.setProps({ modelValue: v }),
      ...extra,
    },
    attachTo: document.body,
  })
  return w
}
const radios = (w: ReturnType<typeof setup>) => w.findAll('[role="radio"]')

describe('MCardWallet', () => {
  it('shows each card masked to its last four digits with the network', () => {
    const w = setup()
    const [a, b, c] = radios(w)
    expect(a!.text()).toContain('•••• •••• •••• 4242')
    expect(a!.text()).toContain('Visa')
    expect(a!.text()).toContain('Personal')
    expect(a!.text()).not.toContain('4242 4242')
    // American Express groups 4-6-5
    expect(b!.text()).toContain('•••• •••••• •0005')
    expect(b!.text()).toContain('American Express')
    expect(c!.text()).toContain('•••• •••• •••• 4444')
    expect(c!.text()).toContain('Mastercard')
    expect(a!.attributes('aria-label')).toBe('Personal, Visa ending in 4242, Expires 04/29')
    w.unmount()
  })

  it('draws cards on their tonal container colors', () => {
    const w = setup()
    const fronts = w.findAll('.m3-cc-preview__face:not(.m3-cc-preview__back)')
    expect(fronts[0]!.attributes('style')).toContain('var(--color-primary-container)')
    expect(fronts[1]!.attributes('style')).toContain('var(--color-secondary-container)')
    w.unmount()
  })

  it('selects a card by clicking it, then flips the front card', async () => {
    const w = setup({ flipped: false, 'onUpdate:flipped': (v: boolean) => w.setProps({ flipped: v }) })
    expect(radios(w)[0]!.attributes('aria-checked')).toBe('true')
    await radios(w)[1]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
    expect(radios(w)[1]!.attributes('aria-checked')).toBe('true')
    expect(radios(w)[1]!.attributes('tabindex')).toBe('0')
    await radios(w)[1]!.trigger('click')
    expect(w.emitted('update:flipped')![0]).toEqual([true])
    expect(radios(w)[1]!.find('.m3-cc-preview__inner').classes()).toContain('is-flipped')
    // Moving to another card turns the flipped one back
    await radios(w)[2]!.trigger('click')
    expect(w.emitted('update:flipped')!.at(-1)).toEqual([false])
    w.unmount()
  })

  it('moves with the arrow keys and flips with Enter', async () => {
    const w = setup()
    await radios(w)[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
    await nextTick()
    expect(document.activeElement).toBe(radios(w)[1]!.element)
    await radios(w)[1]!.trigger('keydown', { key: 'End' })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['c'])
    await radios(w)[2]!.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:flipped')![0]).toEqual([true])
    w.unmount()
  })

  it('works without v-model', async () => {
    const w = mount(MCardWallet, { props: { cards } })
    await w.findAll('[role="radio"]')[2]!.trigger('click')
    expect(w.findAll('[role="radio"]')[2]!.attributes('aria-checked')).toBe('true')
  })

  it('jumps with the dots', async () => {
    const w = setup()
    const dots = w.findAll('button[aria-label^="Go to card"]')
    expect(dots).toHaveLength(3)
    expect(dots[0]!.attributes('aria-current')).toBe('true')
    await dots[2]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['c'])
    w.unmount()
  })

  it('swipes to the next card', async () => {
    const w = setup()
    const stage = w.find('[role="radiogroup"]')
    Object.defineProperty(stage.element, 'offsetWidth', { configurable: true, value: 320 })
    stage.element.dispatchEvent(new PointerEvent('pointerdown', { clientX: 300, clientY: 100, button: 0, pointerId: 1, bubbles: true }))
    for (const x of [280, 240, 180, 120]) window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: 100, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 120, clientY: 100, pointerId: 1 }))
    await nextTick()
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
    // The click the swipe ends in doesn't flip the card
    await radios(w)[1]!.trigger('click')
    expect(w.emitted('update:flipped')).toBeUndefined()
    w.unmount()
  })

  it('places the cards in a stack or a carousel', async () => {
    const w = setup()
    const front = radios(w)[0]!.element as HTMLElement
    const behind = radios(w)[1]!.element as HTMLElement
    expect(front.style.transform).toContain('translateY(0px)')
    expect(behind.style.transform).toContain('translateY(-14px)')
    expect(Number(front.style.zIndex)).toBeGreaterThan(Number(behind.style.zIndex))
    await w.setProps({ layout: 'carousel' })
    await nextTick()
    expect(behind.style.transform).toMatch(/translateX\(\d+px\)/)
    w.unmount()
  })
})

import { describe, it, expect, afterEach, afterAll } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { h } from 'vue'
import MTabs from '../components/MTabs.vue'

// Compose TabRow's `indicator` slot with Modifier.tabIndicatorOffset: the custom indicator gets the selected tab's
// whole box (not the primary variant's inset short bar) and follows it on the same springs
const tabs = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
]
const proto = HTMLElement.prototype
const saved = ['offsetLeft', 'offsetWidth'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const)
const idx = (el: HTMLElement) => [...(el.parentElement?.querySelectorAll('button') ?? [])].indexOf(el as HTMLButtonElement)
Object.defineProperty(proto, 'offsetLeft', { configurable: true, get(this: HTMLElement) { return this.tagName === 'BUTTON' ? idx(this) * 100 : 0 } })
Object.defineProperty(proto, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return this.tagName === 'BUTTON' ? 100 : 200 } })
afterEach(() => { document.body.innerHTML = '' })
afterAll(() => { for (const [k, d] of saved) if (d) Object.defineProperty(proto, k, d) })

describe('MTabs #indicator', () => {
  it('renders the slot in a box over the whole selected tab, with the selected tab in scope', async () => {
    const w = mount(MTabs, {
      props: { modelValue: 'b', tabs },
      slots: { indicator: (p: { index: number; tab?: { label: string } }) => h('i', { class: 'mine' }, `${p.index}:${p.tab?.label}`) },
      attachTo: document.body,
    })
    await flushPromises()
    await new Promise((r) => setTimeout(r, 50))
    const box = w.get('[data-tabs-indicator]').element as HTMLElement
    expect(box.style.left).toBe('100px')
    expect(box.style.width).toBe('100px')
    expect(w.get('.mine').text()).toBe('1:B')
    expect(w.find('.h-\\[3px\\]').exists()).toBe(false)
  })
  it('keeps the default bar without the slot', () => {
    const w = mount(MTabs, { props: { modelValue: 'a', tabs } })
    expect(w.find('[data-tabs-indicator]').exists()).toBe(false)
    expect(w.find('.h-\\[3px\\]').exists()).toBe(true)
  })
})

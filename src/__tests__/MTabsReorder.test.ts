import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MTabs from '../components/MTabs.vue'
import type { TabItem } from '../components/MTabs.vue'

const tabs = (): TabItem[] => [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
  { value: 'd', label: 'Delta' },
]

const W = 100
// happy-dom has no layout: each tab is 100px wide, placed by its current DOM position (so the mock "reflows"
// when Vue reorders the buttons), right to left when `rtl`.
function layout(w: VueWrapper, rtl = false) {
  for (const b of w.findAll('[role="tab"]')) {
    const el = b.element as HTMLElement
    Object.defineProperty(el, 'offsetWidth', { value: W, configurable: true })
    Object.defineProperty(el, 'offsetLeft', {
      configurable: true,
      get() {
        const sibs = [...el.parentElement!.querySelectorAll(':scope > [role="tab"]')]
        const i = sibs.indexOf(el)
        return (rtl ? sibs.length - 1 - i : i) * W
      },
    })
  }
}

function pointer(target: Element | Window, type: string, init: Partial<PointerEventInit> = {}) {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })
  target.dispatchEvent(ev)
  return ev
}

const frames = (ms: number) => new Promise((r) => setTimeout(r, ms))
const tx = (el: Element) => Number((el as HTMLElement).style.transform.match(/translateX\((-?[\d.]+)px\)/)?.[1] ?? 0)
const tabEl = (w: VueWrapper, i: number) => w.findAll('[role="tab"]')[i]!.element as HTMLElement
const lastTabs = (w: VueWrapper) => (w.emitted('update:tabs')?.at(-1)?.[0] as TabItem[] | undefined)?.map((t) => t.value)

function mountTabs(props: Record<string, unknown> = {}, rtl = false) {
  const w = mount(MTabs, {
    props: { modelValue: 'a', tabs: tabs(), reorderable: true, variant: 'secondary', ...props },
    attachTo: document.body,
  })
  if (rtl) w.element.setAttribute('dir', 'rtl')
  layout(w, rtl)
  return w
}

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('MTabs reorderable', () => {
  it('reorders with a mouse drag and emits update:tabs + reorder, without selecting the dragged tab', () => {
    const w = (wrapper = mountTabs({ modelValue: 'b' }))
    const first = tabEl(w, 0)
    pointer(first, 'pointerdown', { clientX: 50, clientY: 10 })
    pointer(window, 'pointermove', { clientX: 60, clientY: 10 })
    pointer(window, 'pointermove', { clientX: 50 + 210, clientY: 10 })
    pointer(window, 'pointerup', { clientX: 260, clientY: 10 })
    first.click() // the click a real pointerup is followed by
    expect(lastTabs(w)).toEqual(['b', 'c', 'a', 'd'])
    expect(w.emitted('reorder')![0]![0]).toMatchObject({ from: 0, to: 2 })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('still selects on a plain click', () => {
    const w = (wrapper = mountTabs())
    const tab = tabEl(w, 2)
    pointer(tab, 'pointerdown', { clientX: 250 })
    pointer(window, 'pointerup', { clientX: 250 })
    tab.click()
    expect(w.emitted('update:modelValue')![0]).toEqual(['c'])
    expect(w.emitted('update:tabs')).toBeUndefined()
  })

  it('reaches the last slot (edge clamping) and does nothing without reorderable', () => {
    const w = (wrapper = mountTabs())
    pointer(tabEl(w, 0), 'pointerdown', { clientX: 50 })
    pointer(window, 'pointermove', { clientX: 60 })
    pointer(window, 'pointermove', { clientX: 5000 })
    pointer(window, 'pointerup', { clientX: 5000 })
    expect(lastTabs(w)).toEqual(['b', 'c', 'd', 'a'])

    const off = mount(MTabs, { props: { modelValue: 'a', tabs: tabs() }, attachTo: document.body })
    layout(off)
    pointer(tabEl(off, 0), 'pointerdown', { clientX: 50 })
    pointer(window, 'pointermove', { clientX: 400 })
    pointer(window, 'pointerup', { clientX: 400 })
    expect(off.emitted('update:tabs')).toBeUndefined()
    off.unmount()
  })

  it('keeps disabled tabs in place', () => {
    const list = tabs()
    list[1] = { ...list[1]!, disabled: true }
    const w = (wrapper = mountTabs({ tabs: list }))
    pointer(tabEl(w, 1), 'pointerdown', { clientX: 150 })
    pointer(window, 'pointermove', { clientX: 400 })
    pointer(window, 'pointerup', { clientX: 400 })
    expect(w.emitted('update:tabs')).toBeUndefined()
  })

  it('follows the logical order right to left', () => {
    const w = (wrapper = mountTabs({}, true))
    // The first tab sits at the right end; dragging it to the left moves it forward
    const first = tabEl(w, 0)
    pointer(first, 'pointerdown', { clientX: 350 })
    pointer(window, 'pointermove', { clientX: 340 })
    pointer(window, 'pointermove', { clientX: 350 - 130 })
    pointer(window, 'pointerup', { clientX: 220 })
    expect(lastTabs(w)).toEqual(['b', 'a', 'c', 'd'])
  })

  it('moves the focused tab with Ctrl+Shift+arrows, Home and End, announcing it', async () => {
    const w = (wrapper = mountTabs())
    const first = tabEl(w, 0)
    first.focus()
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, shiftKey: true, bubbles: true }))
    expect(lastTabs(w)).toEqual(['b', 'a', 'c', 'd'])
    await new Promise((r) => setTimeout(r, 120))
    expect(document.querySelector('[data-m3-announcer="assertive"]')?.textContent).toContain('Moved to position 2 of 4.')
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, shiftKey: true, bubbles: true }))
    expect(w.emitted('reorder')!.at(-1)![0]).toMatchObject({ from: 0, to: 3 })
    // Plain arrows still only move focus
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(w.emitted('update:tabs')).toHaveLength(2)
    expect(first.getAttribute('aria-describedby')).toBeTruthy()
  })

  it('flips the arrow keys right to left', () => {
    const w = (wrapper = mountTabs({}, true))
    const first = tabEl(w, 0)
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true, shiftKey: true, bubbles: true }))
    expect(lastTabs(w)).toEqual(['b', 'a', 'c', 'd'])
  })

  it('keeps the selection and moves the indicator with the tab, then into its new slot without a jump', async () => {
    const w = (wrapper = mount({
      data: () => ({ list: tabs(), value: 'a' }),
      render() {
        return h(MTabs, {
          modelValue: this.value,
          tabs: this.list,
          reorderable: true,
          variant: 'secondary',
          'onUpdate:modelValue': (v: string) => (this.value = v),
          'onUpdate:tabs': (v: TabItem[]) => (this.list = v),
        })
      },
    }, { attachTo: document.body }) as unknown as VueWrapper)
    layout(w)
    await frames(30)
    const indicator = w.find('.bg-primary.absolute').element as HTMLElement
    const visual = () => parseFloat(indicator.style.left || '0') + tx(indicator)

    const first = tabEl(w, 0)
    pointer(first, 'pointerdown', { clientX: 50 })
    pointer(window, 'pointermove', { clientX: 60 })
    pointer(window, 'pointermove', { clientX: 50 + 170 })
    await frames(40)
    // While dragged, the indicator rides on the selected tab
    expect(tx(first)).toBeCloseTo(170)
    expect(visual()).toBeCloseTo(170)

    pointer(window, 'pointerup', { clientX: 220 })
    await nextTick()
    await nextTick()
    const order = w.findAll('[role="tab"]').map((b) => b.text())
    expect(order).toEqual(['Beta', 'Alpha', 'Gamma', 'Delta'])
    // Same place on screen right after the new order lands (no snap)...
    expect(visual()).toBeCloseTo(170, 0)
    expect(w.find('[aria-selected="true"]').text()).toBe('Alpha')
    // ...and settled into the new slot afterwards
    await frames(1200)
    expect(visual()).toBeCloseTo(100, 0)
    expect(tx(indicator)).toBe(0)
  })
})

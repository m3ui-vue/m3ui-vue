import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MSelectionBox from '../components/MSelectionBox.vue'

function pointer(target: Element | Window, type: string, init: Partial<PointerEventInit> = {}) {
  const ev = new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })
  target.dispatchEvent(ev)
  return ev
}

function rect(el: Element, left: number, top: number, width: number, height: number) {
  ;(el as HTMLElement).getBoundingClientRect = () =>
    ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect
}

/** Four 50px cards in a row (60px apart) inside a box at (0, 0) */
function make(props: Record<string, unknown> = {}) {
  const w = mount(MSelectionBox, {
    props: { modelValue: [], 'onUpdate:modelValue': (v: string[]) => w.setProps({ modelValue: v }), ...props },
    slots: {
      default: ({ isSelected }: { isSelected: (k: string) => boolean }) =>
        ['a', 'b', 'c', 'd'].map((k) =>
          h('div', { 'data-selection-key': k, class: isSelected(k) ? 'card selected' : 'card' }, [h('button', { class: 'menu' }, '⋮')])),
    },
    attachTo: document.body,
  })
  rect(w.element, 0, 0, 400, 200)
  w.findAll('[data-selection-key]').forEach((c, i) => rect(c.element, 10 + i * 60, 10, 50, 50))
  return w
}

const last = (w: ReturnType<typeof make>) => w.emitted('update:modelValue')?.at(-1)?.[0]

describe('MSelectionBox', () => {
  it('drags a rectangle over empty space and selects what it touches (v-model, live)', async () => {
    const w = make()
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 100 })
    pointer(window, 'pointermove', { clientX: 80, clientY: 40 })
    expect(last(w)).toEqual(['a', 'b'])
    expect(w.emitted('selection-start')).toHaveLength(1)
    await nextTick()
    const box = w.find('.m3-selection-box-rect')
    expect(box.exists()).toBe(true)
    expect(box.attributes('style')).toContain('left: 5px')
    expect(box.attributes('style')).toContain('width: 75px')
    expect(w.findAll('.card.selected')).toHaveLength(2)
    pointer(window, 'pointerup', { clientX: 80, clientY: 40 })
    await nextTick()
    expect(w.find('.m3-selection-box-rect').exists()).toBe(false)
    expect(w.emitted('selection-end')![0]![0]).toEqual(['a', 'b'])
    expect(w.find('[aria-live]').text()).toBe('2 selected')
    w.unmount()
  })

  it('contain mode only selects cards fully inside', () => {
    const w = make({ mode: 'contain' })
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 5 })
    pointer(window, 'pointermove', { clientX: 100, clientY: 70 })
    expect(last(w)).toEqual(['a'])
    pointer(window, 'pointerup', {})
    w.unmount()
  })

  it('does not start on an item, and a click on an item selects it', async () => {
    // The click after a drag is swallowed until the next task: let the previous test's one go
    await new Promise((r) => setTimeout(r))
    const w = make()
    const b = w.findAll('[data-selection-key]')[1]!.element
    pointer(b, 'pointerdown', { clientX: 80, clientY: 30 })
    pointer(window, 'pointermove', { clientX: 300, clientY: 150 })
    pointer(window, 'pointerup', { clientX: 300, clientY: 150 })
    expect(w.emitted('selection-start')).toBeUndefined()
    await w.findAll('[data-selection-key]')[1]!.trigger('click')
    expect(last(w)).toEqual(['b'])
    await w.findAll('[data-selection-key]')[3]!.trigger('click', { ctrlKey: true })
    expect(last(w)).toEqual(['b', 'd'])
    await w.findAll('[data-selection-key]')[0]!.trigger('click')
    await w.findAll('[data-selection-key]')[2]!.trigger('click', { shiftKey: true })
    expect(last(w)).toEqual(['a', 'b', 'c'])
    // A control inside a card keeps its click
    await w.findAll('.menu')[3]!.trigger('click')
    expect(last(w)).toEqual(['a', 'b', 'c'])
    w.unmount()
  })

  it('needs the threshold: a click on empty space clears instead', () => {
    const w = make({ modelValue: ['a'], threshold: 10 })
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 100 })
    pointer(window, 'pointermove', { clientX: 12, clientY: 100 })
    expect(w.emitted('selection-start')).toBeUndefined()
    pointer(window, 'pointerup', { clientX: 12, clientY: 100 })
    expect(last(w)).toEqual([])
    w.unmount()
  })

  it('shift adds and ctrl toggles; Escape mid-drag restores', async () => {
    const w = make({ modelValue: ['d'] })
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 100, shiftKey: true })
    pointer(window, 'pointermove', { clientX: 80, clientY: 40 })
    expect(last(w)).toEqual(['d', 'a', 'b'])
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(last(w)).toEqual(['d'])
    expect(w.emitted('selection-cancel')![0]![0]).toEqual(['d'])
    pointer(window, 'pointerup', {})
    await nextTick()

    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 100, ctrlKey: true, pointerId: 2 })
    pointer(window, 'pointermove', { clientX: 250, clientY: 40, pointerId: 2 })
    expect(last(w)).toEqual(['a', 'b', 'c'])
    pointer(window, 'pointerup', { pointerId: 2 })
    w.unmount()
  })

  it('accounts for the box scroll', () => {
    const w = make()
    w.element.scrollLeft = 120
    // Cards measured on screen after scrolling: everything 120px further left
    w.findAll('[data-selection-key]').forEach((c, i) => rect(c.element, 10 + i * 60 - 120, 10, 50, 50))
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 100 })
    pointer(window, 'pointermove', { clientX: 70, clientY: 40 })
    // Screen 5..70 is content 125..190: cards c (130..180) and d (190..240 starts at the edge: no)
    expect(last(w)).toEqual(['c'])
    pointer(window, 'pointerup', {})
    w.unmount()
  })

  it('Ctrl/Cmd+A selects all and Escape clears, announced', async () => {
    const w = make()
    await w.trigger('keydown', { key: 'a', ctrlKey: true })
    expect(last(w)).toEqual(['a', 'b', 'c', 'd'])
    expect(w.find('[aria-live]').text()).toBe('4 selected')
    await w.trigger('keydown', { key: 'Escape' })
    expect(last(w)).toEqual([])
    expect(w.find('[aria-live]').text()).toBe('0 selected')
    w.unmount()
  })

  it('custom rectangle slot and disabled', async () => {
    const w = mount(MSelectionBox, {
      props: { disabled: true },
      slots: { rect: ({ rect: r }: { rect: { width: number } }) => h('i', { class: 'mine' }, String(r.width)) },
      attachTo: document.body,
    })
    rect(w.element, 0, 0, 400, 200)
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 5 })
    pointer(window, 'pointermove', { clientX: 50, clientY: 50 })
    await nextTick()
    expect(w.find('.mine').exists()).toBe(false)
    pointer(window, 'pointerup', {})
    expect(w.attributes('tabindex')).toBeUndefined()
    await w.setProps({ disabled: false })
    pointer(w.element, 'pointerdown', { clientX: 5, clientY: 5 })
    pointer(window, 'pointermove', { clientX: 50, clientY: 50 })
    await nextTick()
    expect(w.find('.mine').text()).toBe('45')
    pointer(window, 'pointerup', {})
    w.unmount()
  })
})

import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MListItem from '../components/MListItem.vue'
import MList from '../components/MList.vue'

// ListItem.kt: ListItem(onClick, onLongClick, onLongClickLabel) (combinedClickable)
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const press = (el: Element) => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, pointerType: 'touch', bubbles: true }))
const release = () => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))

describe('MListItem longpress', () => {
  it('emits longpress after a held press, and swallows the click it ends in', async () => {
    vi.useFakeTimers()
    const onClick = vi.fn()
    const onLongpress = vi.fn()
    const w = mount(MListItem, { props: { title: 'Row', onClick, onLongpress }, attachTo: document.body })
    await nextTick()
    const row = w.find('[role="button"]').element
    press(row)
    vi.advanceTimersByTime(499)
    expect(onLongpress).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onLongpress).toHaveBeenCalledTimes(1)
    release()
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('lets a short press click as usual', async () => {
    vi.useFakeTimers()
    const onClick = vi.fn()
    const onLongpress = vi.fn()
    const w = mount(MListItem, { props: { title: 'Row', onClick, onLongpress }, attachTo: document.body })
    await nextTick()
    const row = w.find('[role="button"]').element
    press(row)
    vi.advanceTimersByTime(200)
    release()
    row.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onLongpress).not.toHaveBeenCalled()
  })

  it('makes a row with only a long press interactive, with its label for assistive technology', () => {
    const w = mount(MListItem, { props: { title: 'Row', longPressLabel: 'Show options', onLongpress: () => {} } })
    const row = w.find('[role="button"]')
    expect(row.exists()).toBe(true)
    expect(row.attributes('aria-description')).toBe('Show options')
  })

  it('fires from the keyboard with the context-menu key or Shift+F10', async () => {
    const onLongpress = vi.fn()
    const w = mount(MListItem, { props: { title: 'Row', onLongpress } })
    const row = w.find('[role="button"]')
    await row.trigger('keydown', { key: 'ContextMenu' })
    await row.trigger('keydown', { key: 'F10', shiftKey: true })
    await row.trigger('keydown', { key: 'F10' })
    expect(onLongpress).toHaveBeenCalledTimes(2)
  })

  it('works on an expandable header too', async () => {
    vi.useFakeTimers()
    const onLongpress = vi.fn()
    const w = mount(MListItem, { props: { title: 'Row', expandable: true, onLongpress }, attachTo: document.body })
    await nextTick()
    press(w.find('[role="button"]').element)
    vi.advanceTimersByTime(500)
    expect(onLongpress).toHaveBeenCalledTimes(1)
    release()
  })

  it('leaves a disabled row alone', async () => {
    vi.useFakeTimers()
    const onLongpress = vi.fn()
    const off = mount(MListItem, { props: { title: 'Row', disabled: true, onLongpress }, attachTo: document.body })
    await nextTick()
    press(off.find('[role="button"]').element)
    vi.advanceTimersByTime(600)
    expect(onLongpress).not.toHaveBeenCalled()
    release()
  })

  it('stays out of a multi-select list, whose long press starts selecting', async () => {
    vi.useFakeTimers()
    const onLongpress = vi.fn()
    const w = mount(MList, {
      props: { multiSelect: true, selected: [] },
      slots: { default: () => h(MListItem, { title: 'Row', value: 'a', onLongpress }) },
      attachTo: document.body,
    })
    await nextTick()
    press(w.find('[data-mli-value]').element)
    vi.advanceTimersByTime(600)
    expect(onLongpress).not.toHaveBeenCalled()
    release()
  })
})

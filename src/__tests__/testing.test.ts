import { describe, it, expect, afterEach, vi } from 'vitest'
import { defineComponent, h, withDirectives } from 'vue'
import {
  mountM3, resetM3, finishAnimations, mockRect, mockStack, mockViewport, drag, tap, longPress, swipe, press,
} from '../testing'
import { esLocale } from '../locales'
import MBottomSheet from '../components/MBottomSheet.vue'
import MDragDropList from '../components/MDragDropList.vue'
import MPullToRefresh from '../components/MPullToRefresh.vue'
import MDialog from '../components/MDialog.vue'
import MPagination from '../components/MPagination.vue'
import { vLongPress } from '../directives/vLongPress'
import { vSwipe } from '../directives/vSwipe'
import { useDevice } from '../composables/useDevice'

afterEach(() => {
  vi.useRealTimers()
  resetM3()
  document.body.innerHTML = ''
})

describe('/testing', () => {
  it('mountM3 installs the plugin and sets up <html>; resetM3 undoes it', () => {
    const w = mountM3(MPagination, { props: { modelValue: 1, total: 50 }, locale: esLocale, dir: 'rtl', dark: true, palette: 'red' })
    const root = document.documentElement
    expect(root.getAttribute('dir')).toBe('rtl')
    expect(root.classList.contains('dark')).toBe(true)
    expect(root.getAttribute('data-palette')).toBe('red')
    expect(w.html()).toContain(esLocale.nextPage)
    expect(w.element.isConnected).toBe(true)
    w.unmount()
    resetM3()
    expect(root.hasAttribute('dir')).toBe(false)
    expect(root.classList.contains('dark')).toBe(false)
    expect(root.hasAttribute('data-palette')).toBe(false)
  })

  it('finishAnimations ends a sheet\'s exit so it unmounts', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
    const w = mountM3(MBottomSheet, { props: { modelValue: true, partial: false }, transitions: true })
    await w.vm.$nextTick()
    expect(finishAnimations()).toBeGreaterThan(0)
    await w.setProps({ modelValue: false })
    expect(document.querySelector('[data-sheet-panel]')).not.toBeNull()
    finishAnimations()
    await w.vm.$nextTick()
    expect(document.querySelector('[data-sheet-panel]')).toBeNull()
    vi.restoreAllMocks()
  })

  it('drag + mockStack reorder a drag-and-drop list', async () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    const w = mountM3(MDragDropList, { props: { modelValue: items } })
    const rows = w.findAll('[role="listitem"]').map((r) => r.element)
    mockStack(rows, 56)
    await drag(rows[0]!, { by: { dy: 120 } })
    const order = (w.emitted('update:modelValue')!.at(-1)![0] as { id: string }[]).map((i) => i.id)
    expect(order).toEqual(['b', 'c', 'a', 'd'])
  })

  it('drag with touch events, holding the press down to check the middle of the gesture', async () => {
    const w = mountM3(MPullToRefresh, { slots: { default: () => h('div', 'list') } })
    const scroller = w.find('.overflow-y-auto').element
    const { events, release } = await drag(scroller, { from: { x: 0, y: 100 }, by: { dy: 300 }, events: 'touch', keepDown: true })
    expect(events.filter((e) => e.type === 'touchmove').every((e) => e.defaultPrevented)).toBe(true)
    await release()
    expect(w.emitted('refresh')).toBeTruthy()
  })

  it('longPress with fake timers, and tap is a plain click', async () => {
    vi.useFakeTimers()
    const held = vi.fn()
    const clicked = vi.fn()
    const w = mountM3(defineComponent({
      setup: () => () => withDirectives(h('button', { onClick: clicked }, 'Hold'), [[vLongPress, held]]),
    }))
    await tap(w.element)
    expect(clicked).toHaveBeenCalledTimes(1)
    expect(held).not.toHaveBeenCalled()
    await longPress(w.element, { advance: vi.advanceTimersByTime })
    expect(held).toHaveBeenCalledTimes(1)
  })

  it('swipe flicks in a direction', async () => {
    const left = vi.fn()
    const up = vi.fn()
    const w = mountM3(defineComponent({ setup: () => () => withDirectives(h('div'), [[vSwipe, { left, up }]]) }))
    mockRect(w.element, { width: 300, height: 300 })
    await swipe(w.element, 'left')
    await swipe(w.element, 'up')
    expect(left).toHaveBeenCalledTimes(1)
    expect(up).toHaveBeenCalledTimes(1)
  })

  it('press sends keys to the focused element', async () => {
    const w = mountM3(MDialog, { props: { modelValue: true, title: 'Hi' } })
    await w.vm.$nextTick()
    await press('Escape', { target: document.querySelector('[role="dialog"]')! })
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
  })

  it('mockRect gives a box and takes it back; mockViewport resizes the window', () => {
    const el = document.createElement('div')
    const undo = mockRect(el, { left: 10, top: 20, width: 100, height: 50 })
    expect(el.getBoundingClientRect().right).toBe(110)
    expect(el.offsetHeight).toBe(50)
    undo()
    expect(el.getBoundingClientRect().width).toBe(0)

    mockViewport(1200)
    const w = mountM3(defineComponent({ setup: () => useDevice(), render: () => h('div') }))
    const vm = w.vm as unknown as { isMobile: boolean }
    expect(vm.isMobile).toBe(false)
    mockViewport(500)
    expect(window.innerWidth).toBe(500)
    expect(vm.isMobile).toBe(true)
  })
})

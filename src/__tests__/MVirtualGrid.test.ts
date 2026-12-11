import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MVirtualGrid from '../components/MVirtualGrid.vue'
import { alignScroll, buildOffsets, indexAt, visibleRange } from '../composables/_useVirtualRange'

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, name: `Item ${i}` }))
let width = 800
let height = 400
let cellHeight = 0

beforeEach(() => {
  width = 800
  height = 400
  cellHeight = 0
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  // Measured rows: a row is as tall as cellHeight (0: not measured)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('role') === 'row' ? cellHeight : 0
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

async function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MVirtualGrid, {
    props: { items: items(1000), minItemWidth: 100, gap: 0, itemHeight: 100, ...props },
    slots: { default: ({ item, index }: { item: { name: string }; index: number }) => h('div', { class: 'tile', 'data-i': index }, item.name) },
    attachTo: document.body,
  })
  await nextTick()
  await nextTick()
  return w
}
const indices = (w: any) => w.findAll('.tile').map((t: any) => Number(t.attributes('data-i')))
const renderedRows = (w: any) => w.findAll('[role="row"]').map((r: any) => Number(r.attributes('aria-rowindex')) - 1)
const spacers = (w: any) => w.findAll('[data-vg-spacer]').map((s: any) => parseFloat((s.element as HTMLElement).style.height))
async function scrollTo(w: any, top: number) {
  ;(w.element as HTMLElement).scrollTop = top
  await w.trigger('scroll')
  await nextTick()
}
const focused = () => Number((document.activeElement as HTMLElement | null)?.getAttribute('data-index'))
async function key(w: any, k: string, opts: Record<string, unknown> = {}) {
  ;(document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }))
  await nextTick()
  await nextTick()
}

describe('_useVirtualRange math', () => {
  const offsets = buildOffsets(10, () => 50, 10)
  it('builds offsets with a gap after each row', () => {
    expect(Array.from(offsets.slice(0, 4))).toEqual([0, 60, 120, 180])
    expect(offsets[10]).toBe(600)
  })
  it('finds the row at a position', () => {
    expect(indexAt(offsets, 10, 0)).toBe(0)
    expect(indexAt(offsets, 10, 59)).toBe(0)
    expect(indexAt(offsets, 10, 60)).toBe(1)
    expect(indexAt(offsets, 10, 10_000)).toBe(10)
  })
  it('computes the visible rows from the scroll position, view height and overscan', () => {
    expect(visibleRange(offsets, 10, 0, 120, 0)).toEqual({ start: 0, end: 3 })
    expect(visibleRange(offsets, 10, 130, 120, 1)).toEqual({ start: 1, end: 6 })
    expect(visibleRange(offsets, 10, 590, 120, 2)).toEqual({ start: 7, end: 10 })
  })
  it('aligns a span in the view', () => {
    expect(alignScroll(500, 560, 'start', 0, 200)).toBe(500)
    expect(alignScroll(500, 560, 'center', 0, 200)).toBe(430)
    expect(alignScroll(500, 560, 'end', 0, 200)).toBe(360)
    expect(alignScroll(500, 560, 'auto', 400, 200)).toBeNull()
    expect(alignScroll(500, 560, 'auto', 0, 200)).toBe(360)
    expect(alignScroll(100, 160, 'auto', 400, 200)).toBe(100)
  })
})

describe('MVirtualGrid', () => {
  it('renders only the rows in view plus the overscan, as a grid of the fitting columns', async () => {
    const w = await setup()
    const grid = w.find('[role="grid"]')
    // 800px / 100px cells = 8 columns, 1000 items = 125 rows
    expect(grid.attributes('aria-colcount')).toBe('8')
    expect(grid.attributes('aria-rowcount')).toBe('125')
    // 400px / 100px rows = 4 rows, the one cut at the bottom, and 3 more
    expect(renderedRows(w)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(indices(w)).toEqual(Array.from({ length: 64 }, (_, i) => i))
    expect(spacers(w)).toEqual([0, (125 - 8) * 100])
  })

  it('moves the window as it scrolls', async () => {
    const w = await setup()
    await scrollTo(w, 5000)
    // Row 50 at the top: rows 47..57
    expect(renderedRows(w)).toEqual(Array.from({ length: 11 }, (_, i) => 47 + i))
    expect(indices(w)[0]).toBe(47 * 8)
    expect(spacers(w)[0]).toBe(4700)
    expect(spacers(w)[0]! + 11 * 100 + spacers(w)[1]!).toBe(125 * 100)
  })

  it('counts the gap between rows and columns', async () => {
    const w = await setup({ gap: 8, minItemWidth: 100 })
    // (800 + 8) / (100 + 8) = 7 columns
    expect(w.find('[role="grid"]').attributes('aria-colcount')).toBe('7')
    const row = w.find('[role="row"]').element as HTMLElement
    expect(row.style.columnGap).toBe('8px')
    expect(row.style.marginBottom).toBe('8px')
    // 143 rows of 108px, the last without its gap
    expect(spacers(w)[1]).toBe(143 * 108 - 8 - renderedRows(w).length * 108)
  })

  it('fixed columns win over minItemWidth', async () => {
    const w = await setup({ columns: 3 })
    expect(w.find('[role="grid"]').attributes('aria-colcount')).toBe('3')
    expect(w.find('[role="row"]').findAll('[role="gridcell"]')).toHaveLength(3)
  })

  it('responsive columns follow the width (ResizeObserver)', async () => {
    let callback: (() => void) | undefined
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { callback = cb } observe() {} disconnect() {} })
    const w = await setup({ minItemWidth: 200 })
    expect(w.find('[role="grid"]').attributes('aria-colcount')).toBe('4')
    width = 450
    callback!()
    await nextTick()
    expect(w.find('[role="grid"]').attributes('aria-colcount')).toBe('2')
    expect(w.find('[role="row"]').findAll('[role="gridcell"]')).toHaveLength(2)
    vi.unstubAllGlobals()
  })

  it('aspectRatio sizes rows from the column width', async () => {
    const w = await setup({ itemHeight: undefined, aspectRatio: 2, columns: 4 })
    // 800 / 4 = 200px columns, 2:1 = 100px rows
    expect((w.find('[role="row"]').element as HTMLElement).style.height).toBe('100px')
    expect(spacers(w)[1]).toBe((250 - renderedRows(w).length) * 100)
  })

  it('measures rows when there is no itemHeight or aspectRatio', async () => {
    cellHeight = 200
    const w = await setup({ itemHeight: undefined, estimatedItemHeight: 100, overscan: 0 })
    await nextTick()
    expect((w.find('[role="row"]').element as HTMLElement).style.height).toBe('')
    // 400px of 200px rows: 3 of them (the third cut)
    expect(renderedRows(w)).toEqual([0, 1, 2])
  })

  it('scrollToIndex scrolls to the item’s row, aligned', async () => {
    const w = await setup()
    const el = w.element as HTMLElement
    const spy = vi.fn()
    el.scrollTo = spy as unknown as typeof el.scrollTo
    w.vm.scrollToIndex(500)
    // Item 500 is in row 62
    expect(spy).toHaveBeenLastCalledWith({ top: 6200, behavior: 'auto' })
    w.vm.scrollToIndex(500, { align: 'center', behavior: 'smooth' })
    expect(spy).toHaveBeenLastCalledWith({ top: 6250 - 200, behavior: 'smooth' })
    w.vm.scrollToIndex(500, { align: 'end' })
    expect(spy).toHaveBeenLastCalledWith({ top: 6300 - 400, behavior: 'auto' })
    spy.mockClear()
    w.vm.scrollToIndex(10, { align: 'auto' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('emits end-reached near the end, once per length', async () => {
    const w = await setup({ items: items(400) })
    expect(w.emitted('endReached')).toBeUndefined()
    await scrollTo(w, 50 * 100 - 400)
    expect(w.emitted('endReached')).toHaveLength(1)
    await scrollTo(w, 50 * 100 - 450)
    expect(w.emitted('endReached')).toHaveLength(1)
    await w.setProps({ items: items(800) })
    await nextTick()
    await scrollTo(w, 100 * 100 - 400)
    expect(w.emitted('endReached')).toHaveLength(2)
  })

  it('shows the empty and loading slots', async () => {
    const w = await setup({ items: [] })
    expect(w.find('[role="grid"]').exists()).toBe(false)
    expect(w.text()).toContain('No results')
    await w.setProps({ loading: true })
    expect(w.text()).not.toContain('No results')
    expect(w.find('[role="status"]').exists()).toBe(true)
  })

  describe('keyboard', () => {
    it('is one tab stop with aria indices on rows and cells', async () => {
      const w = await setup()
      const stops = w.findAll('[role="gridcell"]').filter((c: any) => c.attributes('tabindex') === '0')
      expect(stops).toHaveLength(1)
      expect(stops[0].attributes('data-index')).toBe('0')
      const row = w.findAll('[role="row"]')[2]
      expect(row.attributes('aria-rowindex')).toBe('3')
      expect(row.findAll('[role="gridcell"]')[1].attributes('aria-colindex')).toBe('2')
    })

    it('arrows move by cell and row, Home/End within the row, Ctrl+Home/End to the ends', async () => {
      const w = await setup()
      ;(w.find('[data-index="0"]').element as HTMLElement).focus()
      await key(w, 'ArrowRight')
      expect(focused()).toBe(1)
      await key(w, 'ArrowDown')
      expect(focused()).toBe(9)
      await key(w, 'End')
      expect(focused()).toBe(15)
      // Right at a row's end runs on into the next row
      await key(w, 'ArrowRight')
      expect(focused()).toBe(16)
      await key(w, 'ArrowLeft')
      await key(w, 'Home')
      expect(focused()).toBe(8)
      await key(w, 'ArrowUp')
      expect(focused()).toBe(0)
      await key(w, 'ArrowUp')
      expect(focused()).toBe(0)
      expect(w.find('[data-index="0"]').attributes('tabindex')).toBe('0')
    })

    it('reaches rows that weren’t rendered, scrolling them into view', async () => {
      const w = await setup()
      const el = w.element as HTMLElement
      ;(w.find('[data-index="3"]').element as HTMLElement).focus()
      await key(w, 'End', { ctrlKey: true })
      expect(focused()).toBe(999)
      expect(el.scrollTop).toBe(125 * 100 - 400)
      expect(renderedRows(w)).toContain(124)
      await key(w, 'Home', { ctrlKey: true })
      expect(focused()).toBe(0)
      expect(el.scrollTop).toBe(0)
      // PageDown: a screenful (4 rows) down, keeping the column
      await key(w, 'ArrowRight')
      await key(w, 'PageDown')
      expect(focused()).toBe(4 * 8 + 1)
      await key(w, 'PageDown')
      expect(focused()).toBe(8 * 8 + 1)
      expect(renderedRows(w)).toContain(8)
      await key(w, 'PageUp')
      expect(focused()).toBe(4 * 8 + 1)
    })

    it('mirrors left/right in RTL', async () => {
      document.documentElement.setAttribute('dir', 'rtl')
      try {
        const w = await setup()
        ;(w.find('[data-index="0"]').element as HTMLElement).focus()
        await key(w, 'ArrowLeft')
        expect(focused()).toBe(1)
      } finally {
        document.documentElement.removeAttribute('dir')
      }
    })
  })

  describe('selection', () => {
    async function selectable(extra: Record<string, unknown> = {}) {
      const w = await setup({ selectable: true, modelValue: [], ...extra })
      w.setProps({ 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v }) })
      await nextTick()
      return w
    }

    it('click and Space toggle, and the grid is multiselectable with aria-selected cells', async () => {
      const w = await selectable()
      expect(w.find('[role="grid"]').attributes('aria-multiselectable')).toBe('true')
      await w.find('[data-i="2"]').trigger('click')
      expect(w.props('modelValue')).toEqual(['k2'])
      expect(w.find('[data-index="2"]').attributes('aria-selected')).toBe('true')
      ;(w.find('[data-index="2"]').element as HTMLElement).focus()
      await key(w, ' ')
      expect(w.props('modelValue')).toEqual([])
      await key(w, ' ')
      expect(w.props('modelValue')).toEqual(['k2'])
    })

    it('Shift+arrows and Shift+click extend from the last toggled cell', async () => {
      const w = await selectable()
      ;(w.find('[data-index="1"]').element as HTMLElement).focus()
      await key(w, ' ')
      await key(w, 'ArrowRight', { shiftKey: true })
      await key(w, 'ArrowRight', { shiftKey: true })
      expect(w.props('modelValue')).toEqual(['k1', 'k2', 'k3'])
      await key(w, 'ArrowDown', { shiftKey: true })
      expect(w.props('modelValue')).toHaveLength(11)
      // Moving back shrinks the range
      await key(w, 'ArrowUp', { shiftKey: true })
      expect(w.props('modelValue')).toEqual(['k1', 'k2', 'k3'])
      await w.find('[data-i="20"]').trigger('click', { shiftKey: true })
      expect(w.props('modelValue')).toHaveLength(20)
    })

    it('clicks on controls inside a cell don’t select', async () => {
      const w = mount(MVirtualGrid, {
        props: { items: items(10), columns: 2, itemHeight: 50, selectable: true, modelValue: [] },
        slots: { default: () => h('button', { class: 'btn' }, 'x') },
        attachTo: document.body,
      })
      await nextTick()
      await w.find('.btn').trigger('click')
      expect(w.emitted('update:modelValue')).toBeUndefined()
    })
  })

  it('renders the first rows on the server, without measuring', async () => {
    const { renderToString } = await import('vue/server-renderer')
    const { createSSRApp } = await import('vue')
    const html = await renderToString(createSSRApp({
      render: () => h(MVirtualGrid as never, { items: items(1000), columns: 4, itemHeight: 100, gap: 0 }, { default: ({ item }: { item: { name: string } }) => item.name }),
    }))
    expect(html).toContain('role="grid"')
    expect(html).toContain('Item 0')
    // 600px assumed view, 100px rows: rows 0..9 with the overscan
    expect(html).toContain('Item 39')
    expect(html).not.toContain('Item 40<')
  })
})

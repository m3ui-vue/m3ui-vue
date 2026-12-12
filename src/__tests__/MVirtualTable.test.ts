import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MVirtualTable from '../components/MVirtualTable.vue'

const columns = [
  { key: 'id', label: 'ID', width: '60px', sortable: true },
  { key: 'name', label: 'Name', sortable: true },
  { key: 'note', label: 'Note', align: 'center' as const },
]
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Item ${String.fromCharCode(65 + (i % 26))}`, note: i % 2 ? 'odd' : undefined }))

// A 220px tall viewport, fed to the component through clientHeight; ResizeObserver is a no-op
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(220)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const bodyRows = (w: ReturnType<typeof mount>) => w.findAll('.relative > div.absolute')
const ids = (w: ReturnType<typeof mount>) => bodyRows(w).map((r) => r.find('div').text())

describe('MVirtualTable', () => {
  it('renders only the rows in view plus the overscan', async () => {
    const w = mount(MVirtualTable, { props: { columns, rows: rows(1000) } })
    await nextTick()
    // ceil(220 / 44) = 5 rows in view + 5 overscan below
    expect(bodyRows(w)).toHaveLength(10)
    expect(ids(w)[0]).toBe('1')
    // The spacer holds the full height
    expect((w.find('.relative').element as HTMLElement).style.height).toBe(`${1000 * 44}px`)
  })

  it('positions each rendered row at index × rowHeight', async () => {
    const w = mount(MVirtualTable, { props: { columns, rows: rows(50), rowHeight: 30 } })
    await nextTick()
    const tops = bodyRows(w).slice(0, 3).map((r) => (r.element as HTMLElement).style.top)
    expect(tops).toEqual(['0px', '30px', '60px'])
    expect((bodyRows(w)[0]!.element as HTMLElement).style.height).toBe('30px')
  })

  it('moves the window as the body scrolls', async () => {
    const w = mount(MVirtualTable, { props: { columns, rows: rows(1000), overscan: 2 } })
    await nextTick()
    const scroller = w.find('.overflow-y-auto')
    ;(scroller.element as HTMLElement).scrollTop = 4400 // row 100
    await scroller.trigger('scroll')
    expect(ids(w)[0]).toBe('99') // 100 - overscan 2, 1-based
    expect((bodyRows(w)[0]!.element as HTMLElement).style.top).toBe(`${98 * 44}px`)
  })

  it('sorts a sortable column asc, then desc, then back to the original order', async () => {
    const data = [{ id: 10, name: 'b' }, { id: 2, name: 'c' }, { id: 1, name: 'a' }]
    const w = mount(MVirtualTable, { props: { columns, rows: data } })
    await nextTick()
    const idHeader = w.findAll('.bg-surface-container-high > div')[0]!
    await idHeader.trigger('click')
    expect(ids(w)).toEqual(['1', '2', '10']) // numeric-aware
    await idHeader.trigger('click')
    expect(ids(w)).toEqual(['10', '2', '1'])
    await idHeader.trigger('click')
    // Third click: unsorted, the data's own order (10, 2, 1 happens to match desc; use name to tell)
    const nameHeader = w.findAll('.bg-surface-container-high > div')[1]!
    await nameHeader.trigger('click')
    expect(ids(w)).toEqual(['1', '10', '2'])
    await nameHeader.trigger('click')
    await nameHeader.trigger('click')
    expect(ids(w)).toEqual(['10', '2', '1'])
  })

  it('ignores clicks on a column that is not sortable', async () => {
    const data = [{ id: 2, name: 'b', note: 'z' }, { id: 1, name: 'a', note: 'y' }]
    const w = mount(MVirtualTable, { props: { columns, rows: data } })
    await nextTick()
    await w.findAll('.bg-surface-container-high > div')[2]!.trigger('click')
    expect(ids(w)).toEqual(['2', '1'])
  })

  it('emits rowClick, shows a dash for missing values and honors cell slots', async () => {
    const w = mount(MVirtualTable, {
      props: { columns, rows: rows(3) },
      slots: { 'cell-name': ({ value }: { value: string }) => h('b', value.toUpperCase()) },
    })
    await nextTick()
    expect(bodyRows(w)[0]!.findAll(':scope > div')[2]!.text()).toBe('—')
    expect(w.find('b').text()).toBe('ITEM A')
    await bodyRows(w)[1]!.trigger('click')
    expect(w.emitted('rowClick')![0]![0]).toMatchObject({ id: 2 })
  })

  it('counts the records and the visible range in the footer', async () => {
    const w = mount(MVirtualTable, { props: { columns, rows: rows(1000) } })
    await nextTick()
    expect(w.find('.text-label-small').text().replace(/\s+/g, ' ')).toBe('1,000 records · showing 1–10')
    // Everything fits: no range
    const few = mount(MVirtualTable, { props: { columns, rows: rows(3) } })
    await nextTick()
    expect(few.find('.text-label-small').text()).toBe('3 records')
  })
})

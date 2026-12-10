import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MVirtualList from '../components/MVirtualList.vue'

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, name: `Item ${i}` }))
let rowHeight = 0

beforeEach(() => {
  rowHeight = 0
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(560)
  // Rows measure as rowHeight (0: not measured, the 56px guess stands)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('row') ? rowHeight : 0
  })
})
afterEach(() => vi.restoreAllMocks())

async function setup(props: Record<string, unknown> = {}) {
  const w: any = mount(MVirtualList, {
    props: { items: items(1000), ...props },
    slots: { default: ({ item, index }: { item: { name: string }; index: number }) => h('li', { class: 'row', 'data-index': index }, item.name) },
    attachTo: document.body,
  })
  await nextTick()
  await nextTick()
  return w
}
const rows = (w: any) => w.findAll('.row').map((r: any) => Number(r.attributes('data-index')))
const spacers = (w: any) => w.findAll('[data-vl-spacer]').map((s: any) => parseFloat((s.element as HTMLElement).style.height))
async function scrollTo(w: any, top: number) {
  ;(w.element as HTMLElement).scrollTop = top
  await w.trigger('scroll')
  await nextTick()
}

describe('MVirtualList', () => {
  it('renders only the rows in view plus the overscan, spacers standing in for the rest', async () => {
    const w = await setup()
    // 560px / 56px = 10 rows, the one cut at the bottom, and 6 more
    expect(rows(w)).toEqual(Array.from({ length: 17 }, (_, i) => i))
    expect(spacers(w)).toEqual([0, (1000 - 17) * 56])
  })

  it('moves the window as it scrolls', async () => {
    const w = await setup()
    await scrollTo(w, 5600)
    const r = rows(w)
    expect(r[0]).toBe(94)
    expect(r.at(-1)).toBe(116)
    expect(spacers(w)[0]).toBe(94 * 56)
    expect(spacers(w)[0]! + r.length * 56 + spacers(w)[1]!).toBe(1000 * 56)
  })

  it('measures rows: taller rows mean fewer of them rendered', async () => {
    rowHeight = 100
    const w = await setup({ overscan: 0 })
    await nextTick()
    // 560px of 100px rows: 6 of them (the sixth cut)
    expect(rows(w)).toEqual([0, 1, 2, 3, 4, 5])
    // The first render guessed 56px rows and showed 11; measured, those count at 100px, the rest at the guess
    expect(spacers(w)[1]).toBe((11 - 6) * 100 + (1000 - 11) * 56)
  })

  it('emits end-reached near the end, once per length', async () => {
    const w = await setup({ items: items(100) })
    expect(w.emitted('endReached')).toBeUndefined()
    await scrollTo(w, 100 * 56 - 560)
    expect(w.emitted('endReached')).toHaveLength(1)
    await scrollTo(w, 100 * 56 - 600)
    expect(w.emitted('endReached')).toHaveLength(1)
    await w.setProps({ items: items(200) })
    await nextTick()
    await scrollTo(w, 200 * 56 - 560)
    expect(w.emitted('endReached')).toHaveLength(2)
  })

  it('a short list fires end-reached at once', async () => {
    const w = await setup({ items: items(3) })
    expect(w.emitted('endReached')).toHaveLength(1)
    expect(rows(w)).toEqual([0, 1, 2])
  })

  it('scrollToIndex aligns a row at the start, center or end, and auto only when it is off screen', async () => {
    const w = await setup()
    const el = w.element as HTMLElement
    const spy = vi.fn()
    el.scrollTo = spy as unknown as typeof el.scrollTo
    w.vm.scrollToIndex(500)
    expect(spy).toHaveBeenLastCalledWith({ top: 500 * 56, behavior: 'auto' })
    w.vm.scrollToIndex(500, 'center', 'smooth')
    expect(spy).toHaveBeenLastCalledWith({ top: 500 * 56 + 28 - 280, behavior: 'smooth' })
    w.vm.scrollToIndex(500, 'end')
    expect(spy).toHaveBeenLastCalledWith({ top: 501 * 56 - 560, behavior: 'auto' })
    // Clamped to the list
    w.vm.scrollToIndex(-5)
    expect(spy).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' })
    spy.mockClear()
    w.vm.scrollToIndex(3, 'auto')
    expect(spy).not.toHaveBeenCalled()
    w.vm.scrollToIndex(50, 'auto')
    expect(spy).toHaveBeenLastCalledWith({ top: 51 * 56 - 560, behavior: 'auto' })
  })

  it('keys rows by itemKey: a function or a field', async () => {
    const fn = vi.fn((item: { name: string }) => item.name)
    await setup({ itemKey: fn })
    expect(fn).toHaveBeenCalled()
    const w = await setup({ itemKey: 'name' })
    expect(rows(w)).toHaveLength(17)
  })
})

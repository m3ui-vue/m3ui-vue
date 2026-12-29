import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MHeatmap from '../components/MHeatmap.vue'

const base = { data: [[1, 2, 3], [4, null, 6]], xs: ['Mon', 'Tue', 'Wed'], ys: ['AM', 'PM'], animate: false }
let w: ReturnType<typeof mount> | undefined
vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
function make(props: Record<string, unknown> = {}, slots = {}) {
  w = mount(MHeatmap as never, { props: { ...base, ...props }, slots, attachTo: document.body })
  return w
}
afterEach(() => { w?.unmount(); w = undefined; document.documentElement.removeAttribute('dir') })
const cell = (r: number, c: number) => w!.get(`[data-r="${r}"] [data-c="${c}"]`)
const fill = (r: number, c: number) => (cell(r, c).element as HTMLElement).style.getPropertyValue('--m3-fill')
const press = async (r: number, c: number, key: string, extra = {}) => {
  await cell(r, c).trigger('keydown', { key, ...extra })
  await nextTick()
}

describe('MHeatmap', () => {
  it('is a grid with named rows, columns and cells', () => {
    make()
    expect(w!.get('[role=grid]').attributes('aria-label')).toBe('Heatmap')
    expect(w!.findAll('[role=columnheader]').map((h) => h.text())).toEqual(['', 'Mon', 'Tue', 'Wed'])
    expect(w!.findAll('[role=rowheader]').map((h) => h.text())).toEqual(['AM', 'PM'])
    expect(cell(1, 2).attributes('aria-label')).toBe('PM, Wed: 6')
    expect(cell(1, 1).attributes('aria-label')).toBe('PM, Tue: No data')
    expect(cell(1, 1).classes()).toContain('m3-chart-missing')
    expect(w!.get('[data-scale-legend]').text()).toContain('No data')
    expect(w!.findAll('[tabindex="0"]')).toHaveLength(1)
  })

  it('colors from low to high, both ways and by steps', async () => {
    make()
    expect(fill(0, 0)).toBe('var(--color-surface-container-highest)')
    expect(fill(1, 2)).toBe('var(--color-primary)')
    await w!.setProps({ data: [[-4, 0, 4]], ys: ['AM'], scale: 'diverging' })
    expect([fill(0, 0), fill(0, 1), fill(0, 2)]).toEqual(['var(--color-error)', 'var(--color-surface-container-highest)', 'var(--color-info)'])
    await w!.setProps({ data: [[0, 5, 10]], scale: 'sequential', steps: 2 })
    expect(fill(0, 1)).toBe(fill(0, 2))
    expect(w!.findAll('[data-scale-step]')).toHaveLength(2)
  })

  it('writes the values, in a color that reads over the cell', () => {
    make({ values: true, format: { minimumFractionDigits: 1 } })
    expect(cell(0, 1).text()).toBe('2.0')
    expect(cell(0, 1).classes()).toContain('m3-chart-ink')
    expect(cell(1, 1).text()).toBe('')
  })

  it('adds up rows and columns', () => {
    make({ totals: true })
    expect(w!.get('[data-r="0"]').text()).toContain('6')
    expect(w!.findAll('[role=row]').at(-1)!.text()).toBe('Total52916')
    make({ totals: 'column', totalsBy: 'mean' })
    expect(w!.findAll('[role=row]').at(-1)!.text()).toBe('Average2.524.5')
  })

  it('moves by arrows, to the ends, and selects', async () => {
    make()
    ;(cell(0, 0).element as HTMLElement).focus()
    await press(0, 0, 'ArrowRight')
    expect(document.activeElement).toBe(cell(0, 1).element)
    await press(0, 1, 'ArrowDown')
    await press(1, 1, 'End')
    expect(document.activeElement).toBe(cell(1, 2).element)
    await press(1, 2, 'Home', { ctrlKey: true })
    expect(document.activeElement).toBe(cell(0, 0).element)
    await press(0, 0, 'ArrowUp')
    expect(document.activeElement).toBe(cell(0, 0).element)
    await press(0, 0, 'Enter')
    expect(w!.emitted('update:modelValue')).toEqual([[{ x: 'Mon', y: 'AM' }]])
    expect(w!.emitted('select')![0]![0]).toMatchObject({ value: 1, row: 0, column: 0, text: '1' })
    expect(w!.findAll('[data-c][tabindex="0"]')).toHaveLength(1)
  })

  it('swaps left and right in right-to-left pages', async () => {
    document.documentElement.dir = 'rtl'
    make()
    ;(cell(0, 0).element as HTMLElement).focus()
    await press(0, 0, 'ArrowLeft')
    expect(document.activeElement).toBe(cell(0, 1).element)
  })

  it('marks the hovered row and column, and tells what is there', async () => {
    make()
    await cell(0, 2).trigger('pointermove', { pointerType: 'mouse' })
    expect(w!.findAll('[data-band]')).toHaveLength(2)
    expect(w!.findAll('.m3-heat-matrix-mark').map((x) => x.text())).toEqual(['Wed', 'AM'])
    expect(w!.get('[data-chart-tip]').text()).toBe('AM, Wed: 3')
    expect(w!.find('[data-scale-mark]').exists()).toBe(true)
    await w!.get('[role=grid]').trigger('pointerleave')
    expect(w!.find('[data-band]').exists()).toBe(false)
    expect(w!.emitted('hover')!.map((e) => (e[0] as { value: number } | null)?.value)).toEqual([3, undefined])
  })

  it('shows the selected cell and starts Tab there', () => {
    make({ modelValue: { x: 'Tue', y: 'AM' } })
    expect(cell(0, 1).attributes()).toMatchObject({ 'aria-selected': 'true', tabindex: '0' })
  })

  it('takes points and gives them back', async () => {
    make({ xs: undefined, ys: undefined, data: [{ x: 2021, y: 'a', value: 1, note: 'hi' }, { x: 2020, y: 'b', value: 2 }] })
    expect(w!.findAll('[role=columnheader]').map((h) => h.text())).toEqual(['', '2020', '2021'])
    await cell(0, 1).trigger('click')
    expect(w!.emitted('select')![0]![0]).toMatchObject({ x: 2021, y: 'a', point: { note: 'hi' } })
  })

  it('keeps a cell slot in step with its page', async () => {
    make({}, { cell: '<template #cell="{ cell }">[{{ cell.text }}]</template>' })
    expect(cell(0, 0).text()).toBe('[1]')
    await w!.setProps({ data: [[9, 2, 3], [4, 5, 6]] })
    expect(cell(0, 0).text()).toBe('[9]')
  })

  it('fades to new data', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    make({ animate: true, min: 0, max: 10 })
    const before = fill(0, 0)
    await w!.setProps({ data: [[10, 2, 3], [4, null, 6]] })
    expect(fill(0, 0)).toBe(before)
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(fill(0, 0)).toBe('var(--color-primary)')
    // Another shape: its colors are there at once
    await w!.setProps({ data: [[0], [10]], xs: ['Mon'] })
    expect(fill(1, 0)).toBe('var(--color-primary)')
    vi.useRealTimers()
  })

  it('is a plain table when not interactive, and says when there is nothing', () => {
    make({ interactive: false })
    expect(w!.find('[role=table]').exists()).toBe(true)
    expect(w!.find('[tabindex]').exists()).toBe(false)
    make({ data: [], xs: undefined, ys: undefined })
    expect(w!.text()).toContain('No data')
  })

  it('measures itself for data that arrives later', async () => {
    const observe = vi.spyOn(ResizeObserver.prototype, 'observe')
    make({ data: [], xs: undefined, ys: undefined })
    const grid = w!.get('[aria-label="Heatmap"]')
    expect(observe.mock.calls.some(([el]) => el === grid.element)).toBe(true)
    expect(grid.isVisible()).toBe(false)
    await w!.setProps({ data: [[1, 2]] })
    expect(grid.isVisible()).toBe(true)
    expect(w!.text()).not.toContain('No data')
    observe.mockRestore()
  })

  it('pointing at a cell of a big matrix only renders its row again', async () => {
    const n = 100
    const seen = vi.fn((v: number) => String(v))
    make({ data: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => r * c)), xs: undefined, ys: undefined, format: seen, cellSize: 8 })
    expect(w!.findAll('[data-c]')).toHaveLength(n * n)
    const far = cell(80, 3).element
    const observer = new MutationObserver(() => {})
    observer.observe(far.parentElement!, { attributes: true, childList: true, subtree: true })
    seen.mockClear()
    await cell(5, 5).trigger('pointermove', { pointerType: 'mouse' })
    expect(observer.takeRecords()).toEqual([])
    // The legend and nothing else is formatted again
    expect(seen.mock.calls.length).toBeLessThan(10)
    observer.disconnect()
    // Ten thousand cells take a while in happy-dom on a busy machine
  }, 30_000)
})

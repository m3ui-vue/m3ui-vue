import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTreemap from '../components/MTreemap.vue'

const data = [
  { id: 'eng', label: 'Engineering', children: [{ id: 'web', label: 'Web', value: 40, children: [{ id: 'ui', label: 'UI', value: 40 }] }, { id: 'api', label: 'API', value: 20 }] },
  { id: 'ops', label: 'Operations', value: 40 },
]
let w: ReturnType<typeof mount> | undefined
// Without layout the plot keeps its initial 320 × 320; animate off puts the tiles in place at once
function make(props: Record<string, unknown> = {}, slots = {}) {
  w = mount(MTreemap as never, { props: { data, animate: false, ...props }, slots, attachTo: document.body })
  vi.spyOn(w.element, 'clientWidth', 'get').mockReturnValue(320)
  return w
}
vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320)
vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320)
afterEach(() => { w?.unmount(); w = undefined })
const keys = () => w!.findAll('[data-key]').map((x) => x.attributes('data-key'))
const tile = (key: string) => w!.get(`[data-key="${key}"]`)

describe('MTreemap', () => {
  it('draws the levels asked for, as a tree', () => {
    make()
    expect(keys()).toEqual(['eng', 'web', 'api', 'ops'])
    expect(w!.get('[role=tree]').attributes('aria-label')).toBe('All')
    expect(tile('eng').attributes()).toMatchObject({ role: 'treeitem', 'aria-level': '1', 'aria-expanded': 'true', 'aria-label': 'Engineering: 60, 60% of All' })
    expect(tile('web').attributes()).toMatchObject({ 'aria-level': '2', 'aria-expanded': 'false' })
    expect(tile('ops').attributes('aria-expanded')).toBeUndefined()
    expect(w!.findAll('[tabindex="0"][data-key]')).toHaveLength(1)
    make({ depth: 1 })
    expect(keys()).toEqual(['eng', 'ops'])
  })

  it('opens a node on click, updates v-model and comes back by the breadcrumbs', async () => {
    make()
    await tile('web').trigger('click')
    expect(w!.emitted('update:modelValue')).toEqual([['web']])
    expect(w!.emitted('select')![0]![0]).toMatchObject({ id: 'web', value: 40, hasChildren: true })
    expect(w!.emitted('update:selected')).toBeUndefined()
    expect(keys()).toEqual(['ui'])
    expect(w!.get('nav').text()).toContain('Engineering')
    await w!.findAll('nav button')[0]!.trigger('click')
    expect(w!.emitted('update:modelValue')![1]).toEqual([null])
    expect(keys()).toEqual(['eng', 'web', 'api', 'ops'])
  })

  it('selects a leaf, and any node without drill-down', async () => {
    make({ selected: 'ops' })
    expect(tile('ops').attributes('aria-selected')).toBe('true')
    await tile('api').trigger('click')
    expect(w!.emitted('update:selected')).toEqual([['api']])
    expect(w!.emitted('update:modelValue')).toBeUndefined()
    make({ drillable: false })
    await tile('eng').trigger('click')
    expect(w!.emitted('update:selected')).toEqual([['eng']])
    expect(w!.find('nav').exists()).toBe(false)
  })

  it('follows modelValue; an unknown one is the whole, a leaf its parent', async () => {
    make({ modelValue: 'eng' })
    expect(keys()).toEqual(['web', 'ui', 'api'])
    await w!.setProps({ modelValue: 'gone' })
    expect(keys()).toContain('ops')
    await w!.setProps({ modelValue: 'ui' })
    expect(keys()).toEqual(['ui'])
  })

  it('moves by arrows, opens with Enter and goes back with Escape without closing what is around', async () => {
    make()
    const outer = vi.fn()
    document.body.addEventListener('keydown', outer)
    ;(tile('eng').element as HTMLElement).focus()
    await tile('eng').trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(tile('web').element)
    await tile('web').trigger('keydown', { key: 'Enter' })
    await nextTick()
    await nextTick()
    expect(keys()).toEqual(['ui'])
    expect(document.activeElement).toBe(tile('ui').element)
    outer.mockClear()
    await tile('ui').trigger('keydown', { key: 'Escape' })
    await nextTick()
    await nextTick()
    expect(w!.emitted('update:modelValue')!.at(-1)).toEqual(['eng'])
    expect(document.activeElement).toBe(tile('web').element)
    expect(outer).not.toHaveBeenCalled()
    await tile('web').trigger('keydown', { key: 'End' })
    await nextTick()
    expect(document.activeElement).toBe(tile('api').element)
    document.body.removeEventListener('keydown', outer)
  })

  it('announces the zoom and shows a tooltip on hover', async () => {
    make()
    await tile('web').trigger('pointermove', { clientX: 5, clientY: 5, pointerType: 'mouse' })
    expect(w!.get('[data-chart-tip]').text()).toContain('Web')
    expect(w!.emitted('hover')!.at(-1)![0]).toMatchObject({ id: 'web' })
    await tile('web').trigger('click')
    expect(w!.get('[aria-live]').text()).toBe('Web, 40: 1 item')
    expect(w!.find('[data-chart-tip]').exists()).toBe(false)
    expect(w!.emitted('hover')!.at(-1)).toEqual([null])
  })

  it('colors by the metric, with a legend', () => {
    make({ data: [{ label: 'up', value: 1, metric: 5 }, { label: 'down', value: 1, metric: -5 }, { label: 'flat', value: 1 }], colorBy: 'metric', highColor: 'success' })
    expect(tile('up').attributes('style')).toContain('--m3-fill: var(--color-success)')
    expect(tile('down').attributes('style')).toContain('--m3-fill: var(--color-error)')
    expect(tile('up').classes()).toContain('m3-chart-ink')
    expect(tile('flat').attributes('style')).toContain('surface-container-high')
    expect(w!.find('[data-scale-legend]').exists()).toBe(true)
  })

  it('groups the small ones, and opens the group', async () => {
    make({ data: [{ label: 'big', value: 98 }, { label: 'a', value: 1 }, { label: 'b', value: 1 }], minShare: 0.05, depth: 1 })
    expect(keys()).toEqual(['big', '…other'])
    await tile('…other').trigger('click')
    expect(keys()).toEqual(['a', 'b'])
  })

  it('springs between nodes, keeping the old tiles until they are out', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    make({ animate: true })
    await nextTick()
    const before = (tile('ops').element as HTMLElement).style.width
    await tile('eng').trigger('click')
    expect(keys()).toEqual(['web', 'ui', 'api'])
    expect(w!.findAll('.m3-treemap-tile')).toHaveLength(5)
    expect(before).toBeTruthy()
    const web = tile('web').element as HTMLElement
    const start = parseFloat(web.style.height)
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(parseFloat(web.style.height)).toBeGreaterThan(start)
    expect(w!.findAll('.m3-treemap-tile')).toHaveLength(3)
    vi.useRealTimers()
  })

  it('stays put when the data is a new array with the same content', async () => {
    make({ animate: true })
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    await w!.setProps({ data: JSON.parse(JSON.stringify(data)) })
    expect(raf).not.toHaveBeenCalled()
    raf.mockRestore()
  })

  it('is a still list when not interactive', async () => {
    make({ interactive: false })
    expect(w!.find('[role=tree]').exists()).toBe(false)
    expect(w!.find('[tabindex]').exists()).toBe(false)
    await tile('eng').trigger('click')
    expect(w!.emitted('select')).toBeUndefined()
  })

  it('says so without data, and copes with one node and with thousands', () => {
    make({ data: [] })
    expect(w!.text()).toContain('No data')
    make({ data: { label: 'one', value: 1 } })
    expect(w!.findAll('[data-key]')).toHaveLength(1)
    make({ data: Array.from({ length: 1000 }, (_, i) => ({ label: `n${i}`, value: i })), depth: 1 })
    expect(keys().length).toBeGreaterThan(100)
  }, 30_000)

  it('exposes zoomTo and zoomOut, and passes slots their entry', async () => {
    make({}, { tile: '<template #tile="{ entry }"><b>{{ entry.label }}!</b></template>' })
    expect(tile('ops').text()).toBe('Operations!')
    const vm = w!.vm as unknown as { zoomTo(id: string | null): void; zoomOut(): void }
    vm.zoomTo('web')
    await nextTick()
    expect(keys()).toEqual(['ui'])
    vm.zoomOut()
    await nextTick()
    expect(w!.emitted('update:modelValue')).toEqual([['web'], ['eng']])
  })
})

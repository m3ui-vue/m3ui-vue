import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSunburst from '../components/MSunburst.vue'

const data = {
  label: 'Budget',
  children: [
    { id: 'eng', label: 'Engineering', children: [{ id: 'web', label: 'Web', value: 40, children: [{ id: 'ui', label: 'UI', value: 40 }] }, { id: 'api', label: 'API', value: 20 }] },
    { id: 'ops', label: 'Ops', value: 40 },
  ],
}
let w: ReturnType<typeof mount> | undefined
vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320)
vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320)
function make(props: Record<string, unknown> = {}, slots = {}) {
  w = mount(MSunburst as never, { props: { data, animate: false, ...props }, slots, attachTo: document.body })
  return w
}
afterEach(() => { w?.unmount(); w = undefined })
const keys = () => w!.findAll('[data-key]').map((x) => x.attributes('data-key'))
const arc = (key: string) => w!.get(`[data-key="${key}"]`)
const press = async (key: string, k: string) => {
  await arc(key).trigger('keydown', { key: k })
  await nextTick()
  await nextTick()
}

describe('MSunburst', () => {
  it('draws a ring per level, as a tree', () => {
    make()
    expect(keys()).toEqual(['eng', 'web', 'ui', 'api', 'ops'])
    expect(w!.get('[role=tree]').attributes('aria-label')).toBe('Budget')
    expect(arc('web').attributes()).toMatchObject({ role: 'treeitem', 'aria-level': '2', 'aria-expanded': 'true', 'aria-label': 'Web: 40, 66.7% of Engineering' })
    for (const k of keys()) expect(arc(k!).attributes('d')).toMatch(/^M[^N]*Z$/)
    expect(w!.get('[data-center]').text()).toContain('100')
  })

  it('zooms into an arc and back from the center', async () => {
    make()
    expect(w!.get('[data-center]').element.tagName).toBe('DIV')
    await arc('eng').trigger('click')
    expect(w!.emitted('update:modelValue')).toEqual([['eng']])
    expect(keys()).toEqual(['web', 'ui', 'api'])
    const center = w!.get('[data-center]')
    expect(center.element.tagName).toBe('BUTTON')
    expect(center.attributes('aria-label')).toBe('Back to Budget')
    await center.trigger('click')
    expect(w!.emitted('update:modelValue')![1]).toEqual([null])
    expect(keys()).toHaveLength(5)
  })

  it('moves around the ring and through the levels', async () => {
    make()
    ;(arc('eng').element as unknown as HTMLElement).focus()
    await press('eng', 'ArrowRight')
    expect(document.activeElement).toBe(arc('ops').element)
    await press('ops', 'ArrowRight')
    expect(document.activeElement).toBe(arc('eng').element)
    await press('eng', 'ArrowDown')
    await press('web', 'ArrowRight')
    expect(document.activeElement).toBe(arc('api').element)
    expect(w!.find('[data-focus-ring]').attributes('d')).toBe(arc('api').attributes('d'))
    await press('api', 'ArrowUp')
    expect(document.activeElement).toBe(arc('eng').element)
    await press('eng', 'Enter')
    expect(document.activeElement).toBe(arc('web').element)
    await press('web', 'Backspace')
    expect(document.activeElement).toBe(arc('eng').element)
  })

  it('lights up the path of the hovered arc, with it in the center and the tooltip', async () => {
    make()
    await arc('web').trigger('pointermove', { clientX: 5, clientY: 5, pointerType: 'mouse' })
    const dim = (k: string) => arc(k).element.parentElement!.classList.contains('m3-sunburst-dim')
    expect([dim('eng'), dim('web'), dim('ui'), dim('ops')]).toEqual([false, false, true, true])
    expect(w!.get('[data-chart-tip]').text()).toContain('Engineering › Web')
    expect(w!.get('[data-center]').text()).toContain('Web')
    await w!.get('svg').trigger('pointerleave')
    expect(dim('ops')).toBe(false)
    expect(w!.get('[data-center]').text()).toContain('Budget')
  })

  it('labels what fits, with ids that are safe to point at', () => {
    make({ data: [{ label: 'North America', value: 5 }, { label: 'Asia', value: 5 }, { label: 'x', value: 0.2 }] })
    const curves = w!.findAll('textPath')
    expect(curves.map((c) => c.text())).toEqual(['North America', 'Asia'])
    for (const c of curves) expect(document.getElementById(c.attributes('href')!.slice(1))).toBeTruthy()
    make({ labels: 'none' })
    expect(w!.find('text').exists()).toBe(false)
  })

  it('springs in and out, and drops the arcs that left', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    make({ animate: true })
    await nextTick()
    await arc('eng').trigger('click')
    expect(w!.findAll('[data-arc]')).toHaveLength(5)
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(w!.findAll('[data-arc]')).toHaveLength(3)
    expect(w!.html()).not.toContain('NaN')
    vi.useRealTimers()
  })

  it('takes a center slot, selects leaves, and is still when not interactive', async () => {
    make({ selected: 'ops' }, { center: '<template #center="{ entry }"><i>{{ entry.label }}</i></template>' })
    expect(w!.get('i').text()).toBe('Budget')
    expect(arc('ops').attributes('aria-selected')).toBe('true')
    await arc('api').trigger('click')
    expect(w!.emitted('update:selected')).toEqual([['api']])
    make({ interactive: false })
    expect(w!.find('[tabindex]').exists()).toBe(false)
    expect(w!.find('[role=list]').exists()).toBe(true)
  })

  it('copes with no data and a single node', () => {
    make({ data: [] })
    expect(w!.text()).toContain('No data')
    make({ data: [{ label: 'one', value: 1 }] })
    expect(arc('one').attributes('d')).not.toBe('')
  })
})

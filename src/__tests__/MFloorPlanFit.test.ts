import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MFloorPlan, { type FloorTable } from '../components/MFloorPlan.vue'

const tables = (): FloorTable[] => [
  { id: 1, label: 'T1', x: 100, y: 100, seats: 4 },
  { id: 2, label: 'T2', x: 300, y: 100, shape: 'round', seats: 6 },
]
const mounted: any[] = []
afterEach(() => { mounted.splice(0).forEach((w) => w.unmount()) })

/** A component whose box is `bw` × `bh` px (the 1000 × 600 plan inside it) */
async function box(props: Record<string, unknown>, bw: number, bh: number, slots: Record<string, any> = {}) {
  const size = (v: number) => function (this: HTMLElement) { return this.classList?.contains('m3-floor-plan') ? v : 0 }
  const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(size(bw))
  const ch = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(size(bh))
  const w: any = mount(MFloorPlan, { props: { tables: tables(), ...props }, slots, attachTo: document.body })
  mounted.push(w)
  cw.mockRestore()
  ch.mockRestore()
  Object.defineProperty(w.element, 'clientWidth', { value: bw, configurable: true })
  Object.defineProperty(w.element, 'clientHeight', { value: bh, configurable: true })
  await nextTick()
  return w
}
const leftOf = (w: any, label: string) =>
  (w.findAll('[role="button"]').find((b: any) => b.attributes('aria-label')!.startsWith(label))!.element.parentElement as HTMLElement).style.left
const panOf = (w: any) => {
  const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec((w.find('.m3-floor-view').element as HTMLElement).style.transform)
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 }
}

describe('MFloorPlan fit', () => {
  it("fit='width' (default) keeps the plan's proportions", async () => {
    const w = await box({}, 500, 0)
    expect(leftOf(w, 'T1')).toBe('50px')
    expect((w.element as HTMLElement).style.aspectRatio).toBe('1000 / 600')
    expect(w.find('.m3-floor-bounds').exists()).toBe(false)
  })

  it("fit='contain' fits the whole plan in the box, centered, with its edge marked", async () => {
    const w = await box({ fit: 'contain' }, 800, 300)
    expect(leftOf(w, 'T1')).toBe('50px') // scale 0.5: the height decides
    expect(panOf(w)).toEqual({ x: 150, y: 0 })
    expect((w.element as HTMLElement).style.aspectRatio).toBe('')
    expect(w.find('.m3-floor-bounds').exists()).toBe(true)
  })

  it("align='start' puts the plan at the start corner", async () => {
    const w = await box({ fit: 'contain', align: 'start' }, 800, 300)
    expect(panOf(w)).toEqual({ x: 0, y: 0 })
  })

  it('maxScale caps the fit: the plan is centered and the box keeps its width', async () => {
    const w = await box({ maxScale: 1.25 }, 2000, 0)
    expect(leftOf(w, 'T1')).toBe('125px')
    expect((w.element as HTMLElement).style.aspectRatio).toBe('2000 / 750')
    expect(panOf(w).x).toBe(375)
  })

  it('contain + minScale: a small box draws the plan at minScale and it pans', async () => {
    const w = await box({ fit: 'contain', minScale: 0.8 }, 300, 400)
    expect(leftOf(w, 'T1')).toBe('80px')
    // Its edge stays marked though the plan covers the box (it sits on the box's edge, clipped): it no longer blinks
    // on and off as a zoom crosses the box's size
    expect(w.find('.m3-floor-bounds').exists()).toBe(true)
  })

  it('viewHeight sets the box height', async () => {
    const w = await box({ fit: 'contain', viewHeight: 420 }, 800, 420)
    expect((w.element as HTMLElement).style.height).toBe('420px')
  })

  it("fit='none' draws at scale 1", async () => {
    const w = await box({ fit: 'none', viewHeight: 300 }, 400, 300)
    expect(leftOf(w, 'T1')).toBe('100px')
  })
})

describe('MFloorPlan merge labels and actions', () => {
  const merges = [{ id: 'm1', tables: [1, 2], label: 'Party' }]

  it('the label sits on the border by default, above the outline with outside', async () => {
    const w = await box({ merges }, 1000, 600)
    const pill = w.find('.m3-floor-merge-label')
    expect(pill.text()).toBe('Party')
    expect((pill.element as HTMLElement).style.translate).toContain('-50%')
    await w.setProps({ mergeLabelPlacement: 'outside' })
    expect((w.find('.m3-floor-merge-label').element as HTMLElement).style.translate).toContain('-100%')
  })

  it('#merge-label replaces the text, and the label is drawn over the tables', async () => {
    const w = await box({ merges }, 1000, 600, { 'merge-label': ({ merge }: any) => h('b', `#${merge.label}`) })
    const pill = w.find('.m3-floor-merge-label')
    expect(pill.text()).toBe('#Party')
    const all = [...w.element.querySelectorAll('*')]
    const tableEl = w.find('[role="button"]').element
    expect(all.indexOf(pill.element)).toBeGreaterThan(all.indexOf(tableEl))
  })

  it('#merge-actions: a click on the label opens them in a floating toolbar', async () => {
    const w = await box({ merges }, 1000, 600, {
      'merge-actions': ({ merge, close }: any) => h('button', { class: 'split-it', onClick: close }, `Split ${merge.label}`),
    })
    const pill = w.find('button.m3-floor-merge-label')
    expect(pill.attributes('aria-expanded')).toBe('false')
    await pill.trigger('click', { detail: 1 })
    await nextTick()
    expect(pill.attributes('aria-expanded')).toBe('true')
    const action = document.body.querySelector('.split-it') as HTMLElement
    expect(action?.textContent).toBe('Split Party')
    action.click()
    await nextTick()
    expect(pill.attributes('aria-expanded')).toBe('false')
  })

  it('#merge (compat) is drawn over the tables in a box the size of the outline', async () => {
    const w = await box({ merges }, 1000, 600, { merge: ({ merge }: any) => h('i', { class: 'mine' }, merge.label) })
    const mine = w.find('.mine')
    expect(mine.exists()).toBe(true)
    const all = [...w.element.querySelectorAll('*')]
    expect(all.indexOf(mine.element)).toBeGreaterThan(all.indexOf(w.find('[role="button"]').element))
    expect(w.find('.m3-floor-merge-label').exists()).toBe(false)
  })
})

describe('MFloorPlan merge actions with a mouse', () => {
  it('hovering opens them and the click that follows keeps them open', async () => {
    const w = await box({ merges: [{ id: 'm1', tables: [1, 2], label: 'Party' }] }, 1000, 600, {
      'merge-actions': () => h('button', { class: 'act' }, 'Act'),
    })
    const pill = w.find('button.m3-floor-merge-label')
    pill.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await nextTick()
    expect(pill.attributes('aria-expanded')).toBe('true')
    pill.element.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }))
    await pill.trigger('click', { detail: 1 })
    expect(pill.attributes('aria-expanded')).toBe('true')
  })
})

describe('MFloorPlan grid with room around the plan', () => {
  it('is drawn on the plan (whose floor is opaque), not on the box', async () => {
    const w = await box({ fit: 'contain', editable: true }, 800, 300)
    expect((w.find('.m3-floor-view').element as HTMLElement).style.backgroundImage).toContain('radial-gradient')
    expect((w.element as HTMLElement).style.backgroundImage).toBe('')
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import MNavigationRail from '../components/MNavigationRail.vue'

// The inline rail's items scroll (under a fixed header) when they're taller than the rail, as the modal panel's
// do. A plus: Compose's rails clip. No scrollbar is drawn.

const items = Array.from({ length: 12 }, (_, i) => ({ value: i, label: `Item ${i}`, icon: 'home' }))

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined })

describe('MNavigationRail inline scrolling', () => {
  it('puts the items in a vertical scroller without a scrollbar, the header outside it', () => {
    w = mount(MNavigationRail, {
      props: { modelValue: 0, items },
      slots: { fab: () => h('button', { class: 'my-fab' }, 'fab') },
    })
    const scroller = w.find('nav.m3-rail [data-rail-scroll]')
    expect(scroller.exists()).toBe(true)
    expect(scroller.classes()).toEqual(expect.arrayContaining(['overflow-y-auto', 'min-h-0', 'flex-1', 'scrollbar-none']))
    expect(scroller.findAll('.m3-rail-item')).toHaveLength(12)
    expect(scroller.find('[data-rail-header]').exists()).toBe(false)
    expect(w.find('nav.m3-rail [data-rail-header] .my-fab').exists()).toBe(true)
  })

  it('keeps the center section filling the free space (the column is at least the scroller tall)', () => {
    w = mount(MNavigationRail, { props: { modelValue: 0, items: [...items.slice(0, 2), { value: 'x', label: 'X', icon: 'settings', section: 'bottom' as const }] } })
    const column = w.find('[data-rail-scroll] > div')
    expect(column.classes()).toContain('min-h-full')
    expect(w.find('[data-rail-section="center"]').classes()).toContain('flex-1')
  })

  // -my-2 (room for a focus ring at the edges) pushed the scroller 8px below the rail: a full-height rail made the
  // page scroll by 8px on top of the app's own scroller. Only the top may reach out (that never adds scroll)
  it("doesn't reach out below the rail", () => {
    w = mount(MNavigationRail, { props: { modelValue: 0, items } })
    const cls = w.find('[data-rail-scroll]').classes()
    expect(cls.some((c) => /^-m[yb]-/.test(c))).toBe(false)
    expect(cls).toEqual(expect.arrayContaining(['-mt-2', 'pt-2', 'pb-2']))
  })
})

import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createApp, defineComponent, h } from 'vue'
import MTabs from '../components/MTabs.vue'
import MBadge from '../components/MBadge.vue'
import { createM3UI } from '../plugin'

describe('MTabs labels and badges', () => {
  it('a fixed tab clamps its label to two lines, breaking long words, instead of spilling onto the next tab', () => {
    const w = mount(MTabs, { props: { modelValue: 'a', tabs: [{ value: 'a', label: 'Supercalifragilistic' }, { value: 'b', label: 'B', badge: 3 }] } })
    const labels = w.findAll('.m3-tab-label')
    expect(labels).toHaveLength(2)
    for (const l of labels) expect(l.classes()).toEqual(expect.arrayContaining(['line-clamp-2', '[overflow-wrap:anywhere]']))
  })

  it("a tab's badgeMax caps its count; unset, the app-wide MBadge max does, everywhere", () => {
    const w = mount(MTabs, { props: { modelValue: 'a', tabs: [{ value: 'a', label: 'Inbox', badge: 12, badgeMax: 9 }, { value: 'b', label: 'Spam', badge: 150 }] } })
    expect(w.text()).toContain('9+')
    expect(w.text()).toContain('99+')
    const el = document.createElement('div')
    const app = createApp(defineComponent({ render: () => [h(MBadge, { count: 12 }, () => 'x'), h(MTabs, { modelValue: 'a', tabs: [{ value: 'a', label: 'A', badge: 10 }] })] }))
    app.use(createM3UI({ defaults: { MBadge: { max: 9 } } }))
    app.mount(el)
    expect(el.textContent!.match(/9\+/g)).toHaveLength(2)
    app.unmount()
  })
})

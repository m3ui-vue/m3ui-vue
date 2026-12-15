import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, Teleport } from 'vue'
import MNavigationSuite from '../components/MNavigationSuite.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MTopAppBar from '../components/MTopAppBar.vue'

const items = [
  { value: 'home', label: 'Home', icon: 'home' },
  { value: 'search', label: 'Search', icon: 'search' },
]
let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

describe('MNavigationSuite contentShape panel and #top-bar', () => {
  it("panel with a rail: one frame (scaffold, rail, top bar) and a surface panel rounded by the rail", () => {
    w = mount(MNavigationSuite, {
      props: { modelValue: 'home', items, layout: 'rail', contentShape: 'panel' },
      slots: { 'top-bar': () => h('p', { class: 'bar' }, 'Bar'), default: () => h('p', 'Content') },
    })
    expect((w.element as HTMLElement).style.backgroundColor).toBe('var(--color-surface-container)')
    expect(w.findComponent(MNavigationRail).props('containerColor')).toBe('surface-container')
    // The panel is the edge: no divider line by default
    expect(w.findComponent(MNavigationRail).props('divider')).toBe(false)
    const content = w.find('[data-suite-content]')
    expect(content.classes()).toEqual(expect.arrayContaining(['m3-suite-panel-content', 'bg-surface']))
    const top = w.find('[data-suite-top-bar]')
    expect(top.find('.bar').exists()).toBe(true)
    // At rest the bar is the panel's (surface); scrolled it takes the frame's color
    expect(top.classes()).toContain('m3-suite-panel-bar')
    expect((top.element as HTMLElement).style.getPropertyValue('--m3-app-bar-scrolled-container')).toBe('var(--color-surface-container)')
    expect((top.element as HTMLElement).style.getPropertyValue('--m3-app-bar-container')).toBe('')
  })

  it('panel with the bar at the bottom (a phone) stays flat; flat by default', () => {
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'bar', contentShape: 'panel' } })
    expect(w.find('[data-suite-content]').classes()).not.toContain('m3-suite-panel-content')
    // No frame on a phone: the scaffold keeps its own color, and so does a bar's scrolled one
    expect((w.element as HTMLElement).style.backgroundColor).toBe('')
    expect((w.find('[data-suite-top-bar]').element as HTMLElement).style.getPropertyValue('--m3-app-bar-scrolled-container')).toBe('')
    w.unmount()
    w = mount(MNavigationSuite, { props: { modelValue: 'home', items, layout: 'rail' } })
    expect(w.find('[data-suite-content]').classes()).not.toContain('m3-suite-panel-content')
    expect(w.findComponent(MNavigationRail).props('containerColor')).toBeUndefined()
    expect(w.findComponent(MNavigationRail).props('divider')).toBe(true)
  })

  it("a page's own bar teleports to topBar and follows the content's scroll without a scrollTarget", async () => {
    const Page = defineComponent({
      props: { topBar: { type: String, required: true } },
      setup: (p) => () => [
        h(Teleport, { to: p.topBar, defer: true }, h(MTopAppBar, { title: 'Inbox', variant: 'medium', scrollBehavior: 'exit-until-collapsed' })),
        h('div', { style: 'height: 2000px' }),
      ],
    })
    w = mount(MNavigationSuite, {
      props: { modelValue: 'home', items, layout: 'rail', contentShape: 'panel' },
      slots: { default: ({ topBar }: { topBar: string }) => h(Page, { topBar }) },
      attachTo: document.body,
    })
    await nextTick()
    await nextTick()
    const top = w.find('[data-suite-top-bar]').element
    const header = top.querySelector('header') as HTMLElement
    expect(header).not.toBeNull()
    // Outside the scroll: not sticky; scrolling the content collapses it and pads the content
    expect(header.classList).not.toContain('sticky')
    const content = w.find('[data-suite-content]').element as HTMLElement
    content.scrollTop = 30
    content.dispatchEvent(new Event('scroll'))
    expect(header.style.height).toBe('82px')
    expect(content.style.paddingTop).toBe('30px')
    // Marked scrolled (the corner moves to the content) only once its color is the scrolled one: fully collapsed
    await nextTick()
    expect(header.hasAttribute('data-scrolled')).toBe(false)
    content.scrollTop = 200
    content.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(header.hasAttribute('data-scrolled')).toBe(true)
  })
})

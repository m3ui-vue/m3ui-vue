import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import Fixture from './_SlotArgsFixture.vue'
import { __resetRouteTransition } from '../composables/useRouteTransition'

// Content that depends on a parent slot's arguments (`<RouterView v-slot>`, a table row…), in compiled templates
const A = defineComponent({ render: () => h('div', { class: 'page' }, 'A') })
const B = defineComponent({ render: () => h('div', { class: 'page' }, 'B') })

let w: VueWrapper
const show = (what: string, props: Record<string, unknown>) => {
  w = mount(Fixture, { props: { what, ...props } as never, attachTo: document.body, global: { stubs: { transition: false, teleport: false } } })
  return w
}
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    document.querySelectorAll('.m3-route-transition *').forEach((el) => el.getAnimations?.().forEach((a) => a.finish()))
    await new Promise((r) => setTimeout(r, 0))
  }
}
const pages = () => w.findAll('.page').map((p) => p.text())
const items = () => [...document.querySelectorAll('[role^="menuitem"]')].map((e) => e.textContent!.trim())

afterEach(() => {
  w.unmount()
  __resetRouteTransition()
  document.body.innerHTML = ''
})

describe('MRouteTransition in <RouterView v-slot>', () => {
  it('shows the next view and plays the transition', async () => {
    show('route', { view: A, path: '/' })
    expect(pages()).toEqual(['A'])
    await w.setProps({ view: B, path: '/b' })
    await settle()
    expect(pages()).toEqual(['B'])
    expect(w.emitted('start')).toHaveLength(1)
    expect(w.emitted('end')).toHaveLength(1)
  })

  it('mounted before the router is ready, shows the first view when it comes, without a transition', async () => {
    show('route', { view: undefined, path: '/' })
    expect(pages()).toEqual([])
    await w.setProps({ view: A, path: '/' })
    expect(pages()).toEqual(['A'])
    expect(w.emitted('start')).toBeUndefined()
    await w.setProps({ view: B, path: '/b' })
    await settle()
    expect(pages()).toEqual(['B'])
    expect(w.emitted('start')).toHaveLength(1)
  })
})

describe('grouped expressive menus with content from a parent slot', () => {
  it.each(['menu', 'context'])('%s: updates while open', async (what) => {
    show(what, { path: 'one' })
    await w.find('#trigger').trigger(what === 'menu' ? 'click' : 'contextmenu')
    await nextTick()
    expect(items()).toEqual(['one', 'last'])
    await w.setProps({ path: 'two' })
    expect(items()).toEqual(['two', 'last'])
  })

  it('submenu: updates while open', async () => {
    show('submenu', { path: 'one' })
    await w.find('#trigger').trigger('click')
    await nextTick()
    const parent = document.querySelector<HTMLElement>('[role="menuitem"]')!
    parent.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await new Promise((r) => setTimeout(r, 50))
    expect(items()).toContain('one')
    await w.setProps({ path: 'two' })
    expect(items()).toContain('two')
    expect(items()).not.toContain('one')
  })
})

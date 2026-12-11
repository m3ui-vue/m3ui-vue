import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { Component } from 'vue'
import MIcon from '../components/MIcon.vue'
import MNavigationBar from '../components/MNavigationBar.vue'
import MShortNavigationBar from '../components/MShortNavigationBar.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MNavigationSuite from '../components/MNavigationSuite.vue'

// fillSelected (a plus, not in Compose): the selected item's own `icon` drawn filled through the FILL axis
let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

const items = () => [
  { value: 'home', label: 'Home', icon: 'home' },
  { value: 'star', label: 'Star', icon: 'star', selectedIcon: 'kid_star' },
  { value: 'mail', label: 'Mail', icon: 'mail', fillSelected: false },
  { value: 'feed', label: 'Feed', icon: 'feed', fillSelected: true },
]

// The nav item icons by glyph name (ignores the drawer's expand chevrons, which aren't items)
function icon(name: string) {
  const all = w!.findAllComponents(MIcon).filter((c) => c.props('name') === name)
  expect(all.length).toBeGreaterThan(0)
  return all[0]!
}
const isFilled = (name: string) => {
  const el = icon(name).element as HTMLElement
  return icon(name).props('filled') && /'FILL' 1/.test(el.style.fontVariationSettings)
}

type Case = { name: string; mount: (props: Record<string, unknown>) => VueWrapper; select: (v: string) => Promise<unknown> }
const listProps = (p: Record<string, unknown>) => ({ items: items(), ...p })
const cases: Case[] = [
  ...([['MNavigationBar', MNavigationBar], ['MShortNavigationBar', MShortNavigationBar], ['MNavigationRail', MNavigationRail]] as [string, Component][])
    .map(([name, C]): Case => ({
      name,
      mount: (p) => (w = mount(C, { props: { modelValue: 'home', ...listProps(p) }, attachTo: document.body })),
      select: (v) => w!.setProps({ modelValue: v }),
    })),
  {
    name: 'MNavigationDrawer',
    mount: (p) => (w = mount(MNavigationDrawer, {
      props: { modelValue: true, modal: false, selected: 'home', sections: [{ items: items() }], ...p },
      attachTo: document.body,
    })),
    select: (v) => w!.setProps({ selected: v }),
  },
  ...(['bar-classic', 'bar', 'rail', 'drawer'] as const).map((layout): Case => ({
    name: `MNavigationSuite (${layout})`,
    mount: (p) => (w = mount(MNavigationSuite, { props: { modelValue: 'home', layout, ...listProps(p) }, attachTo: document.body })),
    select: (v) => w!.setProps({ modelValue: v }),
  })),
]

describe.each(cases)('$name fillSelected', (c) => {
  it('draws the selected item\'s icon filled, and moves the fill with the selection', async () => {
    c.mount({ fillSelected: true })
    expect(isFilled('home')).toBe(true)
    await c.select('star')
    expect(isFilled('home')).toBe(false)
    // An unselected icon in fill mode states FILL 0, so the change has a value to ease from
    expect(icon('home').classes().join(' ')).toContain("[font-variation-settings:'FILL'_0]")
  })

  it('lets an explicit selectedIcon win over the fill', async () => {
    c.mount({ fillSelected: true })
    await c.select('star')
    expect(icon('kid_star').props('filled')).toBe(false)
    expect(w!.findAllComponents(MIcon).some((i) => i.props('name') === 'star')).toBe(false)
  })

  it('takes a per-item override both ways', async () => {
    c.mount({ fillSelected: true })
    await c.select('mail')
    expect(isFilled('mail')).toBe(false)
    w!.unmount()
    c.mount({})
    await c.select('feed')
    expect(isFilled('feed')).toBe(true)
  })

  it('keeps the default look: no fill and no fill class without the option', async () => {
    c.mount({})
    expect(icon('home').props('filled')).toBe(false)
    expect(icon('home').classes().join(' ')).not.toContain('font-variation-settings')
  })
})

describe('MNavigationDrawer fillSelected on nested items', () => {
  it('fills a selected child item', async () => {
    w = mount(MNavigationDrawer, {
      props: {
        modelValue: true, modal: false, fillSelected: true, selected: 'work',
        sections: [{ items: [{ value: 'labels', label: 'Labels', icon: 'label', children: [{ value: 'work', label: 'Work', icon: 'work' }] }] }],
      },
      attachTo: document.body,
    })
    expect(isFilled('work')).toBe(true)
    expect(isFilled('label')).toBe(false)
  })
})

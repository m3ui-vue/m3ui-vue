import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'

// Compose (NavigationItem.kt, NavigationRail.kt): the whole item is selectable, but only the indicator pill shows
// the press ripple. NavigationDrawerItem is a Surface, so its ripple fills the whole rounded item.

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
  delete document.documentElement.dataset.m3Ripple
})

function press(el: Element) {
  el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }))
  return nextTick()
}

const itemOf = (label: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, a')).find((b) => b.textContent!.includes(label))!

describe('MNavigationRail item ripple', () => {
  const items = [
    { value: 'inbox', label: 'Inbox', icon: 'inbox' },
    { value: 'sent', label: 'Sent', icon: 'send' },
    { value: 'off', label: 'Off', icon: 'block', disabled: true },
  ]

  it('ripples inside the indicator, not across the whole item', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    const sent = itemOf('Sent')
    await press(sent)
    const ripple = sent.querySelector('.m3-ripple')!
    expect(ripple).not.toBeNull()
    expect(ripple.closest('.m3-rail-ind')).not.toBeNull()
  })

  it('has no ripple on a disabled item, nor with the app-wide switch off', async () => {
    w = mount(MNavigationRail, { props: { modelValue: 'inbox', items }, attachTo: document.body })
    await press(itemOf('Off'))
    expect(itemOf('Off').querySelector('.m3-ripple')).toBeNull()
    document.documentElement.dataset.m3Ripple = 'off'
    await press(itemOf('Sent'))
    expect(itemOf('Sent').querySelector('.m3-ripple')).toBeNull()
  })
})

describe('MNavigationDrawer item ripple', () => {
  const sections = [{
    items: [
      { value: 'inbox', label: 'Inbox', icon: 'inbox' },
      { value: 'labels', label: 'Labels', icon: 'label', children: [{ value: 'work', label: 'Work', icon: 'work' }] },
      { value: 'off', label: 'Off', icon: 'block', disabled: true },
    ],
  }]

  it('fills the whole rounded item, nested items included', async () => {
    w = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections, selected: 'work' }, attachTo: document.body })
    for (const label of ['Inbox', 'Work']) {
      const row = itemOf(label)
      await press(row)
      expect(row.querySelector(':scope > .m3-ripple-layer > .m3-ripple')).not.toBeNull()
    }
    await press(itemOf('Off'))
    expect(itemOf('Off').querySelector('.m3-ripple')).toBeNull()
  })

  it('ripples in the 56x32 pill in the rail look (collapsedLabels), nested items included', async () => {
    w = mount(MNavigationDrawer, {
      props: { modelValue: true, modal: false, sections, selected: 'work', collapsed: true, collapsedLabels: true },
      attachTo: document.body,
    })
    for (const label of ['Inbox', 'Work']) {
      const row = itemOf(label)
      await press(row)
      const ripple = row.querySelector('.m3-ripple')!
      expect(ripple).not.toBeNull()
      expect(ripple.closest('[data-nd-pill]')).not.toBeNull()
    }
  })

  it('ripples in the modal drawer too', async () => {
    w = mount(MNavigationDrawer, {
      props: { modelValue: true, sections },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    const panel = document.body.querySelector<HTMLElement>('.nd-panel')!
    const row = itemOf('Inbox', panel)
    await press(row)
    expect(row.querySelector('.m3-ripple')).not.toBeNull()
  })
})

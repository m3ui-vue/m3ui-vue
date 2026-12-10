import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// MMenuItem links: `to` without vue-router is a plain link (not an unresolved <routerlink> tag), `href` / `target`
// a plain link; trailingIcon and #trailing at the end (Compose's trailingIcon / trailingContent)
beforeEach(() => { document.body.innerHTML = '' })

async function open(items: () => any) {
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, null, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: items }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  await nextTick()
  return w
}

describe('MMenuItem links and trailing content', () => {
  it('to without vue-router: a plain link', async () => {
    const w = await open(() => [h(MMenuItem, { class: 'i', to: '/settings' }, () => 'Settings')])
    const a = document.querySelector('.i > a')!
    expect(a).not.toBeNull()
    expect(a.getAttribute('href')).toBe('/settings')
    expect(document.querySelector('routerlink')).toBeNull()
    expect(a.getAttribute('role')).toBe('menuitem')
    w.unmount()
  })

  it('href + target _blank: a link with rel noopener', async () => {
    const w = await open(() => [h(MMenuItem, { class: 'i', href: 'https://example.com', target: '_blank' }, () => 'Docs')])
    const a = document.querySelector('.i > a')!
    expect(a.getAttribute('href')).toBe('https://example.com')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    w.unmount()
  })

  it('a disabled link stays a disabled button', async () => {
    const w = await open(() => [h(MMenuItem, { class: 'i', href: '/x', disabled: true }, () => 'Off')])
    expect(document.querySelector('.i > button[disabled]')).not.toBeNull()
    w.unmount()
  })

  it('trailingIcon and the #trailing slot', async () => {
    const w = await open(() => [
      h(MMenuItem, { class: 'a', trailingIcon: 'open_in_new' }, () => 'Open'),
      h(MMenuItem, { class: 'b', shortcut: 'Ctrl+B' }, { default: () => 'Bold', trailing: () => h('span', { class: 'badge' }, '3') }),
    ])
    expect(document.querySelector('.a button')!.textContent).toContain('open_in_new')
    const b = document.querySelector('.b button')!
    expect(b.querySelector('.badge')).not.toBeNull()
    expect(b.textContent).not.toContain('Ctrl+B')
    w.unmount()
  })
})

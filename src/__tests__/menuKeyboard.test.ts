import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// APG menu keys: arrows wrap, Home/End, typeahead, the inline-end arrow / Enter open a flyout submenu with the
// focus in it, the inline-start arrow / Escape leave it, Tab closes the menu and gives the focus back to the trigger
beforeEach(() => { document.body.innerHTML = '' })
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }
const key = async (k: string, opts: KeyboardEventInit = {}) => {
  ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }))
  await tick()
}
const pause = () => new Promise((r) => setTimeout(r, 550))
// happy-dom's timeline doesn't advance: finish the submenu's close so Vue removes it
const finishSub = async () => {
  document.querySelectorAll<HTMLElement>('.m3-submenu, [role=menu]').forEach((el) => el.getAnimations().forEach((a) => a.finish()))
  await tick()
}
const focused = () => (document.activeElement?.querySelector('[data-m3-menu-label]')?.textContent ?? document.activeElement?.textContent ?? '').trim()

async function open() {
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, null, {
      trigger: () => h('button', { class: 'trigger' }, 'Options'),
      default: () => [
        h(MMenuItem, null, () => 'Cut'),
        h(MMenuItem, null, () => 'Copy'),
        h(MMenuItem, null, { default: () => 'Share', children: () => [h(MMenuItem, null, () => 'Email'), h(MMenuItem, null, () => 'Link')] }),
        h(MMenuItem, null, () => 'Delete'),
      ],
    }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  const t = document.querySelector<HTMLElement>('.trigger')!
  t.focus()
  t.click()
  await tick()
  return { w, t }
}

describe('menu keyboard', () => {
  it('arrows wrap, Home and End', async () => {
    const { w } = await open()
    expect(focused()).toBe('Cut')
    await key('ArrowUp')
    expect(focused()).toBe('Delete')
    await key('ArrowDown')
    expect(focused()).toBe('Cut')
    await key('End')
    expect(focused()).toBe('Delete')
    await key('Home')
    expect(focused()).toBe('Cut')
    w.unmount()
  })

  it('typeahead: the next item starting with the letter, a repeated letter cycles', async () => {
    const { w } = await open()
    await key('d')
    expect(focused()).toBe('Delete')
    await pause()
    await key('c')
    expect(focused()).toBe('Cut')
    await key('c')
    expect(focused()).toBe('Copy')
    w.unmount()
  })

  it('ArrowRight opens the submenu with the focus in it; ArrowLeft and Escape go back to the item', async () => {
    const { w } = await open()
    await key('s')
    expect(focused()).toBe('Share')
    await key('ArrowRight')
    expect(document.querySelector('.m3-submenu')).not.toBeNull()
    expect(focused()).toBe('Email')
    await key('ArrowDown')
    expect(focused()).toBe('Link')
    await key('ArrowLeft')
    await finishSub()
    expect(document.querySelector('.m3-submenu')).toBeNull()
    expect(focused()).toBe('Share')
    await pause()
    await key('ArrowRight')
    await key('Escape')
    await finishSub()
    expect(document.querySelector('.m3-submenu')).toBeNull()
    expect(focused()).toBe('Share')
    // the menu itself is still open
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    expect(document.querySelector('.trigger')!.getAttribute('aria-expanded')).toBe('true')
    w.unmount()
  })

  it('Enter on a parent item opens its submenu with the focus in it', async () => {
    const { w } = await open()
    await key('s')
    ;(document.activeElement as HTMLElement).click() // Enter on a button: a click with detail 0
    await tick()
    expect(focused()).toBe('Email')
    w.unmount()
  })

  it('Tab closes the menu and gives the focus back to the trigger', async () => {
    const { w, t } = await open()
    await key('Tab')
    await finishSub()
    expect(document.querySelector('[role=menu]')).toBeNull()
    expect(document.activeElement).toBe(t)
    w.unmount()
  })

  it('choosing an item gives the focus back to the trigger', async () => {
    const { w, t } = await open()
    ;(document.activeElement as HTMLElement).click()
    await tick()
    expect(document.activeElement).toBe(t)
    w.unmount()
  })
})

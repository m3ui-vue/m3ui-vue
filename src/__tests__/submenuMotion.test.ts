import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// A flyout submenu opens and closes like the menu itself (Compose's cascading menus are each a DropdownMenuPopup):
// scale + alpha springs played as a Web Animation, pivoting on the edge that touches its item
beforeEach(() => { document.body.innerHTML = '' })

async function openSub() {
  const w = mount(
    defineComponent({
      setup: () => () =>
        h(MMenu, null, {
          trigger: () => h('button', { class: 'trigger' }, 'open'),
          default: () => h(MMenuItem, { class: 'parent' }, {
            default: () => 'Sort by',
            children: () => [h(MMenuItem, null, () => 'Name'), h(MMenuItem, null, () => 'Date')],
          }),
        }),
    }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  const parent = document.querySelector<HTMLElement>('.parent')!
  parent.getBoundingClientRect = () => ({ left: 100, right: 300, top: 200, bottom: 248, width: 200, height: 48, x: 100, y: 200, toJSON() {} }) as DOMRect
  parent.querySelector('button')!.click()
  await nextTick()
  return w
}

describe('flyout submenu motion', () => {
  it('scales in from the side of its item, like the menu', async () => {
    const w = await openSub()
    const sub = document.querySelector<HTMLElement>('.m3-submenu')!
    const anims = sub.getAnimations()
    expect(anims.length).toBe(1)
    const frames = (anims[0]!.effect as KeyframeEffect).getKeyframes()
    expect(String(frames[0]!.transform)).toContain('scale(0.8')
    expect(Number(frames[0]!.opacity)).toBeLessThan(0.1)
    // to the item's right, starting at its top: the pivot is the left edge, halfway down the item
    expect(sub.style.transformOrigin.startsWith('0% ')).toBe(true)
    w.unmount()
  })

  it('closes with the reversed animation', async () => {
    const w = await openSub()
    const sub = document.querySelector<HTMLElement>('.m3-submenu')!
    sub.getAnimations().forEach((a) => a.finish())
    document.querySelector<HTMLElement>('.parent button')!.click()
    await nextTick()
    const running = sub.getAnimations().filter((a) => a.playState === 'running')
    expect(running.length).toBe(1)
    const frames = (running[0]!.effect as KeyframeEffect).getKeyframes()
    expect(String(frames[frames.length - 1]!.transform)).toContain('scale(0.8')
    w.unmount()
  })
})

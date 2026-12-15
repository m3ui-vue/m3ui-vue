import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'
import MIconButton from '../components/MIconButton.vue'
import MTooltip from '../components/MTooltip.vue'

const open = () => !!document.querySelector('[role="menu"]')

describe('MMenu trigger', () => {
  for (const wrapped of [false, true]) {
    it(`opens from a script's click()${wrapped ? ' through an MTooltip' : ''} (a button's Enter and Space are clicks)`, async () => {
      const btn = () => h(MIconButton, { icon: 'more_vert', label: 'More' })
      const w = mount(MMenu, {
        slots: { trigger: () => (wrapped ? h(MTooltip, { text: 'More' }, { default: btn }) : btn()), default: () => h(MMenuItem, null, () => 'One') },
        attachTo: document.body,
      })
      const b = w.find('button').element as HTMLButtonElement
      b.click()
      await nextTick()
      expect(open()).toBe(true)
      b.click()
      await nextTick()
      await nextTick()
      w.unmount()
      document.body.innerHTML = ''
    })
  }
})

describe('MMenu and scrolling', () => {
  it('a scroll outside moves the open menu with its trigger instead of closing it; it closes once the trigger is out of sight', async () => {
    let top = 100
    const raf: FrameRequestCallback[] = []
    const realRaf = window.requestAnimationFrame
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => raf.push(cb)) as never
    const flush = () => { while (raf.length) raf.shift()!(0) }
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    const w = mount(MMenu, {
      slots: { trigger: () => h(MIconButton, { icon: 'more_vert', label: 'More' }), default: () => h(MMenuItem, null, () => 'One') },
      attachTo: scroller,
    })
    // The wrapper MMenu measures (the component's root is a fragment: it and its portal)
    const trigger = w.find('button').element.closest('div.inline-block') as HTMLElement
    trigger.getBoundingClientRect = () => ({ top, bottom: top + 40, left: 10, right: 50, width: 40, height: 40, x: 10, y: top, toJSON() {} }) as DOMRect
    const b = w.find('button').element as HTMLButtonElement
    b.click()
    // Right away, not on the next tick
    expect(b.getAttribute('aria-expanded')).toBe('true')
    await nextTick()
    flush()
    const panel = () => document.querySelector<HTMLElement>('[role="menu"]')
    expect(panel()).not.toBeNull()
    // The page scrolls (a scrollIntoView before opening, a fling, a live list): the menu stays, below the trigger
    top = 60
    scroller.dispatchEvent(new Event('scroll'))
    flush()
    await nextTick()
    expect(panel()).not.toBeNull()
    expect(panel()!.style.top).toBe(`${60 + 40 + 4}px`)
    // The trigger scrolls out of sight: it closes
    top = -200
    scroller.dispatchEvent(new Event('scroll'))
    flush()
    await nextTick()
    expect(b.getAttribute('aria-expanded')).toBe('false')
    window.requestAnimationFrame = realRaf
    w.unmount()
    scroller.remove()
  })
})

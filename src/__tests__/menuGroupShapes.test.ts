import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'
import MMenuDivider from '../components/MMenuDivider.vue'

// An expressive menu's groups are Compose's DropdownMenuGroup with MenuDefaults.groupShape(index, count): 16dp outer
// corners, 8dp between groups; once hovered, the groups not under the pointer morph to 8dp (InactiveContainerShape)
beforeEach(() => { document.body.innerHTML = '' })

async function open(groups: number) {
  const items = () => {
    const out: any[] = []
    for (let i = 0; i < groups; i++) {
      if (i) out.push(h(MMenuDivider, { gap: true }))
      out.push(h(MMenuItem, null, () => `Item ${i}`))
    }
    return out
  }
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, { variant: 'expressive' }, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: items }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  await nextTick()
  return w
}
const boxes = () => [...document.querySelectorAll<HTMLElement>('[data-m3-menu-group]')]
const settle = () => new Promise((r) => setTimeout(r, 600))

describe('expressive menu group shapes', () => {
  it('first, middle and last groups round their outer corners', async () => {
    const w = await open(3)
    const [a, b, c] = boxes()
    expect(a!.style.borderRadius).toBe('16px 16px 8px 8px')
    expect(b!.style.borderRadius).toBe('8px') // shorthand of 8px all round
    expect(c!.style.borderRadius).toBe('8px 8px 16px 16px')
    expect(a!.parentElement!.className).toContain('gap-0.5')
    w.unmount()
  })

  it('a lone group is 16dp all round', async () => {
    const w = await open(1)
    // one group isn't split into boxes: the panel itself is the group
    expect(boxes()).toHaveLength(0)
    w.unmount()
  })

  it('after a hover, the groups off the pointer morph to 8dp', async () => {
    const w = await open(2)
    const [a, b] = boxes()
    a!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    a!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    b!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await settle()
    expect(a!.style.borderRadius).toBe('8px')
    expect(b!.style.borderRadius).toBe('8px 8px 16px 16px')
    w.unmount()
  })
})

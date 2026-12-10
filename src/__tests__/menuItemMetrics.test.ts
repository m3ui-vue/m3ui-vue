import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// Item metrics from Compose: a plain DropdownMenuItem (AndroidMenu.android.kt → DropdownMenuItemContent) is 48dp
// tall with 12dp sides, labelLarge and 24dp icons, in a panel with 8dp above and below
beforeEach(() => { document.body.innerHTML = '' })

async function open(variant: 'standard' | 'expressive', items: () => any) {
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, { variant }, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: items }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  return w
}
const control = (cls: string) => document.querySelector<HTMLElement>(`.${cls} > button`)!

describe('standard menu item metrics', () => {
  it('plain items: 48dp, 12dp sides, labelLarge, 24dp icon; panel 8dp padding', async () => {
    const w = await open('standard', () => [h(MMenuItem, { class: 'plain', icon: 'edit' }, () => 'Edit')])
    const c = control('plain')
    expect(c.className).toMatch(/\bmin-h-12\b/)
    expect(c.className).toMatch(/\bpx-3\b/)
    expect(c.className).toContain('text-label-large')
    expect(c.className).not.toContain('text-body-large')
    expect(c.querySelector('.material-symbols-outlined')!.getAttribute('style')).toContain('24px')
    expect(document.querySelector('.overscroll-contain')!.className).toMatch(/\bpy-2\b/)
    w.unmount()
  })

  it('selectable items keep the segmented metrics (bodyLarge, 20dp icon)', async () => {
    const w = await open('standard', () => [h(MMenuItem, { class: 'sel', icon: 'edit', selected: true }, () => 'Edit')])
    const c = control('sel')
    expect(c.className).toContain('text-body-large')
    expect(c.querySelector('.material-symbols-outlined')!.getAttribute('style')).toContain('20px')
    w.unmount()
  })
})

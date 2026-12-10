import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// Menu.kt / MenuDefaults.kt: the shaped DropdownMenuItemContent (selectable / checkable items, every item of an
// expressive menu) spaces its parts with MenuDefaults.itemHorizontalArrangement, 8dp (12dp only under the
// precision-pointer flag, off by default); the baseline DropdownMenuItemContent pads the label 12dp. A disabled
// selected item takes SelectableMenuItemColors' disabled colors (the menu's container, on-surface content).
// DropdownMenuItemTrailingLabel is labelLarge in the trailing icon color.
beforeEach(() => { document.body.innerHTML = '' })

async function open(props: Record<string, unknown>, items?: () => any) {
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, props, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: items }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  await nextTick()
  return w
}
const control = (cls: string) => document.querySelector<HTMLElement>(`.${cls} > :first-child`)!

describe('menu item spacing (MenuArrangement)', () => {
  it('shaped items space their parts 8dp apart, plain baseline items 12dp, with no extra margin before the trailing part', async () => {
    const w = await open({}, () => [
      h(MMenuItem, { class: 'plain', icon: 'edit', trailingIcon: 'star' }, () => 'Edit'),
      h(MMenuItem, { class: 'sel', icon: 'edit', selected: false, trailingIcon: 'star' }, () => 'Pick'),
    ])
    expect(control('plain').className).toMatch(/\bgap-3\b/)
    expect(control('sel').className).toMatch(/\bgap-2\b/)
    expect(control('sel').className).not.toMatch(/\bgap-3\b/)
    const trailing = control('plain').querySelectorAll('.material-symbols-outlined')[1]!
    expect(trailing.className).not.toMatch(/\bms-3\b/)
    w.unmount()
  })

  it('expressive plain items are shaped too: 8dp', async () => {
    const w = await open({ variant: 'expressive' }, () => [h(MMenuItem, { class: 'plain', icon: 'edit' }, () => 'Edit')])
    expect(control('plain').className).toMatch(/\bgap-2\b/)
    w.unmount()
  })

  it('the selected check slides in to 28px (20dp icon + 8dp)', async () => {
    const w = await open({}, () => [h(MMenuItem, { class: 'sel', selected: true }, () => 'Pick')])
    const slot = control('sel').querySelector<HTMLElement>('span.overflow-hidden')!
    expect(slot.style.width).toBe('28px')
    w.unmount()
  })

  it('the shortcut is labelLarge in on-surface-variant, at full opacity', async () => {
    const w = await open({}, () => [h(MMenuItem, { class: 'plain', shortcut: 'Ctrl+C' }, () => 'Copy')])
    const sc = Array.from(control('plain').querySelectorAll('span')).find((s) => s.textContent === 'Ctrl+C')!
    expect(sc.className).toContain('text-label-large')
    expect(sc.className).toContain('text-on-surface-variant')
    expect(sc.className).not.toContain('opacity-60')
    w.unmount()
  })
})

describe('disabled selected item', () => {
  it('drops the selected container and color but keeps aria-checked', async () => {
    const w = await open({}, () => [
      h(MMenuItem, { class: 'a', selected: true, disabled: true }, () => 'A'),
      h(MMenuItem, { class: 'b', selected: true }, () => 'B'),
    ])
    expect(control('a').className).not.toContain('bg-tertiary-container')
    expect(control('a').className).toContain('text-on-surface')
    expect(control('a').getAttribute('aria-checked')).toBe('true')
    expect(control('b').className).toContain('bg-tertiary-container')
    w.unmount()
  })
})

describe('items prop groups', () => {
  it('renders a group entry as an MMenuGroup with its title, its own box in an expressive menu', async () => {
    const w = await open({
      variant: 'expressive',
      items: [
        { group: [{ label: 'Cut' }, { label: 'Copy' }], title: 'Edit' },
        { group: [{ label: 'Bold', checked: true }], title: 'Format' },
      ],
    })
    const groups = document.querySelectorAll('[data-m3-menu-group]')
    expect(groups.length).toBe(2)
    expect(groups[0]!.querySelector('[role=group]')!.getAttribute('aria-label')).toBe('Edit')
    expect(groups[1]!.textContent).toContain('Format')
    expect(groups[1]!.querySelector('[role=menuitemcheckbox]')!.getAttribute('aria-checked')).toBe('true')
    w.unmount()
  })
})

describe('menu width (DropdownMenuItemDefaultMinWidth / MaxWidth)', () => {
  it('items are 112–280dp wide and the panel just wraps them (no fixed 192px minimum)', async () => {
    const w = await open({}, () => [h(MMenuItem, { class: 'it' }, () => 'Cut')])
    const item = document.querySelector<HTMLElement>('.it')!
    expect(item.className).toMatch(/min-w-\[112px\]/)
    expect(item.className).toMatch(/max-w-\[280px\]/)
    expect(document.querySelector<HTMLElement>('[role=menu]')!.className).not.toMatch(/\bmin-w-48\b/)
    w.unmount()
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, type Component } from 'vue'
import MIconButton from '../components/MIconButton.vue'
import MBottomAppBar from '../components/MBottomAppBar.vue'
import MAppBar from '../components/MAppBar.vue'
import MCard from '../components/MCard.vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MNavigationRail from '../components/MNavigationRail.vue'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'
import MSearchBar from '../components/MSearchBar.vue'
import MDialog from '../components/MDialog.vue'

// Compose's containers provide LocalContentColor to the icon buttons inside them (IconButtonDefaults.iconButtonColors()
// reads it); ours set --m3-content-color, which MIconButton reads. Only where Compose's color differs from
// on-surface-variant, MIconButton's fallback.
let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
})

const btn = (icon: string) => () => h(MIconButton, { icon, label: icon })

// The value the nearest provider gives the button with that icon
function provided(icon: string) {
  const b = document.querySelector(`[aria-label="${icon}"]`)
  expect(b, icon).not.toBeNull()
  const p = b!.parentElement!.closest('[class*="[--m3-content-color:"]')
  return p ? /\[--m3-content-color:([^\]]+)\]/.exec(p.className)![1] : undefined
}

async function render(c: Component, props: Record<string, unknown>, slots: Record<string, () => unknown>) {
  w = mount(c, { props, slots, attachTo: document.body } as never)
  await nextTick()
  await nextTick()
}

describe('content color providers', () => {
  it('app bars and cards pass their own content color (contentColorFor(containerColor))', async () => {
    await render(MBottomAppBar, { color: 'primary' }, { default: btn('bab') })
    expect(provided('bab')).toBe('currentColor')
    w!.unmount()
    await render(MAppBar, {}, { trailing: btn('ab') })
    expect(provided('ab')).toBe('currentColor')
    w!.unmount()
    await render(MCard, {}, { default: btn('card') })
    expect(provided('card')).toBe('currentColor')
  })

  it('sheets, rails and drawers give on-surface', async () => {
    await render(MBottomSheet, { modelValue: true }, { default: btn('sheet') })
    expect(provided('sheet')).toBe('var(--color-on-surface)')
    w!.unmount()
    await render(MNavigationRail, { items: [] }, { menu: btn('rail') })
    expect(provided('rail')).toBe('var(--color-on-surface)')
    w!.unmount()
    await render(MNavigationDrawer, { modelValue: true, items: [] }, { header: btn('drawer') })
    expect(provided('drawer')).toBe('var(--color-on-surface)')
  })

  it("the search bar's leading icon is on-surface; its trailing one keeps the fallback", async () => {
    await render(MSearchBar, {}, { leading: btn('lead'), trailing: btn('trail') })
    expect(provided('lead')).toBe('var(--color-on-surface)')
    expect(provided('trail')).toBeUndefined()
  })

  it("a dialog's title follows its color, its actions get primary (buttonContentColor)", async () => {
    await render(MDialog, { modelValue: true, title: 'T' }, { default: btn('text'), actions: btn('act') })
    expect(provided('act')).toBe('var(--color-primary)')
    expect(provided('text')).toBe('currentColor')
  })
})

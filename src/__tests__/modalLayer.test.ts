import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MDialog from '../components/MDialog.vue'
import MBottomSheet from '../components/MBottomSheet.vue'

// Modal surfaces stack by opening order, whatever their kind: a dialog opened from a sheet goes on top of it
// (MConfirmDialog used to open behind MBottomSheet: dialogs had z-index 50, sheets 200)

const mounted: VueWrapper[] = []
afterEach(() => { mounted.splice(0).forEach((w) => w.unmount()); document.body.innerHTML = '' })

function open<T>(comp: T, text: string) {
  const w = mount(comp as never, { props: { modelValue: true }, slots: { default: text }, attachTo: document.body })
  mounted.push(w)
  return w
}

function zOf(text: string) {
  const el = [...document.body.querySelectorAll<HTMLElement>('.fixed.inset-0')].find((e) => e.textContent?.includes(text))!
  return Number(el.style.zIndex)
}

describe('modal layers', () => {
  it('a dialog opened from a bottom sheet is above it', async () => {
    open(MBottomSheet, 'sheet-content')
    await nextTick()
    open(MDialog, 'dialog-content')
    await nextTick()
    expect(zOf('dialog-content')).toBeGreaterThan(zOf('sheet-content'))
  })

  it('a sheet opened from a dialog is above it', async () => {
    open(MDialog, 'dialog-content')
    await nextTick()
    open(MBottomSheet, 'sheet-content')
    await nextTick()
    expect(zOf('sheet-content')).toBeGreaterThan(zOf('dialog-content'))
  })

  it('stays under menus, tooltips and toasts', async () => {
    open(MDialog, 'dialog-content')
    await nextTick()
    expect(zOf('dialog-content')).toBeLessThan(300)
  })
})

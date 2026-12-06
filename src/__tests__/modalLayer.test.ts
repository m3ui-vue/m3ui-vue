import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MDialog from '../components/MDialog.vue'
import MBottomSheet from '../components/MBottomSheet.vue'
import MSideSheet from '../components/MSideSheet.vue'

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

describe('modal sheets lock the page scroll', () => {
  it.each([['MBottomSheet', MBottomSheet], ['MSideSheet', MSideSheet]])('%s locks while open and releases on close', async (_, comp) => {
    const w = open(comp, 'sheet')
    await nextTick()
    expect(document.body.style.overflow).toBe('hidden')
    await w.setProps({ modelValue: false })
    expect(document.body.style.overflow).toBe('')
  })
})

describe('modal sheets keep the wheel inside', () => {
  it('drops a wheel over the scrim (an app scrolling inside its own container moved under the sheet)', async () => {
    open(MBottomSheet, 'sheet')
    await nextTick()
    const scrim = document.querySelector<HTMLElement>('[data-sheet-scrim]')!
    const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
    scrim.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })

  it('lets it through where it scrolls the sheet content', async () => {
    open(MSideSheet, 'sheet')
    await nextTick()
    const scroller = [...document.querySelectorAll<HTMLElement>('[data-sheet-panel] *')].find((e) => e.className.includes('overflow-y-auto'))!
    scroller.style.overflowY = 'auto' // happy-dom doesn't load Tailwind's classes
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 })
    Object.defineProperty(scroller, 'clientHeight', { value: 300 })
    const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
    scroller.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })
})

describe('every modal surface keeps the wheel inside', () => {
  it('MDialog drops a wheel over its scrim', async () => {
    open(MDialog, 'dialog-content')
    await nextTick()
    const root = [...document.body.querySelectorAll<HTMLElement>('.fixed.inset-0')].find((e) => e.textContent?.includes('dialog-content'))!
    const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
    root.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MDialog from '../components/MDialog.vue'

// AlertDialog.kt: BasicAlertDialog(properties: DialogProperties), whose dismissOnBackPress and dismissOnClickOutside
// are separate flags (both true by default). `persistent` keeps meaning both off (and no close button).

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function open(props: Record<string, unknown> = {}) {
  wrapper = mount(MDialog, {
    props: { modelValue: true, title: 'Discard draft?', ...props },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  const scrim = document.body.querySelector('[role="dialog"]')!.parentElement as HTMLElement
  return {
    clickScrim: async () => { scrim.click(); await nextTick() },
    escape: async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await nextTick() },
    closed: () => (wrapper!.emitted('update:modelValue') ?? []).some((e) => e[0] === false),
  }
}

describe('MDialog dismissOnScrim / dismissOnEscape (DialogProperties)', () => {
  it('both on by default', async () => {
    let d = open()
    await d.clickScrim()
    expect(d.closed()).toBe(true)
    wrapper!.unmount()
    d = open()
    await d.escape()
    expect(d.closed()).toBe(true)
  })

  it('dismiss-on-scrim false: the scrim does nothing, Escape still closes', async () => {
    const d = open({ dismissOnScrim: false })
    await d.clickScrim()
    expect(d.closed()).toBe(false)
    await d.escape()
    expect(d.closed()).toBe(true)
  })

  it('dismiss-on-escape false: Escape does nothing, the scrim and the close button still close', async () => {
    const d = open({ dismissOnEscape: false })
    await d.escape()
    expect(d.closed()).toBe(false)
    expect(document.body.querySelector('[data-dialog-close]')).not.toBeNull()
    await d.clickScrim()
    expect(d.closed()).toBe(true)
  })

  it('persistent still blocks both, whatever the flags say', async () => {
    const d = open({ persistent: true, dismissOnScrim: true, dismissOnEscape: true })
    await d.clickScrim()
    await d.escape()
    expect(d.closed()).toBe(false)
  })
})

// A press that starts inside and ends on the scrim (a slider dragged out of the dialog, text selected past its edge)
// makes the browser fire `click` on the scrim, the element both points share: it closed the dialog
describe('MDialog scrim: only a click that started on it', () => {
  it('stays open after a drag from the content that ends on the scrim, closes on a click on the scrim', async () => {
    wrapper = mount(MDialog, {
      props: { modelValue: true, title: 'Volume' },
      slots: { default: '<input type="range" class="slider" />' },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    const scrim = document.body.querySelector('[role="dialog"]')!.parentElement as HTMLElement
    const slider = document.body.querySelector('.slider') as HTMLElement
    const closed = () => (wrapper!.emitted('update:modelValue') ?? []).some((e) => e[0] === false)
    slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    scrim.click()
    await nextTick()
    expect(closed()).toBe(false)
    scrim.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    scrim.click()
    await nextTick()
    expect(closed()).toBe(true)
  })
})


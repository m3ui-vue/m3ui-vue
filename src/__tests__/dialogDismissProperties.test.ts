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

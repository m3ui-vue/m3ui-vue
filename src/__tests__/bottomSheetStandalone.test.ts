import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MBottomSheet from '../components/MBottomSheet.vue'

// Compose's standalone BottomSheet (BottomSheet.kt) and its SheetState (rememberBottomSheetState):
// the partially expanded anchor is half the sheet, at most half the screen (calculatePartiallyExpandedOffset with
// isBottomSheetPartiallyExpandedDeterministicEnabled, on by default), it's in SheetState's enabledValues by default,
// so show() opens there; maxWidth = SheetMaxWidth 640dp; shadowElevation 0. happy-dom has no layout: the panel is
// 400px tall on a 600px tall screen.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const panel = () => document.querySelector<HTMLElement>('[data-sheet-panel]')!

async function open(props: Record<string, unknown> = {}, attachTo: HTMLElement = document.body) {
  const w = mount(MBottomSheet, {
    props: { modelValue: true, ...props },
    slots: { default: '<div>content</div>' },
    attachTo,
    global: { stubs: { transition: false } },
  })
  await nextTick()
  await nextTick()
  panel().getAnimations().forEach((a) => a.finish())
  return w
}

describe('MBottomSheet as Compose\'s standalone BottomSheet', () => {
  it('modal false opens partially expanded, at half its height (BottomSheet\'s default SheetState)', async () => {
    const w = await open({ modal: false })
    expect(panel().style.transform).toBe('translateY(50%)')
    w.unmount()
  })

  it('partialAnchor "sheet": the partial state shows half the sheet, even one shorter than half the screen', async () => {
    const tall = await open({ partial: true, partialAnchor: 'sheet' })
    expect(panel().style.transform).toBe('translateY(50%)')
    tall.unmount()
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200)
    const short = await open({ partial: true, partialAnchor: 'sheet' })
    expect(panel().style.transform).toBe('translateY(50%)')
    short.unmount()
  })

  it('a modal sheet opens at half its height too (ModalBottomSheet\'s default rememberBottomSheetState(Hidden))', async () => {
    const w = await open()
    expect(panel().style.transform).toBe('translateY(50%)')
    w.unmount()
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200)
    const short = await open()
    expect(panel().style.transform).toBe('translateY(50%)')
    short.unmount()
  })

  it('partialAnchor "screen" keeps the legacy rule: half the screen, only for a sheet taller than that', async () => {
    const w = await open({ partial: true, partialAnchor: 'screen' })
    expect(panel().style.transform).toBe('translateY(25%)')
    w.unmount()
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200)
    const short = await open({ partial: true, partialAnchor: 'screen' })
    expect(panel().style.transform).toBe('translateY(0%)')
    short.unmount()
  })

  it('inline renders in place and measures its anchors against the parent', async () => {
    const host = document.createElement('div')
    host.className = 'host'
    document.body.appendChild(host)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
    const w = await open({ modal: false, inline: true }, host)
    expect(host.contains(panel())).toBe(true)
    expect(panel().parentElement!.classList.contains('absolute')).toBe(true)
    expect(panel().parentElement!.classList.contains('fixed')).toBe(false)
    // half of min(parent 300, sheet 400) visible: (400 - 150) / 400
    expect(panel().style.transform).toBe('translateY(62.5%)')
    w.unmount()
  })

  it('no shadow by default (shadowElevation 0); shadowElevation and maxWidth are settable', async () => {
    const plain = await open({ partial: false })
    expect(panel().className).not.toMatch(/shadow-elevation/)
    expect(panel().style.maxWidth).toBe('640px')
    plain.unmount()
    const w = await open({ shadowElevation: 1, maxWidth: 'none' })
    expect(panel().classList.contains('shadow-elevation-1')).toBe(true)
    expect(panel().style.maxWidth).toBe('none')
    w.unmount()
  })
})

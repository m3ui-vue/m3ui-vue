import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MSearchBar from '../components/MSearchBar.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

const view = () => document.body.querySelector<HTMLElement>('[data-search-view]')
const pill = () => wrapper!.find('.rounded-full.h-14').element as HTMLElement
const BAR = { top: 100, left: 40, width: 300, height: 56 }

function mockBar() {
  const r = { ...BAR, right: BAR.left + BAR.width, bottom: BAR.top + BAR.height, x: BAR.left, y: BAR.top }
  pill().getBoundingClientRect = () => ({ ...r, toJSON: () => r }) as DOMRect
}

function mountBar(props: Record<string, unknown>, slots: Record<string, () => unknown> = {}) {
  wrapper = mount(MSearchBar, {
    props,
    slots,
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  mockBar()
  return wrapper
}

describe('MSearchBar collapsed bar', () => {
  it('keeps its place in the page while expanded (hidden, not display: none)', async () => {
    mountBar({ variant: 'docked' })
    await wrapper!.setProps({ expanded: true })
    await nextTick()
    expect(pill().style.display).not.toBe('none')
    expect(pill().classList).toContain('invisible')
  })

  it('has a 24dp leading icon, 16dp from the text (SearchBarTokens)', () => {
    mountBar({})
    expect(pill().classList).toContain('gap-4')
    expect(pill().querySelector('.material-symbols-outlined, [aria-hidden]')?.getAttribute('style') ?? '').toContain('24px')
  })
})

describe('MSearchBar docked', () => {
  it('opened through v-model:expanded, sits over the bar and focuses its input', async () => {
    mountBar({ variant: 'docked' })
    await wrapper!.setProps({ expanded: true })
    await nextTick()
    await nextTick()
    const panel = view()!
    expect(panel.style.top).toBe('100px')
    expect(panel.style.left).toBe('40px')
    expect(panel.style.width).toBe('300px')
    expect(document.activeElement).toBe(panel.querySelector('input'))
  })

  it('is at least 240dp and at most 2/3 of the screen tall (DockedExpandedTable*)', async () => {
    mountBar({ variant: 'docked', expanded: true })
    await nextTick()
    expect(view()!.className).toContain('min-h-[min(240px,66.667dvh)]')
    expect(view()!.className).toContain('max-h-[66.667dvh]')
  })

  it('opens downward from the bar: a clip-path from the bar height, on a spring', async () => {
    mountBar({ variant: 'docked' })
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() { return (this as HTMLElement).hasAttribute('data-search-view') ? 400 : 0 },
    })
    try {
      await wrapper!.setProps({ expanded: true })
      await nextTick()
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', desc)
    }
    const anims = view()!.getAnimations()
    expect(anims.length).toBe(1)
    const kf = (anims[0]!.effect as KeyframeEffect).getKeyframes()
    // 400px panel shown down to the bar's 56px at first, whole at the end
    expect(kf[0]!.clipPath).toBe('inset(0px 0px 344px 0px round 28px)')
    expect(kf.at(-1)!.clipPath).toBe('inset(0px 0px 0px 0px round 28px)')
    anims.forEach((a) => a.finish())
  })
})

describe('MSearchBar docked-gap (ExpandedDockedSearchBarWithGap)', () => {
  it('keeps the pill, opens a 12dp dropdown 2dp below it over a scrim, with no divider', async () => {
    mountBar({ variant: 'docked-gap' }, { default: () => h('button', 'Result') })
    await wrapper!.setProps({ expanded: true })
    await nextTick()
    const panel = view()!
    expect(panel.querySelector('[data-sv-scrim]')!.classList).toContain('bg-scrim/32')
    const box = panel.querySelector<HTMLElement>('[data-sv-box]')!
    expect(box.style.top).toBe('100px')
    expect(box.style.width).toBe('300px')
    expect(panel.querySelector('[data-sv-field]')!.classList).toContain('rounded-full')
    const dropdown = panel.querySelector('[data-sv-content]')!
    expect(dropdown.classList).toContain('rounded-[12px]')
    expect(dropdown.classList).toContain('mt-0.5')
    expect(dropdown.className).toContain('max-h-[calc(50dvh-58px)]')
    expect(panel.querySelector('.h-px')).toBeNull()
  })

  it('collapses on a click on the scrim', async () => {
    mountBar({ variant: 'docked-gap', expanded: true })
    await nextTick()
    view()!.querySelector<HTMLElement>('[data-sv-scrim]')!.click()
    await nextTick()
    expect(wrapper!.emitted('update:expanded')!.at(-1)).toEqual([false])
  })
})

describe('MSearchBar fullscreen', () => {
  it('is a modal dialog stacked by the modal layer, not a fixed z-index', async () => {
    mountBar({ variant: 'fullscreen', expanded: true })
    await nextTick()
    const panel = view()!
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(panel.classList).not.toContain('z-500')
    expect(Number(panel.style.zIndex)).toBeGreaterThan(200)
  })

  it('grows out of the bar: clip-path from its bounds with 28dp corners, row moved onto it', async () => {
    mountBar({ variant: 'fullscreen' })
    await wrapper!.setProps({ expanded: true })
    await nextTick()
    const panel = view()!
    const clip = panel.getAnimations().find((a) => {
      const kf = (a.effect as KeyframeEffect).getKeyframes()
      return kf[0] && 'clipPath' in kf[0]
    })
    expect(clip).toBeDefined()
    const first = (clip!.effect as KeyframeEffect).getKeyframes()[0]!.clipPath as string
    expect(first).toContain('100px')
    expect(first).toContain('round 28px')
    const field = panel.querySelector<HTMLElement>('[data-sv-field]')!
    expect(field.getAnimations().length).toBeGreaterThan(0)
    panel.querySelectorAll<HTMLElement>('*').forEach((el) => el.getAnimations().forEach((a) => a.finish()))
    panel.getAnimations().forEach((a) => a.finish())
  })

  it('with the bar hidden, grows from Compose\'s fallback bounds (360 x 56 at the top start), not from a 0 x 0 box', async () => {
    mountBar({ variant: 'fullscreen' })
    pill().getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    const vw = window.innerWidth
    const vh = window.innerHeight
    const proto = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.hasAttribute('data-search-view')) return { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
      return proto.call(this)
    }
    try {
      await wrapper!.setProps({ expanded: true })
      await nextTick()
    } finally {
      HTMLElement.prototype.getBoundingClientRect = proto
    }
    const panel = view()!
    const clip = panel.getAnimations().find((a) => 'clipPath' in ((a.effect as KeyframeEffect).getKeyframes()[0] ?? {}))!
    const first = (clip.effect as KeyframeEffect).getKeyframes()[0]!.clipPath
    expect(first).toBe(`inset(0px ${vw - Math.min(360, vw)}px ${vh - 56}px 0px round 28px)`)
    panel.getAnimations().forEach((a) => a.finish())
  })

  it('collapses back into the bar before it goes', async () => {
    mountBar({ variant: 'fullscreen', expanded: true })
    await nextTick()
    await wrapper!.setProps({ expanded: false })
    await nextTick()
    const panel = view()
    expect(panel).not.toBeNull()
    const anims = panel!.getAnimations()
    expect(anims.length).toBeGreaterThan(0)
    anims.forEach((a) => a.finish())
    panel!.querySelectorAll<HTMLElement>('*').forEach((el) => el.getAnimations().forEach((a) => a.finish()))
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
    expect(view()).toBeNull()
  })
})

describe('MSearchBar keyboard', () => {
  it('ArrowDown in the expanded input moves to the first result', async () => {
    mountBar({ variant: 'docked', expanded: true }, { default: () => [h('button', { id: 'r1' }, 'One'), h('button', 'Two')] })
    await nextTick()
    const input = view()!.querySelector('input')!
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(document.activeElement?.id).toBe('r1')
  })
})

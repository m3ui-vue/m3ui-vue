import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MTextClamp from '../components/MTextClamp.vue'
import { splitMiddle } from '../composables/_middleEllipsis'

let w: VueWrapper<InstanceType<typeof MTextClamp>> | undefined
let full = 100
/** happy-dom has no layout: the content is `full` px tall, cut at 60 while the clamp class is on */
const clampOn = (el: Element) => !!el.closest('.m3-text-clamp__box--clamped')
const spies = [
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => full),
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return clampOn(this) ? Math.min(60, full) : full }),
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return clampOn(this) ? Math.min(60, full) : full }),
]
void spies

function make(props: Record<string, unknown> = {}, slots = {}) {
  w = mount(MTextClamp, { props: { text: 'Lorem ipsum', ...props }, slots, attachTo: document.body }) as never
  return w!
}
const isClamped = () => w!.find('.m3-text-clamp__box').classes().includes('m3-text-clamp__box--clamped')

afterEach(() => { w?.unmount(); w = undefined; full = 100; delete document.documentElement.dataset.m3Motion })

describe('MTextClamp', () => {
  it('offers Show more only when the text is really cut', async () => {
    make()
    await nextTick()
    const b = w!.find('button')
    expect(b.text()).toBe('Show more')
    expect(b.attributes('aria-expanded')).toBe('false')
    expect(b.attributes('aria-controls')).toBe(w!.find('.m3-text-clamp__content').attributes('id'))
    expect(w!.emitted('clamp')).toEqual([[true]])
    w!.unmount()
    full = 40
    make()
    await nextTick()
    expect(w!.find('button').exists()).toBe(false)
    expect(w!.emitted('clamp')).toBeUndefined()
  })

  it('keeps the whole text in the page while cut', () => {
    make({ text: 'a long text' })
    expect(w!.find('.m3-text-clamp__content').text()).toBe('a long text')
    expect(w!.html()).not.toContain('aria-hidden')
  })

  it('opens and closes, at once with reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    make()
    await nextTick()
    await w!.find('button').trigger('click')
    expect(w!.emitted('update:expanded')).toEqual([[true]])
    expect(isClamped()).toBe(false)
    expect(w!.find('button').text()).toBe('Show less')
    expect(w!.find('button').attributes('aria-expanded')).toBe('true')
    await w!.find('button').trigger('click')
    expect(isClamped()).toBe(true)
  })

  it('animates the height between the two, keeping all the text until it has closed', async () => {
    const runs: { frames: Keyframe[]; finish: () => void; cancel: () => void }[] = []
    const spy = vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation((frames) => {
      let finish!: () => void
      const finished = new Promise<void>((r) => (finish = r))
      const run = { frames: frames as Keyframe[], finish, cancel: vi.fn(), finished }
      runs.push(run)
      return run as never
    })
    make()
    await nextTick()
    await w!.find('button').trigger('click')
    await nextTick()
    expect(runs[0]!.frames.map((f) => f.height)).toEqual(['60px', '100px'])
    runs[0]!.finish()
    await new Promise((r) => setTimeout(r))
    await w!.find('button').trigger('click')
    await nextTick()
    expect(runs[1]!.frames.map((f) => f.height)).toEqual(['100px', '60px'])
    expect(isClamped()).toBe(false)
    runs[1]!.finish()
    await new Promise((r) => setTimeout(r))
    expect(isClamped()).toBe(true)
    spy.mockRestore()
  })

  it('measures again when the text changes, also while open', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    make({ expanded: true })
    await nextTick()
    expect(w!.find('button').text()).toBe('Show less')
    full = 20
    await w!.setProps({ text: 'short' })
    await nextTick()
    expect(w!.find('button').exists()).toBe(false)
    expect(w!.emitted('clamp')).toEqual([[true], [false]])
  })

  it('follows v-model:expanded and cannot be closed without `collapsible`', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    make({ expanded: false, collapsible: false })
    await nextTick()
    await w!.setProps({ expanded: true })
    await nextTick()
    expect(isClamped()).toBe(false)
    expect(w!.find('button').exists()).toBe(false)
    expect(w!.emitted('update:expanded')).toBeUndefined()
  })

  it('takes lines, a height, and keeps a cut text from fading when it fits', async () => {
    make({ lines: 0 })
    expect(w!.find('.m3-text-clamp__box').attributes('style')).toContain('--m3-clamp-lines: 1')
    await w!.setProps({ maxHeight: 120 } as never)
    await nextTick()
    const box = w!.find('.m3-text-clamp__box')
    expect(box.attributes('style')).toContain('--m3-clamp-height: 120px')
    expect(box.classes()).toContain('m3-text-clamp__box--fade')
    full = 10
    await w!.setProps({ text: 'x' })
    await nextTick()
    expect(box.classes()).not.toContain('m3-text-clamp__box--fade')
  })

  it('puts the toggle inline, or takes yours', async () => {
    make({ toggle: 'inline', moreLabel: 'more' })
    await nextTick()
    expect(w!.find('.m3-text-clamp__inline button').text()).toBe('more')
    w!.unmount()
    make({}, { toggle: (s: { expanded: boolean; toggle: () => void }) => h('a', { onClick: s.toggle }, String(s.expanded)) })
    await nextTick()
    document.documentElement.dataset.m3Motion = 'reduce'
    await w!.find('a').trigger('click')
    expect(w!.find('a').text()).toBe('true')
  })

  it('opens when the keyboard reaches something hidden', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    make({}, { default: () => h('a', { href: '#' }, 'link') })
    await nextTick()
    const a = w!.find('a').element as HTMLElement
    w!.find('.m3-text-clamp__content').element.getBoundingClientRect = () => ({ bottom: 60 }) as DOMRect
    a.getBoundingClientRect = () => ({ bottom: 90 }) as DOMRect
    a.focus()
    await nextTick()
    expect(isClamped()).toBe(false)
  })

  it('cuts in the middle, whole in the page and with no toggle', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    make({ text: 'quarterly-report-2026.pdf', ellipsis: 'middle' })
    await nextTick()
    expect(w!.find('.m3-text-clamp__head').text()).toBe('quarterly-report-')
    expect(w!.find('.m3-text-clamp__tail').text()).toBe('2026.pdf')
    const content = w!.find('.m3-text-clamp__content')
    expect(content.element.textContent).toBe('quarterly-report-2026.pdf')
    expect(content.attributes('title')).toBe('quarterly-report-2026.pdf')
    expect(w!.find('button').exists()).toBe(false)
    width.mockRestore()
  })
})

describe('splitMiddle', () => {
  it('keeps the extension, the end asked for, and whole characters', () => {
    expect(splitMiddle('backup-2026-01.tar.gz')).toEqual(['backup-202', '6-01.tar.gz'])
    expect(splitMiddle('0x71C7656EC7ab88b098defB751B7401B5f6d8976F')[1]).toBe('d8976F')
    expect(splitMiddle('abcdef', 2)).toEqual(['abcd', 'ef'])
    expect(splitMiddle('ab', 10)).toEqual(['', 'ab'])
    expect(splitMiddle('ab', 0)).toEqual(['ab', ''])
    expect(splitMiddle('')).toEqual(['', ''])
    expect(splitMiddle('.gitignore')[1]).toBe('ignore')
    expect(splitMiddle('go👨‍👩‍👧x', 2)).toEqual(['go', '👨‍👩‍👧x'])
  })
})

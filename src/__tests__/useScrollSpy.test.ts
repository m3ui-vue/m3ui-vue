import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { pickActiveSection, useScrollSpy, type ScrollSpyOptions, type ScrollSpyReturn } from '../composables/useScrollSpy'

// A fake IntersectionObserver: the tests fire it by hand when a section crosses the line, as the real one would
const observers = new Set<FakeIO>()
class FakeIO {
  cb: IntersectionObserverCallback
  options?: IntersectionObserverInit
  constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) { this.cb = cb; this.options = options; observers.add(this) }
  observe() {}
  disconnect() { observers.delete(this) }
  unobserve() {}
  takeRecords() { return [] }
}
const fireIO = () => observers.forEach((o) => o.cb([], o as unknown as IntersectionObserver))
const frame = () => new Promise((r) => setTimeout(r, 32))

// A scroll box 400px tall; sections at the given tops (content coordinates) with the given total height
function makeBox(tops: number[], total: number, view = 400) {
  const root = document.createElement('div')
  root.style.overflowY = 'auto'
  let y = 0
  Object.defineProperty(root, 'scrollTop', { get: () => y, set: (v: number) => { y = v }, configurable: true })
  Object.defineProperty(root, 'clientHeight', { value: view, configurable: true })
  Object.defineProperty(root, 'scrollHeight', { value: total, configurable: true })
  root.getBoundingClientRect = () => ({ top: 0, bottom: view, left: 0, right: 300, width: 300, height: view, x: 0, y: 0, toJSON() {} })
  const sections = tops.map((top, i) => {
    const s = document.createElement('section')
    s.id = `s${i}`
    s.getBoundingClientRect = () => ({ top: top - y, bottom: top - y + 50, left: 0, right: 300, width: 300, height: 50, x: 0, y: top - y, toJSON() {} })
    root.appendChild(s)
    return s
  })
  const scrollTo = vi.fn()
  root.scrollTo = scrollTo as unknown as typeof root.scrollTo
  document.body.appendChild(root)
  return {
    root,
    sections,
    scrollTo,
    async scroll(to: number) {
      y = Math.min(to, total - view)
      root.dispatchEvent(new Event('scroll'))
      fireIO()
      await frame()
    },
  }
}

let wrapper: VueWrapper | undefined
function spyOn(options: ScrollSpyOptions): ScrollSpyReturn {
  let spy!: ScrollSpyReturn
  wrapper = mount(defineComponent({ setup() { spy = useScrollSpy(options); return () => h('div') } }), { attachTo: document.body })
  return spy
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', FakeIO)
  delete document.documentElement.dataset.m3Motion
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
})

describe('pickActiveSection', () => {
  it('is the last section whose top passed the line', () => {
    expect(pickActiveSection([10, 300, 800], 0, false, 400)).toBe(-1)
    expect(pickActiveSection([-10, 300, 800], 0, false, 400)).toBe(0)
    expect(pickActiveSection([-500, -50, 300], 0, false, 400)).toBe(1)
    // The offset moves the line down
    expect(pickActiveSection([-500, 60, 300], 64, false, 400)).toBe(1)
    // A fraction short of the line still counts
    expect(pickActiveSection([-500, 64.6, 300], 64, false, 400)).toBe(1)
  })

  it('gives the bottom of the scroll to the last section in view, even a short one', () => {
    expect(pickActiveSection([-800, -100, 250], 0, true, 400)).toBe(2)
    // A section still below the view doesn't win
    expect(pickActiveSection([-800, -100, 450], 0, true, 400)).toBe(1)
  })
})

describe('useScrollSpy', () => {
  it('follows the sections as the box scrolls (selector targets, nearest scrolling ancestor)', async () => {
    const box = makeBox([0, 600, 1200], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    expect(spy.ids.value).toEqual(['s0', 's1', 's2'])
    expect(spy.activeId.value).toBe('s0')
    await box.scroll(650)
    expect(spy.activeId.value).toBe('s1')
    expect(spy.activeIndex.value).toBe(1)
    await box.scroll(1250)
    expect(spy.activeId.value).toBe('s2')
  })

  it('watches a line at the offset', async () => {
    makeBox([0, 600], 2000)
    spyOn({ targets: ['s0', 's1'], offset: 64 })
    await nextTick()
    const io = [...observers][0]!
    expect(io.options?.rootMargin).toBe('-64px 0px -334px 0px')
  })

  it('counts a section as reached when it passes the offset line', async () => {
    const box = makeBox([0, 600, 1200], 2000)
    const sections = () => box.sections
    const spy = spyOn({ targets: sections, offset: 100 })
    await nextTick()
    await box.scroll(480)
    expect(spy.activeId.value).toBe('s0')
    await box.scroll(510)
    expect(spy.activeId.value).toBe('s1')
  })

  it('makes the short last section active at the bottom of the scroll', async () => {
    // The last section starts at 1700 of a 2000px page in a 400px box: its top never reaches the line (max scroll 1600)
    const box = makeBox([0, 800, 1700], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    await box.scroll(1500)
    expect(spy.activeId.value).toBe('s1')
    // Reaching the bottom crosses nothing: the scroll listener catches it
    box.root.dispatchEvent(new Event('scroll'))
    await box.scroll(1600)
    expect(spy.activeId.value).toBe('s2')
    await box.scroll(1400)
    expect(spy.activeId.value).toBe('s1')
  })

  it('works on scroll events alone where there is no IntersectionObserver', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    const box = makeBox([0, 600, 1200], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    box.root.scrollTop = 700
    box.root.dispatchEvent(new Event('scroll'))
    await frame()
    expect(spy.activeId.value).toBe('s1')
  })

  it('keeps the picked section active during scrollTo, without flickering through the ones passed', async () => {
    const box = makeBox([0, 600, 1200, 1500], 2400)
    const spy = spyOn({ targets: 'section', offset: 20 })
    await nextTick()
    const seen: (string | null)[] = []
    spy.scrollTo('s3')
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 1480, behavior: 'smooth' })
    expect(spy.activeId.value).toBe('s3')
    for (const y of [300, 700, 1100, 1300, 1480]) {
      await box.scroll(y)
      seen.push(spy.activeId.value)
    }
    expect(seen.every((id) => id === 's3')).toBe(true)
    box.root.dispatchEvent(new Event('scrollend'))
    // Released, but held until the scroll moves again
    fireIO()
    await frame()
    expect(spy.activeId.value).toBe('s3')
    await box.scroll(650)
    expect(spy.activeId.value).toBe('s1')
  })

  it('holds a short section picked near the bottom, which the bottom rule would otherwise replace', async () => {
    const box = makeBox([0, 1500, 1700], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    spy.scrollTo('s1')
    await box.scroll(1600)
    box.root.dispatchEvent(new Event('scrollend'))
    await frame()
    expect(spy.activeId.value).toBe('s1')
  })

  it('lets the user take over a scrollTo with the wheel', async () => {
    const box = makeBox([0, 600, 1200], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    spy.scrollTo('s2')
    await box.scroll(300)
    expect(spy.activeId.value).toBe('s2')
    box.root.dispatchEvent(new Event('wheel'))
    await box.scroll(650)
    expect(spy.activeId.value).toBe('s1')
  })

  it('scrolls instantly under reduced motion', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const box = makeBox([0, 600], 2000)
    const spy = spyOn({ targets: 'section' })
    await nextTick()
    spy.scrollTo(1)
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: 'auto' })
  })

  it('updates the hash: replace while scrolling, push for scrollTo with push', async () => {
    const box = makeBox([0, 600, 1200], 2000)
    const replace = vi.spyOn(history, 'replaceState')
    const push = vi.spyOn(history, 'pushState')
    const spy = spyOn({ targets: 'section', hash: 'push' })
    await nextTick()
    await box.scroll(650)
    expect(location.hash).toBe('#s1')
    expect(replace).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    spy.scrollTo('s2')
    expect(push).toHaveBeenCalledTimes(1)
    expect(location.hash).toBe('#s2')
  })

  it('leaves the hash alone by default', async () => {
    const box = makeBox([0, 600], 2000)
    spyOn({ targets: 'section' })
    await nextTick()
    await box.scroll(650)
    expect(location.hash).toBe('')
  })

  it('scrolls to the section named by the hash on start', async () => {
    history.replaceState(null, '', '/#s2')
    const box = makeBox([0, 600, 1200], 2000)
    const spy = spyOn({ targets: 'section', hash: 'replace' })
    await nextTick()
    expect(box.scrollTo).toHaveBeenCalledWith({ top: 1200, behavior: 'auto' })
    expect(spy.activeId.value).toBe('s2')
    expect(location.hash).toBe('#s2')
  })
})

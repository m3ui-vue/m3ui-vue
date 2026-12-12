import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MChatThread from '../components/MChatThread.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('MChatThread', () => {
  function setup() {
    let observerCb: ResizeObserverCallback | null = null
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: ResizeObserverCallback) { observerCb = cb }
      observe() {}
      disconnect() {}
    })
    const w = mount(MChatThread, { slots: { default: '<p>msg</p>' }, attachTo: document.body })
    const el = w.find('.m3-chat-thread__scroll').element as HTMLElement
    let height = 1000
    Object.defineProperty(el, 'scrollHeight', { get: () => height, configurable: true })
    Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
    return { w, el, grow: (h: number) => { height = h; observerCb!([], {} as ResizeObserver) } }
  }

  it('follows new content at the bottom and stops when the user scrolls up', async () => {
    const { w, el, grow } = setup()
    await flushPromises()
    el.scrollTop = 600
    await w.find('.m3-chat-thread__scroll').trigger('scroll')
    grow(1200)
    expect(el.scrollTop).toBe(1200)

    el.scrollTop = 200
    await w.find('.m3-chat-thread__scroll').trigger('scroll')
    expect(w.emitted('update:atBottom')!.at(-1)).toEqual([false])
    grow(1500)
    expect(el.scrollTop).toBe(200)
    vi.unstubAllGlobals()
  })

  it('shows the jump FAB while scrolled up, and jumping follows again', async () => {
    const { w, el } = setup()
    await flushPromises()
    el.scrollTop = 0
    await w.find('.m3-chat-thread__scroll').trigger('scroll')
    const fab = w.findComponent({ name: 'MFab' })
    expect(fab.props('visible')).toBe(true)
    ;(w.vm as unknown as { scrollToBottom: () => void }).scrollToBottom()
    await nextTick()
    expect(el.scrollTop).toBe(1000)
    expect(w.findComponent({ name: 'MFab' }).props('visible')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('marks the log busy while a reply streams', () => {
    const w = mount(MChatThread, { props: { busy: true } })
    expect(w.find('[role="log"]').attributes('aria-busy')).toBe('true')
  })
})

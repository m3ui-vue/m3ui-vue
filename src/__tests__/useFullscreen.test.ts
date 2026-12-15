import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useFullscreen } from '../composables/useFullscreen'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { ref, nextTick } from 'vue'

let fsEl: Element | null = null
Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsEl })
afterEach(() => { fsEl = null })

function host() {
  let api!: ReturnType<typeof useFullscreen>
  const w = mount(defineComponent({ setup() { api = useFullscreen(); return () => h('div') } }))
  return { w, api: () => api }
}

describe('useFullscreen', () => {
  it("asks for the whole page's fullscreen with the navigation UI hidden, and follows the user leaving it", async () => {
    const request = vi.fn(async function (this: Element) { fsEl = this; document.dispatchEvent(new Event('fullscreenchange')) })
    const exit = vi.fn(async () => { fsEl = null; document.dispatchEvent(new Event('fullscreenchange')) })
    document.documentElement.requestFullscreen = request as never
    document.exitFullscreen = exit as never
    const { w, api } = host()
    expect(api().supported).toBe(true)
    await api().toggle()
    expect(request).toHaveBeenCalledWith({ navigationUI: 'hide' })
    expect(request.mock.contexts[0]).toBe(document.documentElement)
    expect(api().isFullscreen.value).toBe(true)
    // The user presses Esc: the browser leaves fullscreen
    fsEl = null
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(api().isFullscreen.value).toBe(false)
    await api().enter()
    await api().exit()
    expect(exit).toHaveBeenCalled()
    w.unmount()
  })

  it('without the API (iPhone) it still flips the state, and Escape turns it off', async () => {
    const real = document.documentElement.requestFullscreen
    ;(document.documentElement as any).requestFullscreen = undefined
    const { w, api } = host()
    expect(api().supported).toBe(false)
    await api().enter()
    expect(api().isFullscreen.value).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(api().isFullscreen.value).toBe(false)
    document.documentElement.requestFullscreen = real
    w.unmount()
  })

  it('isFullscreen is writable: v-model on it asks the browser, not only the ref', async () => {
    const request = vi.fn(async function (this: Element) { fsEl = this; document.dispatchEvent(new Event('fullscreenchange')) })
    document.documentElement.requestFullscreen = request as never
    document.exitFullscreen = vi.fn(async () => { fsEl = null; document.dispatchEvent(new Event('fullscreenchange')) }) as never
    const { w, api } = host()
    api().isFullscreen.value = true
    await Promise.resolve()
    expect(request).toHaveBeenCalledTimes(1)
    api().isFullscreen.value = false
    await Promise.resolve()
    expect(document.exitFullscreen).toHaveBeenCalled()
    w.unmount()
  })

  it('refused by the browser, Escape still leaves; an Escape that closes a dialog first does not', async () => {
    document.documentElement.requestFullscreen = vi.fn(async () => { throw new Error('denied') }) as never
    const dialogOpen = ref(false)
    let api!: ReturnType<typeof useFullscreen>
    const w = mount(defineComponent({ setup() {
      api = useFullscreen()
      useEscapeStack(dialogOpen, () => { dialogOpen.value = false })
      return () => h('div')
    } }), { attachTo: document.body })
    await api.enter()
    expect(api.isFullscreen.value).toBe(true)
    dialogOpen.value = true
    await nextTick()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(dialogOpen.value).toBe(false)
    expect(api.isFullscreen.value).toBe(true)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(api.isFullscreen.value).toBe(false)
    w.unmount()
  })
})

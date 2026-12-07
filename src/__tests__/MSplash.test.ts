import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSplash from '../components/MSplash.vue'

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const splash = () => document.body.querySelector<HTMLElement>('.m3-splash')
const finish = () => splash()?.getAnimations().forEach((a) => a.finish())

describe('MSplash', () => {
  it('covers the app with the logo, title and the consumer attrs, and says when it is painted', async () => {
    w = mount(MSplash, { props: { modelValue: true, logo: '/icon.svg', title: 'Chime' }, attrs: { class: 'bg-primary', 'data-x': '1' }, attachTo: document.body })
    expect(splash()).not.toBeNull()
    expect(splash()!.querySelector('img')!.getAttribute('src')).toBe('/icon.svg')
    expect(splash()!.getAttribute('aria-label')).toBe('Chime')
    expect(splash()!.className).toContain('bg-primary')
    expect(splash()!.dataset.x).toBe('1')
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r))))
    expect(w.emitted('shown')).toHaveLength(1)
  })

  it('shows the loading indicator only after loadingDelay', async () => {
    vi.useFakeTimers()
    w = mount(MSplash, { props: { modelValue: true, icon: 'bolt' }, attachTo: document.body })
    expect(splash()!.querySelector('[role=status][aria-label=Loading]')).toBeNull()
    vi.advanceTimersByTime(800)
    await nextTick()
    expect(splash()!.querySelector('[role=status][aria-label=Loading]')).not.toBeNull()
  })

  it('leaves after minDuration, playing its exit, then says it is gone', async () => {
    vi.useFakeTimers()
    w = mount(MSplash, { props: { modelValue: true, icon: 'bolt', minDuration: 1000 }, attachTo: document.body, global: { stubs: { transition: false } } })
    vi.advanceTimersByTime(300)
    await w.setProps({ modelValue: false })
    vi.advanceTimersByTime(600)
    await nextTick()
    // Still within minDuration
    expect(splash()).not.toBeNull()
    vi.advanceTimersByTime(200)
    await nextTick()
    finish()
    await nextTick()
    expect(splash()).toBeNull()
    expect(w.emitted('hidden')).toHaveLength(1)
  })

  it('marks <html data-m3-splash> while on screen, until its exit ends (and on unmount)', async () => {
    const html = document.documentElement
    w = mount(MSplash, { props: { modelValue: true, icon: 'bolt' }, attachTo: document.body, global: { stubs: { transition: false } } })
    expect(html.hasAttribute('data-m3-splash')).toBe(true)
    await w.setProps({ modelValue: false })
    await new Promise((r) => setTimeout(r))
    await nextTick()
    // Fading out: still covering the app
    expect(html.hasAttribute('data-m3-splash')).toBe(true)
    finish()
    await nextTick()
    expect(html.hasAttribute('data-m3-splash')).toBe(false)
    await w.setProps({ modelValue: true })
    expect(html.hasAttribute('data-m3-splash')).toBe(true)
    w.unmount()
    w = undefined
    expect(html.hasAttribute('data-m3-splash')).toBe(false)
  })
})

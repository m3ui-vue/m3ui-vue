import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { __resetReducedMotion, useReducedMotion } from '../composables/useReducedMotion'
import { shouldReduceMotion } from '../composables/motion'
import { createM3UI } from '../plugin'

const attr = () => document.documentElement.dataset.m3Motion

afterEach(() => {
  __resetReducedMotion()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('useReducedMotion', () => {
  it('switches at runtime, stores the choice and is what shouldReduceMotion reads', () => {
    const { mode, reduced } = useReducedMotion()
    expect(mode.value).toBe('system')
    expect(shouldReduceMotion()).toBe(false)
    mode.value = 'always'
    expect(attr()).toBe('reduce')
    expect(reduced.value).toBe(true)
    expect(shouldReduceMotion()).toBe(true)
    expect(localStorage.getItem('m3-motion')).toBe('always')
    mode.value = 'system'
    expect(attr()).toBeUndefined()
    expect(reduced.value).toBe(false)
  })

  it('reduced follows the device setting in system mode', async () => {
    let listener: ((e: { matches: boolean }) => void) | undefined
    const mq = { matches: true, addEventListener: (_: string, l: typeof listener) => { listener = l } }
    vi.stubGlobal('matchMedia', () => mq)
    vi.resetModules()
    const fresh = await import('../composables/useReducedMotion')
    const { reduced } = fresh.useReducedMotion()
    expect(reduced.value).toBe(true)
    listener!({ matches: false })
    await nextTick()
    expect(reduced.value).toBe(false)
    fresh.__resetReducedMotion()
  })

  it('createM3UI({ reducedMotion }) is the default; the user\'s stored choice wins over it', () => {
    createApp({ render: () => null }).use(createM3UI({ reducedMotion: 'always' }))
    expect(attr()).toBe('reduce')
    expect(useReducedMotion().mode.value).toBe('always')

    __resetReducedMotion()
    localStorage.setItem('m3-motion', 'system')
    createApp({ render: () => null }).use(createM3UI({ reducedMotion: 'always' }))
    expect(attr()).toBeUndefined()
    expect(useReducedMotion().mode.value).toBe('system')
  })
})

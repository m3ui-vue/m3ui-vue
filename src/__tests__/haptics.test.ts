import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { haptic, setHapticHandler } from '../composables/haptics'
import MPosKeypad from '../components/MPosKeypad.vue'

afterEach(() => {
  setHapticHandler(null)
  vi.restoreAllMocks()
})

describe('haptics', () => {
  it('vibrates with the pulse each type used before by default', () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    haptic('longPress')
    haptic('keyboardTap')
    haptic('reject')
    expect(vibrate.mock.calls).toEqual([[10], [8], [30]])
  })

  it('goes through a handler set for the whole app, and back to vibrate with null', () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    const handler = vi.fn()
    setHapticHandler(handler)
    haptic('reject')
    expect(handler).toHaveBeenCalledWith('reject')
    expect(vibrate).not.toHaveBeenCalled()
    setHapticHandler(null)
    haptic('reject')
    expect(vibrate).toHaveBeenCalledWith(30)
  })

  it('never throws out of a failing handler', () => {
    setHapticHandler(() => { throw new Error('no plugin') })
    expect(() => haptic('confirm')).not.toThrow()
  })

  it('components ask for it by type: MPosKeypad taps a key', async () => {
    const handler = vi.fn()
    setHapticHandler(handler)
    const wrapper = mount(MPosKeypad, { props: { modelValue: '', haptics: true } })
    await wrapper.findAll('button').find((b) => b.text() === '7')!.trigger('click')
    expect(handler).toHaveBeenCalledWith('keyboardTap')
    wrapper.unmount()
  })
})

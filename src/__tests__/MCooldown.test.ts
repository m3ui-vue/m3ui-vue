import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MCooldown from '../components/MCooldown.vue'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('MCooldown', () => {
  it('triggers, cools down with aria-disabled, then comes back ready', async () => {
    const w = mount(MCooldown, { props: { label: 'Fireball', icon: 'local_fire_department', duration: 3000 } })
    const btn = w.get('button')
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    expect(btn.attributes('aria-label')).toContain('Fireball')
    await btn.trigger('click')
    expect(w.emitted('trigger')).toEqual([[0]])
    expect(w.emitted('update:charges')).toEqual([[0]])
    expect(w.emitted('update:cooling')).toEqual([[true]])
    await nextTick()
    expect(btn.attributes('aria-disabled')).toBe('true')
    // Still focusable, unlike a disabled button
    expect(btn.attributes('disabled')).toBeUndefined()
    // A press while cooling does nothing
    await btn.trigger('click')
    expect(w.emitted('trigger')).toHaveLength(1)

    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(w.emitted('ready')).toEqual([[1]])
    expect(w.emitted('update:cooling')!.at(-1)).toEqual([false])
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    expect(w.text()).toContain('Fireball ready')
  })

  it('shows the seconds left, counting down', async () => {
    const w = mount(MCooldown, { props: { label: 'Dash', duration: 5000 } })
    await w.get('button').trigger('click')
    await nextTick()
    expect(w.get('[data-cooldown-time]').text()).toBe('5')
    vi.advanceTimersByTime(1200)
    await nextTick()
    expect(w.get('[data-cooldown-time]').text()).toBe('4')
    vi.advanceTimersByTime(3400)
    await nextTick()
    expect(w.get('[data-cooldown-time]').text()).toBe('0.4')
    expect(w.get('button').attributes('aria-label')).toContain('1 second left')
  })

  it('recharges several charges one at a time', async () => {
    const w = mount(MCooldown, { props: { label: 'Blink', duration: 1000, maxCharges: 3 } })
    const btn = w.get('button')
    expect(w.get('[data-cooldown-charges]').text()).toBe('3')
    await btn.trigger('click')
    await btn.trigger('click')
    expect(w.emitted('trigger')).toEqual([[2], [1]])
    await nextTick()
    // Still usable with one charge left
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    expect(btn.attributes('aria-label')).toContain('1 of 3 charges')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(w.get('[data-cooldown-charges]').text()).toBe('2')
    expect(w.emitted('update:cooling')).toEqual([[true]])
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(w.get('[data-cooldown-charges]').text()).toBe('3')
    expect(w.emitted('ready')).toEqual([[2], [3]])
    expect(w.emitted('update:cooling')).toEqual([[true], [false]])
  })

  it('start(), reset() and v-model:cooling drive it from outside', async () => {
    const w = mount(MCooldown, { props: { label: 'Heal', duration: 10000 } })
    const vm = w.vm as unknown as { start: (ms?: number) => void; reset: () => void }
    vm.start(2000)
    await nextTick()
    expect(w.emitted('trigger')).toBeUndefined()
    expect(w.get('[data-cooldown-time]').text()).toBe('2')
    vm.reset()
    await nextTick()
    expect(w.find('[data-cooldown-time]').exists()).toBe(false)
    expect(w.emitted('update:charges')!.at(-1)).toEqual([1])
    await w.setProps({ cooling: true })
    expect(w.emitted('update:cooling')!.at(-1)).toEqual([true])
    await w.setProps({ cooling: false })
    expect(w.emitted('update:cooling')!.at(-1)).toEqual([false])
  })

  it('plays the sweep as Web Animations of transforms', async () => {
    const w = mount(MCooldown, { props: { label: 'Nova', duration: 4000 }, attachTo: document.body })
    await w.get('button').trigger('click')
    const rotors = w.findAll('.m3-cooldown-rotor')
    expect(rotors).toHaveLength(2)
    for (const r of rotors) {
      const anims = (r.element as HTMLElement).getAnimations?.() ?? []
      expect(anims.length).toBe(1)
    }
    w.unmount()
  })

  it('shows the hotkey and exposes it to assistive tech', () => {
    const w = mount(MCooldown, { props: { label: 'Shield', hotkey: 'Q' } })
    expect(w.get('[data-cooldown-hotkey]').text()).toBe('Q')
    expect(w.get('button').attributes('aria-keyshortcuts')).toBe('Q')
  })

  it('a charges v-model below the max starts recharging', async () => {
    const w = mount(MCooldown, { props: { label: 'Arrow', duration: 500, maxCharges: 2, charges: 0 } })
    await nextTick()
    expect(w.get('button').attributes('aria-disabled')).toBe('true')
    vi.advanceTimersByTime(500)
    await nextTick()
    expect(w.emitted('ready')).toEqual([[1]])
  })

  it('disabled is a real disabled button', async () => {
    const w = mount(MCooldown, { props: { label: 'Rage', disabled: true } })
    expect(w.get('button').attributes('disabled')).toBeDefined()
    await w.get('button').trigger('click')
    expect(w.emitted('trigger')).toBeUndefined()
  })

  it('listenHotkey presses it from the window, with modifiers, but not while typing', async () => {
    const w = mount(MCooldown, { props: { label: 'Dash', hotkey: 'Shift+Q', listenHotkey: true, maxCharges: 3 }, attachTo: document.body })
    const press = (init: KeyboardEventInit, target: EventTarget = window) => {
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
      target.dispatchEvent(e)
      return e
    }
    press({ key: 'q' })
    expect(w.emitted('trigger')).toBeUndefined()
    const e = press({ key: 'Q', shiftKey: true })
    expect(e.defaultPrevented).toBe(true)
    expect(w.emitted('trigger')).toEqual([[2]])
    press({ key: 'Q', shiftKey: true, repeat: true })
    expect(w.emitted('trigger')).toHaveLength(1)
    // A field keeps a key with only Shift as text
    const input = document.createElement('input')
    document.body.appendChild(input)
    press({ key: 'Q', shiftKey: true }, input)
    expect(w.emitted('trigger')).toHaveLength(1)
    input.remove()
    // Off: the window doesn't press it
    await w.setProps({ listenHotkey: false })
    press({ key: 'Q', shiftKey: true })
    expect(w.emitted('trigger')).toHaveLength(1)
    await w.setProps({ listenHotkey: true })
    press({ key: 'Q', shiftKey: true })
    const triggers = w.emitted('trigger')!
    expect(triggers).toHaveLength(2)
    w.unmount()
    press({ key: 'Q', shiftKey: true })
    expect(triggers).toHaveLength(2)
  })

  it('a hotkey without listenHotkey is only a hint', () => {
    const w = mount(MCooldown, { props: { label: 'Dash', hotkey: 'Q' }, attachTo: document.body })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }))
    expect(w.emitted('trigger')).toBeUndefined()
    w.unmount()
  })

  it('beforeTrigger refuses a press: no charge spent, a shake, an announcement, still focusable', async () => {
    let mana = 0
    const w = mount(MCooldown, { props: { label: 'Fireball', beforeTrigger: () => mana >= 10 }, attachTo: document.body })
    const btn = w.get('button')
    const shake = vi.fn(() => ({ finished: Promise.resolve(), cancel() {} }))
    ;(btn.element as HTMLElement).animate = shake as unknown as HTMLElement['animate']
    await btn.trigger('click')
    expect(w.emitted('trigger')).toBeUndefined()
    expect(w.emitted('update:charges')).toBeUndefined()
    expect(w.emitted('refuse')).toEqual([[1]])
    expect(shake).toHaveBeenCalledTimes(1)
    expect(w.text()).toContain("Fireball can't be used right now")
    expect(btn.attributes('aria-disabled')).toBeUndefined()
    expect(btn.attributes('disabled')).toBeUndefined()
    expect((w.vm as unknown as { trigger: () => boolean }).trigger()).toBe(false)
    mana = 20
    await btn.trigger('click')
    expect(w.emitted('trigger')).toEqual([[0]])
    w.unmount()
  })
})

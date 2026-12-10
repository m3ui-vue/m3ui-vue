import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSelect from '../components/MSelect.vue'

// MSelect's keyboard: a select-only combobox (WAI-ARIA APG), as Compose's ExposedDropdownMenu with a read-only
// anchor. The arrows move an active option (aria-activedescendant) without changing the value; Enter/Space pick it
afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

const options = [
  { label: 'Argentina', value: 'ar' },
  { label: 'Brazil', value: 'br' },
  { label: 'Bolivia', value: 'bo', disabled: true },
  { label: 'Belgium', value: 'be' },
  { label: 'Canada', value: 'ca' },
  { label: 'Chile', value: 'cl' },
]

async function setup(modelValue: string | null = null) {
  const w = mount(MSelect, { props: { label: 'Country', options, modelValue }, attachTo: document.body })
  const field = w.find('[role="combobox"]')
  const key = async (k: string, init: KeyboardEventInit = {}) => {
    await field.trigger('keydown', { key: k, ...init })
    await nextTick(); await nextTick()
  }
  const activeLabel = () => {
    const id = field.attributes('aria-activedescendant')
    return id ? document.getElementById(id)?.textContent?.replace('check', '').trim() : undefined
  }
  const isOpen = () => field.attributes('aria-expanded') === 'true'
  return { w, key, activeLabel, isOpen }
}

describe('MSelect keyboard', () => {
  it('ArrowDown opens on the selected option, or the first one', async () => {
    let s = await setup('be')
    await s.key('ArrowDown')
    expect(s.isOpen()).toBe(true)
    expect(s.activeLabel()).toBe('Belgium')
    s.w.unmount()
    s = await setup()
    await s.key('ArrowDown')
    expect(s.activeLabel()).toBe('Argentina')
  })

  it('arrows move the active option, skip disabled ones, and don\'t change the value', async () => {
    const s = await setup('ar')
    await s.key('ArrowDown')
    await s.key('ArrowDown')
    expect(s.activeLabel()).toBe('Brazil')
    await s.key('ArrowDown')
    expect(s.activeLabel()).toBe('Belgium') // Bolivia is disabled
    await s.key('ArrowUp')
    expect(s.activeLabel()).toBe('Brazil')
    expect(s.w.emitted('update:modelValue')).toBeUndefined()
  })

  it('doesn\'t wrap; Home and End go to the ends', async () => {
    const s = await setup()
    await s.key('ArrowDown')
    await s.key('ArrowUp')
    expect(s.activeLabel()).toBe('Argentina')
    await s.key('End')
    expect(s.activeLabel()).toBe('Chile')
    await s.key('ArrowDown')
    expect(s.activeLabel()).toBe('Chile')
    await s.key('Home')
    expect(s.activeLabel()).toBe('Argentina')
  })

  it('Enter picks the active option and closes', async () => {
    const s = await setup()
    await s.key('Enter')
    expect(s.isOpen()).toBe(true)
    await s.key('ArrowDown')
    await s.key('Enter')
    expect(s.w.emitted('update:modelValue')?.[0]?.[0]).toBe('br')
    expect(s.isOpen()).toBe(false)
  })

  it('Space picks too; Escape and Tab close without a change', async () => {
    let s = await setup()
    await s.key(' ')
    await s.key('ArrowDown')
    await s.key(' ')
    expect(s.w.emitted('update:modelValue')?.[0]?.[0]).toBe('br')
    s.w.unmount()
    for (const k of ['Escape', 'Tab']) {
      s = await setup('ar')
      await s.key('ArrowDown')
      await s.key('ArrowDown')
      await s.key(k)
      expect(s.isOpen()).toBe(false)
      expect(s.w.emitted('update:modelValue')).toBeUndefined()
      s.w.unmount()
    }
  })

  it('typing jumps to an option: a letter repeated cycles, a word narrows', async () => {
    const s = await setup()
    await s.key('b') // closed: opens on the first "b"
    expect(s.isOpen()).toBe(true)
    expect(s.activeLabel()).toBe('Brazil')
    await s.key('b')
    expect(s.activeLabel()).toBe('Belgium') // "bb" cycles, past the disabled Bolivia
    await new Promise((r) => setTimeout(r, 550)) // the typed text resets after a pause
    await s.key('c')
    await s.key('h')
    expect(s.activeLabel()).toBe('Chile')
  })

  it('a pointer-opened list draws no focus ring; the keyboard does', async () => {
    const s = await setup('br')
    await s.w.find('[role="combobox"]').trigger('click')
    await nextTick()
    const ring = () => document.body.querySelectorAll('[role="option"].outline-3').length
    expect(ring()).toBe(0)
    await s.key('ArrowDown')
    expect(ring()).toBe(1)
  })
})

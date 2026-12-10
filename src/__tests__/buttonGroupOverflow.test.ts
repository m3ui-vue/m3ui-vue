import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MButtonGroup from '../components/MButtonGroup.vue'

// overflow: options that don't fit beside the ⋮ button (Compose's ButtonGroup overflowIndicator) go into its menu,
// where choosing one selects it
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })
const tick = async () => { for (let i = 0; i < 4; i++) await nextTick() }

describe('MButtonGroup overflow', () => {
  it('keeps what fits, the rest in a menu that selects', async () => {
    // Buttons 100px, the ⋮ box 40px, 330px of room: two buttons + ⋮
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'BUTTON' && this.classList.contains('btn-group-item') ? 100 : 40
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'radiogroup' ? 330 : 0
    })
    const options = ['a', 'b', 'c', 'd', 'e'].map((v) => ({ value: v, label: v.toUpperCase(), icon: 'star' }))
    const w = mount(MButtonGroup, {
      props: { modelValue: 'a', options, overflow: true, 'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as string }) },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    await tick()
    const hidden = w.findAll('button.btn-group-item').map((b) => b.attributes('aria-hidden') === 'true')
    expect(hidden).toEqual([false, false, true, true, true])
    const more = document.querySelector<HTMLElement>('button[aria-label="More options"]')!
    expect(more).not.toBeNull()
    more.click()
    await tick()
    const rows = [...document.querySelectorAll('[role=menu] [data-m3-menu-label]')].map((r) => r.textContent!.trim())
    expect(rows).toEqual(['C', 'D', 'E'])
    ;(document.querySelectorAll('[role=menu] [data-m3-menu-label]')[1]!.closest('button') as HTMLElement).click()
    await tick()
    expect(w.props('modelValue')).toBe('d')
    w.unmount()
  })

  it('everything fits: no ⋮', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'BUTTON' ? 100 : 40
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
    const w = mount(MButtonGroup, { props: { modelValue: null, options: [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }], overflow: true }, attachTo: document.body })
    await tick()
    expect(w.find('button[aria-label="More options"]').element.closest('.m3-btn-group-hidden')).not.toBeNull()
    expect(w.findAll('button.btn-group-item').every((b) => b.attributes('aria-hidden') === undefined)).toBe(true)
    w.unmount()
  })
})

import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MButtonGroup from '../components/MButtonGroup.vue'

// ButtonGroup.kt, matched to Compose's code: EnlargeOnPressNode's release wait, clickable's key presses,
// ButtonGroupMeasurePolicy's overflow with weights, the items' MenuContent and clickableItem's Button colors
let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const tick = async () => { for (let i = 0; i < 4; i++) await nextTick() }
const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]
function mountRow() {
  w = mount(MButtonGroup, { props: { modelValue: null, options }, attachTo: document.body })
  const els = w.findAll('button').map((x) => x.element as HTMLElement)
  els.forEach((el) => Object.defineProperty(el, 'offsetWidth', { value: 100, configurable: true }))
  return els
}

describe('MButtonGroup press (EnlargeOnPressNode)', () => {
  it('a quick tap still grows past 0.75 before shrinking back', async () => {
    const els = mountRow()
    els[2]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    els[2]!.dispatchEvent(new PointerEvent('pointerup'))
    let max = 0
    for (let t = 0; t < 30; t++) {
      await wait(10)
      max = Math.max(max, parseFloat(els[2]!.style.width) || 0)
    }
    // Last item: grows by min(15% of 100, 16) = 15 at full press; past 0.75 = 11.25 or more, rounded
    expect(max).toBeGreaterThanOrEqual(111)
    await wait(600)
    expect(els.map((el) => el.style.width)).toEqual(['', '', ''])
  })

  it('Enter / Space press the button as a pointer does (key down → Press, key up → Release)', async () => {
    const els = mountRow()
    els[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    await wait(600)
    expect(els.map((el) => el.style.width)).toEqual(['92px', '116px', '92px'])
    expect(els[1]!.style.borderRadius).toBe('8px')
    els[1]!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }))
    await wait(600)
    expect(els.map((el) => el.style.width)).toEqual(['', '', ''])
    els[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await wait(600)
    expect(els[0]!.style.width).toBe('115px')
  })
})

describe('MButtonGroup overflow with weights (ButtonGroupMeasurePolicy)', () => {
  it('a weighted item counts at its share of the room, not its laid-out width', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('btn-group-item') ? 100 : 40
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'radiogroup' ? 330 : 0
    })
    // Three 100px buttons leave 30px for the weighted one: everything fits, no ⋮
    const opts = [...options, { value: 'd', label: 'D', weight: 1 }]
    w = mount(MButtonGroup, { props: { modelValue: null, options: opts, overflow: true }, attachTo: document.body })
    await tick()
    expect(w.findAll('button.btn-group-item').map((b) => b.attributes('aria-hidden') === 'true')).toEqual([false, false, false, false])
  })
})

describe('MButtonGroup overflow menu rows', () => {
  async function openMenu(props: Record<string, unknown>) {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('btn-group-item') ? 100 : 40
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'group' ? 150 : 0
    })
    const opts = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
      { value: 't', label: 'T', kind: 'toggleable' as const, checked: true },
    ]
    w = mount(MButtonGroup, {
      props: { modelValue: ['b'], multiSelect: true, options: opts, overflow: true, ...props },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    await tick()
    document.querySelector<HTMLElement>('button[aria-label="More options"]')!.click()
    await tick()
    return [...document.querySelectorAll('[role=menu] [data-m3-menu-label]')].map((r) => r.closest('[role^=menuitem]')!)
  }

  it("plain DropdownMenuItems by default, as toggleableItem's MenuContent (no state shown)", async () => {
    const rows = await openMenu({})
    expect(rows.map((r) => r.getAttribute('role'))).toEqual(['menuitem', 'menuitem'])
    expect(rows.every((r) => !r.hasAttribute('aria-checked'))).toBe(true)
    ;(rows[1] as HTMLElement).click()
    await tick()
    expect(w!.emitted('item-checked-change')?.[0]?.[1]).toBe(false)
  })

  it('overflowItemState brings the checked rows back', async () => {
    const rows = await openMenu({ overflowItemState: true })
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'true'])
  })
})

describe('MButtonGroup clickableItem colors', () => {
  it("always Compose's filled Button, whatever buttonVariant the toggles take", () => {
    w = mount(MButtonGroup, {
      props: { modelValue: null, buttonVariant: 'outlined', options: [{ value: 'a', label: 'A', kind: 'clickable' }, { value: 'b', label: 'B' }] },
    })
    const [a, b] = w.findAll('button')
    expect(a!.classes()).toEqual(expect.arrayContaining(['bg-primary', 'text-on-primary', 'disabled:bg-on-surface/10']))
    expect(a!.classes()).not.toContain('border')
    expect(b!.classes()).toContain('border-outline-variant')
  })
})

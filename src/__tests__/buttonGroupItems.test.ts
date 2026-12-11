import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MButtonGroup from '../components/MButtonGroup.vue'

// Compose's ButtonGroupScope builders (ButtonGroup.kt): clickableItem (a Button), toggleableItem (a ToggleButton
// with its own checked state), customItem (any content + its own overflow-menu content), weight, expandedRatio
let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})
const settle = () => new Promise((r) => setTimeout(r, 600))
const tick = async () => { for (let i = 0; i < 4; i++) await nextTick() }
const widths = (els: HTMLElement[]) => els.map((el) => el.style.width)
function fixWidths(els: HTMLElement[], px = 100) {
  els.forEach((el) => Object.defineProperty(el, 'offsetWidth', { value: px, configurable: true }))
}

describe('MButtonGroup item kinds', () => {
  it('clickableItem: an action Button, never selected, outside the v-model', async () => {
    const onClick = vi.fn()
    const options = [{ value: 'a', label: 'A' }, { value: 'go', label: 'Go', kind: 'clickable' as const, onClick }]
    w = mount(MButtonGroup, { props: { modelValue: 'a', options } })
    const go = w.findAll('button')[1]!
    // Button colors (FilledButtonTokens), not ToggleButton's unchecked SurfaceContainer
    expect(go.classes()).toEqual(expect.arrayContaining(['bg-primary', 'text-on-primary']))
    expect(go.attributes('aria-pressed')).toBeUndefined()
    expect(go.attributes('role')).toBeUndefined()
    // A radio group can only hold radios
    expect(w.attributes('role')).toBe('group')
    await go.trigger('click')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(w.emitted('item-click')?.[0]?.[0]).toMatchObject({ value: 'go' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('toggleableItem: its own checked state, mixed with a selection', async () => {
    const onCheckedChange = vi.fn()
    const options = [
      { value: 'a', label: 'A' },
      { value: 'bold', label: 'Bold', icon: 'format_bold', kind: 'toggleable' as const, checked: true, onCheckedChange },
      { value: 'it', label: 'Italic', kind: 'toggleable' as const, checked: false },
    ]
    w = mount(MButtonGroup, { props: { modelValue: null, options } })
    const [, bold, it] = w.findAll('button')
    expect(bold!.attributes('aria-pressed')).toBe('true')
    expect(bold!.classes()).toContain('bg-primary')
    expect(it!.attributes('aria-pressed')).toBe('false')
    expect(it!.classes()).toContain('bg-surface-container')
    await bold!.trigger('click')
    expect(onCheckedChange).toHaveBeenCalledWith(false)
    await it!.trigger('click')
    expect(w.emitted('item-checked-change')!.map((e) => [(e[0] as { value: string }).value, e[1]])).toEqual([['bold', false], ['it', true]])
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('weight: the group fills its container and weighted items share the room', () => {
    const options = [{ value: 'a', label: 'A', weight: 1 }, { value: 'b', label: 'B', weight: 2 }, { value: 'c', label: 'C' }]
    w = mount(MButtonGroup, { props: { modelValue: null, options } })
    expect(w.classes()).toEqual(expect.arrayContaining(['flex', 'w-full']))
    expect(w.classes()).not.toContain('inline-flex')
    const [a, b, c] = w.findAll('button').map((x) => x.element as HTMLElement)
    expect(a!.classList.contains('m3-btn-group-weighted')).toBe(true)
    expect(b!.style.getPropertyValue('--m3-btn-group-weight')).toBe('2')
    expect(c!.classList.contains('m3-btn-group-weighted')).toBe(false)
  })

  it('customItem: the slot draws the item', () => {
    const options = [{ value: 'a', label: 'A' }, { value: 'x', kind: 'custom' as const }]
    w = mount(MButtonGroup, {
      props: { modelValue: null, options },
      slots: { 'custom-item': ({ option }: { option: { value: string } }) => h('span', { class: 'mine' }, `custom ${option.value}`) },
    })
    expect(w.find('.m3-btn-group-custom .mine').text()).toBe('custom x')
    expect(w.findAll('button.btn-group-item')).toHaveLength(1)
  })
})

describe('MButtonGroup expandedRatio', () => {
  const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]
  it('0: the pressed button keeps its width', async () => {
    w = mount(MButtonGroup, { props: { modelValue: null, options, expandedRatio: 0 }, attachTo: document.body })
    const els = w.findAll('button').map((x) => x.element as HTMLElement)
    fixWidths(els)
    els[1]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    expect(widths(els)).toEqual(['100px', '100px', '100px'])
  })
  it('1 (ButtonGroupWithCustomItemSample): still capped by the neighbors\' 16px padding', async () => {
    w = mount(MButtonGroup, { props: { modelValue: null, options, expandedRatio: 1 }, attachTo: document.body })
    const els = w.findAll('button').map((x) => x.element as HTMLElement)
    fixWidths(els)
    els[2]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    expect(widths(els)).toEqual(['100px', '84px', '116px'])
  })
  it('a custom item without animateWidth neither grows nor gives way (compressionLimit 0)', async () => {
    const mixed = [{ value: 'x', kind: 'custom' as const }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]
    w = mount(MButtonGroup, {
      props: { modelValue: null, options: mixed },
      slots: { 'custom-item': () => h('span', 'x') },
      attachTo: document.body,
    })
    const els = [w.find('.m3-btn-group-custom').element as HTMLElement, ...w.findAll('button').map((x) => x.element as HTMLElement)]
    fixWidths(els)
    // Middle: min(15% / 2, 0, 16) = 0
    els[1]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    expect(widths(els)).toEqual(['100px', '100px', '100px'])
    els[1]!.dispatchEvent(new PointerEvent('pointerup'))
    await settle()
    els[0]!.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await settle()
    expect(widths(els)).toEqual(['', '', ''])
  })
})

describe('MButtonGroup item kinds in the overflow menu', () => {
  it("each item's MenuContent: an action runs, a custom item draws its own row", async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('btn-group-item') || this.classList.contains('m3-btn-group-custom') ? 100 : 40
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('role') === 'group' ? 230 : 0
    })
    const onClick = vi.fn()
    const options = [
      { value: 'a', label: 'A', kind: 'clickable' as const },
      { value: 'go', label: 'Go', icon: 'send', kind: 'clickable' as const, onClick },
      { value: 'x', kind: 'custom' as const },
    ]
    w = mount(MButtonGroup, {
      props: { modelValue: null, options, overflow: true },
      slots: {
        'custom-item': () => h('span', 'x'),
        'custom-menu-item': ({ close }: { close: () => void }) => h('button', { class: 'my-row', onClick: close }, 'Custom row'),
      },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    await tick()
    document.querySelector<HTMLElement>('button[aria-label="More options"]')!.click()
    await tick()
    const labels = [...document.querySelectorAll('[role=menu] [data-m3-menu-label]')].map((r) => r.textContent!.trim())
    expect(labels).toEqual(['Go'])
    expect(document.querySelector('[role=menu] .my-row')?.textContent).toBe('Custom row')
    ;(document.querySelector('[role=menu] [data-m3-menu-label]')!.closest('button') as HTMLElement).click()
    await tick()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(w.emitted('item-click')?.[0]?.[0]).toMatchObject({ value: 'go' })
  })
})

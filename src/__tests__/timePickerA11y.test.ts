import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTimePickerModal from '../components/MTimePickerModal.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MTimePickerInline from '../components/MTimePickerInline.vue'
import MTimeScroll from '../components/MTimeScroll.vue'
import MScrollField from '../components/MScrollField.vue'
import MPeriodToggle from '../components/_MPeriodToggle.vue'

// TimePicker.kt's semantics (selectors: RadioButton role in a selectableGroup; the clock face a selectableGroup of
// selected numbers with arrow-key focus and no auto-switch for keyboards), TimePickerDialog's displayMode /
// TimePickerDialogDefaults.Title, TimePickerLayoutType.Horizontal and the inline TimePicker / TimeInput / TimeScroll

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }

async function openModal(props: Record<string, unknown>) {
  wrapper = mount(MTimePickerModal, { props: { modelValue: '09:30', show: true, ...props }, attachTo: document.body })
  await tick()
  return document.body.querySelector<HTMLElement>('[role="dialog"]')!
}
const dial = (root: ParentNode) => root.querySelector<HTMLElement>('.rounded-full.bg-surface-container-highest, .rounded-full.bg-surface-container-lowest')!.parentElement!
const dialNumber = (root: ParentNode, text: string) =>
  [...dial(root).querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.trim() === text)!

describe('time picker semantics', () => {
  it('the hour and minute selectors are radios in one group, named with their value', async () => {
    const box = await openModal({})
    const radios = [...box.querySelectorAll<HTMLElement>('[role="radiogroup"]')][0]!.querySelectorAll('[role="radio"]')
    expect(radios).toHaveLength(2)
    expect(radios[0]!.getAttribute('aria-label')).toBe("Select hour, 9 o'clock")
    expect(radios[0]!.getAttribute('aria-checked')).toBe('true')
    expect(radios[1]!.getAttribute('aria-label')).toBe('Select minutes, 30 minutes')
    expect(radios[1]!.getAttribute('aria-checked')).toBe('false')
  })

  it('the clock face is a radio group: the selected number checked and the only one in the tab order', async () => {
    const box = await openModal({})
    const face = dial(box)
    expect(face.getAttribute('role')).toBe('radiogroup')
    expect(face.getAttribute('aria-label')).toBe('Select hour')
    const nine = dialNumber(box, '9')
    expect(nine.getAttribute('role')).toBe('radio')
    expect(nine.getAttribute('aria-checked')).toBe('true')
    expect(nine.getAttribute('aria-label')).toBe("9 o'clock")
    expect(nine.tabIndex).toBe(0)
    expect(dialNumber(box, '3').tabIndex).toBe(-1)
  })

  it('names 24-hour numbers in hours', async () => {
    const box = await openModal({ use24h: true, modelValue: '15:00' })
    expect(dialNumber(box, '15').getAttribute('aria-label')).toBe('15 hours')
  })

  it('arrow keys move the focus round the face, looping', async () => {
    const box = await openModal({})
    const nine = dialNumber(box, '9')
    nine.focus()
    nine.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(document.activeElement?.textContent?.trim()).toBe('10')
    const twelve = dialNumber(box, '12')
    twelve.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(document.activeElement?.textContent?.trim()).toBe('11')
  })

  it('in 24-hour mode the arrows cross from the outer ring to the inner one', async () => {
    const box = await openModal({ use24h: true })
    dialNumber(box, '11').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement?.textContent?.trim()).toBe('00')
  })

  it('a keyboard pick (click without a pointer) stays on the hours; a pointer click moves on', async () => {
    const box = await openModal({})
    dialNumber(box, '3').click()
    await tick()
    expect(dial(box).getAttribute('aria-label')).toBe('Select hour')
    expect(dialNumber(box, '3').getAttribute('aria-checked')).toBe('true')
    dialNumber(box, '4').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await tick()
    expect(dial(box).getAttribute('aria-label')).toBe('Select minutes')
  })

  it('labels the typed fields "Hour" and "Minute"', async () => {
    const box = await openModal({ displayMode: 'input' })
    const [h, m] = [...box.querySelectorAll<HTMLInputElement>('input')]
    expect(document.getElementById(h!.getAttribute('aria-labelledby')!)?.textContent).toBe('Hour')
    expect(document.getElementById(m!.getAttribute('aria-labelledby')!)?.textContent).toBe('Minute')
    expect(h!.getAttribute('inputmode')).toBe('numeric')
  })
})

describe('MTimePickerModal display mode and layout', () => {
  it('opens on the keyboard input with displayMode="input", headed "Enter time"', async () => {
    const box = await openModal({ displayMode: 'input' })
    expect(box.querySelectorAll('input')).toHaveLength(2)
    expect(box.textContent).toContain('Enter time')
    const toggle = box.querySelector<HTMLElement>('[aria-label="Switch to clock mode"]')!
    toggle.click()
    await tick()
    expect(wrapper!.emitted('update:displayMode')!.at(-1)).toEqual(['picker'])
    expect(box.querySelectorAll('input')).toHaveLength(0)
    expect(box.textContent).toContain('Select time')
  })

  it('the typed fields are TimeInput\'s 96 × 72 in display-medium', async () => {
    const box = await openModal({ displayMode: 'input' })
    const h = box.querySelector<HTMLInputElement>('input')!
    expect(h.style.height).toBe('72px')
    expect(h.classList).toContain('text-display-medium')
  })

  it('layout="horizontal" puts the dial beside the fields, AM/PM in a 216dp row, in a wider dialog', async () => {
    const box = await openModal({ layout: 'horizontal' })
    const toggle = box.querySelector<HTMLElement>('[aria-label="Select AM or PM"]')!
    expect(toggle.style.width).toBe('216px')
    expect(toggle.style.height).toBe('38px')
    expect(dial(box).style.marginInlineStart).toBe('36px')
    expect(box.style.maxWidth).toBe('556px')
  })

  it('layout="auto" follows the viewport: beside the fields when it is wider than tall, the dial shrinking with the height', async () => {
    const w0 = window.innerWidth
    const h0 = window.innerHeight
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 350, configurable: true })
    try {
      const box = await openModal({ layout: 'auto' })
      expect(box.querySelector<HTMLElement>('[aria-label="Select AM or PM"]')!.style.width).toBe('216px')
      // ClockFaceSizeModifier: 330 ≤ 350 < 384 → 238dp
      expect(dial(box).style.width).toBe('238px')
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: w0, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: h0, configurable: true })
    }
  })

  it('stays vertical by default', async () => {
    const box = await openModal({})
    expect(box.querySelector<HTMLElement>('[aria-label="Select AM or PM"]')!.style.width).toBe('52px')
    expect(box.style.maxWidth).toBe('328px')
  })
})

describe('the AM/PM labels auto-size', () => {
  it('shrink a label that overflows its item, 1px at a time', async () => {
    // A fake layout: the text is 6px wide per character at 16px, and the item leaves 40px for it
    const desc = Object.getOwnPropertyDescriptors(HTMLElement.prototype)
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        const size = parseFloat(this.style.fontSize) || 16
        return Math.round((this.textContent?.length ?? 0) * 6 * (size / 16))
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 40 })
    try {
      wrapper = mount(MPeriodToggle, { props: { pm: false, periods: ['AM', 'PM'] }, attachTo: document.body })
      await tick()
      const labels = () => [...document.body.querySelectorAll<HTMLElement>('[role="radio"] span')]
      // "AM" fits (12px): left at title-medium
      expect(labels()[0]!.style.fontSize).toBe('')
      // a long period: 10 characters = 60px at 16px; fits at 10px (37.5 ≤ 40)
      await wrapper.setProps({ periods: ['vorm. sehr', 'PM'] })
      await tick()
      expect(labels()[0]!.style.fontSize).toBe('10px')
      expect(labels()[1]!.style.fontSize).toBe('')
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', desc.scrollWidth ?? { configurable: true, get: () => 0 })
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc.clientWidth ?? { configurable: true, get: () => 0 })
    }
  })
})

describe('MTimePickerInline (inline)', () => {
  it('has no headline or actions and emits every change', async () => {
    wrapper = mount(MTimePickerInline, { props: { modelValue: '09:30' }, attachTo: document.body })
    await tick()
    expect(document.body.textContent).not.toContain('OK')
    expect(document.body.textContent).not.toContain('Select time')
    dialNumber(document.body, '4').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await tick()
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['04:30'])
    dialNumber(document.body, '45').click()
    await tick()
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['04:45'])
    document.body.querySelectorAll<HTMLElement>('[aria-label="Select AM or PM"] [role="radio"]')[1]!.click()
    await tick()
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['16:45'])
  })

  it('shows a new modelValue', async () => {
    wrapper = mount(MTimePickerInline, { props: { modelValue: '09:30', use24h: true }, attachTo: document.body })
    await wrapper.setProps({ modelValue: '18:05' })
    await tick()
    expect(document.body.querySelector('[role="radio"]')!.textContent?.trim()).toBe('18')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('in input mode, a valid typed hour takes effect as it is typed', async () => {
    wrapper = mount(MTimePickerInline, { props: { modelValue: '09:30', use24h: true, displayMode: 'input' }, attachTo: document.body })
    await tick()
    const h = document.body.querySelector<HTMLInputElement>('input')!
    h.value = '21'
    h.dispatchEvent(new Event('input'))
    await tick()
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['21:30'])
  })

  it('mode="scroll" with toggle is the uncontained TimeScroll: 136dp wheels, 60dp items, the toggle in a side column', async () => {
    wrapper = mount(MTimePickerInline, { props: { modelValue: '09:30', mode: 'scroll', toggle: true }, attachTo: document.body })
    await tick()
    const [hours] = wrapper.findAllComponents(MScrollField)
    expect(hours!.props('height')).toBe(136)
    expect(hours!.props('itemHeight')).toBe(60)
    const side = document.body.querySelector<HTMLElement>('.h-\\[140px\\]')!
    expect(side.querySelector('[aria-label="Select AM or PM"]')).toBeTruthy()
    const toggle = side.querySelector<HTMLElement>('[aria-label="Switch to text input mode"]')!
    toggle.click()
    await tick()
    expect(document.body.querySelectorAll('input')).toHaveLength(2)
    expect(wrapper.emitted('update:displayMode')!.at(-1)).toEqual(['input'])
    // the uncontained TimeInput keeps the side column, with the way back to the wheels
    expect(document.body.querySelector('.h-\\[140px\\] [aria-label="Switch to scroll mode"]')).toBeTruthy()
  })
})

describe('MTimeScroll', () => {
  it('without a toggle: 120dp wheels and the 52 × 72 AM/PM stack 4dp away (vibrant: 56 × 120, 8dp)', async () => {
    wrapper = mount(MTimeScroll, { props: { modelValue: '09:30' }, attachTo: document.body })
    expect(wrapper.findComponent(MScrollField).props('height')).toBe(120)
    let toggle = document.body.querySelector<HTMLElement>('[aria-label="Select AM or PM"]')!
    expect([toggle.style.width, toggle.style.height]).toEqual(['52px', '72px'])
    await wrapper.setProps({ vibrant: true })
    toggle = document.body.querySelector<HTMLElement>('[aria-label="Select AM or PM"]')!
    expect([toggle.style.width, toggle.style.height]).toEqual(['56px', '120px'])
  })
})

describe('MTimePicker parity', () => {
  it('picker="scroll" and displayMode reach the dropdown panel', async () => {
    wrapper = mount(MTimePicker, { props: { modelValue: '09:30', picker: 'scroll' }, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await tick()
    expect(wrapper.findComponent(MTimeScroll).exists()).toBe(true)
    wrapper.unmount()
    wrapper = mount(MTimePicker, { props: { modelValue: '09:30', displayMode: 'input' }, attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await tick()
    expect(document.body.querySelectorAll('.fixed.z-500 input')).toHaveLength(2)
  })
})

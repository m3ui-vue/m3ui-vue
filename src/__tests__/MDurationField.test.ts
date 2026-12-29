import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MDurationField from '../components/MDurationField.vue'
import MForm from '../components/MForm.vue'
import { createM3UI } from '../plugin'
import { esLocale } from '../locales'
import { __setAppLocale } from '../composables/useLocale'

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; __setAppLocale(null) })

function field(initial: number | string | null, props: Record<string, unknown> = {}, global = {}) {
  const value = ref(initial)
  const updates: unknown[] = []
  w = mount(defineComponent({
    setup: () => () => h(MDurationField, { label: 'Time', modelValue: value.value, 'onUpdate:modelValue': (v: number | string | null) => { updates.push(v); value.value = v }, ...props }),
  }), { attachTo: document.body, global })
  const input = w.find('input')
  const el = input.element as HTMLInputElement
  const leave = async () => { await input.trigger('blur'); await input.trigger('focusout'); await new Promise((r) => setTimeout(r, 5)); await nextTick() }
  const key = async (k: string, at?: number) => { if (at !== undefined) el.setSelectionRange(at, at); await input.trigger('keydown', { key: k }); await nextTick() }
  return { value, updates, input, el, leave, key }
}

describe('MDurationField', () => {
  it('shows the value in its format and reads what is typed', async () => {
    const f = field(90)
    expect(f.el.value).toBe('1h 30m')
    await f.input.setValue('2:15')
    expect(f.value.value).toBe(135)
    expect(f.el.value).toBe('2:15') // kept as typed until left
    await f.leave()
    expect(f.el.value).toBe('2h 15m')
  })

  it('normalizes on Enter and lets the form have it', async () => {
    const f = field(null)
    await f.input.setValue('90')
    await f.key('Enter')
    expect(f.el.value).toBe('1h 30m')
  })

  it('works in other units and as an ISO string', async () => {
    const s = field(90, { unit: 'seconds', colon: 'm:ss', format: 'digital' })
    expect(s.el.value).toBe('1:30')
    await s.input.setValue('2:05')
    expect(s.value.value).toBe(125)
    w!.unmount()
    const i = field('PT45M', { iso: true })
    expect(i.el.value).toBe('45m')
    await i.input.setValue('1h 30m')
    expect(i.value.value).toBe('PT1H30M')
    await i.input.setValue('')
    expect(i.value.value).toBeNull()
  })

  it('takes a bare number in bareUnit', async () => {
    const f = field(null, { unit: 'seconds', bareUnit: 'minutes' })
    await f.input.setValue('5')
    expect(f.value.value).toBe(300)
  })

  it('keeps the value within min and max, numbers or text, without fighting the typing', async () => {
    const f = field(null, { min: '15m', max: 120 })
    await f.input.setValue('9')
    expect(f.value.value).toBe(15)
    expect(f.el.value).toBe('9')
    await f.input.setValue('90')
    expect(f.value.value).toBe(90)
    await f.input.setValue('5h')
    await f.leave()
    expect(f.value.value).toBe(120)
    expect(f.el.value).toBe('2h')
  })

  it('refuses negatives by default', async () => {
    const f = field(null)
    await f.input.setValue('-1h')
    expect(f.value.value).toBe(0)
  })

  it('steps the unit under the caret and keeps it selected', async () => {
    const f = field(90)
    await f.key('ArrowUp', 0)
    expect(f.value.value).toBe(150)
    expect([f.el.selectionStart, f.el.selectionEnd]).toEqual([0, 1])
    await f.key('ArrowUp', 6)
    expect(f.value.value).toBe(151)
    expect(f.el.value.slice(f.el.selectionStart!, f.el.selectionEnd!)).toBe('31')
  })

  it('keeps the stepped unit on screen at 0, until left', async () => {
    const f = field(61)
    await f.key('ArrowDown', 5)
    expect(f.el.value).toBe('1h 0m')
    await f.key('ArrowDown')
    expect(f.value.value).toBe(59)
    await f.key('ArrowUp')
    await f.leave()
    expect(f.el.value).toBe('1h')
  })

  it('steps by `step`, and by whole larger units over it', async () => {
    const f = field(90, { step: 15 })
    await f.key('ArrowUp', 6)
    expect(f.value.value).toBe(105)
    await f.key('ArrowUp', 0)
    expect(f.value.value).toBe(165)
  })

  it('starts from zero when empty and stops at the limits', async () => {
    const f = field(null, { max: 2 })
    for (let i = 0; i < 4; i++) await f.key('ArrowUp')
    expect(f.value.value).toBe(2)
    for (let i = 0; i < 4; i++) await f.key('ArrowDown')
    expect(f.value.value).toBe(0)
  })

  it('says when the text is not a duration, keeps it, and clears the value', async () => {
    const f = field(30)
    await f.input.setValue('soon')
    expect(f.value.value).toBeNull()
    expect(w!.find('[role=alert]').exists()).toBe(false)
    await f.leave()
    expect(f.el.value).toBe('soon')
    expect(w!.find('[role=alert]').text()).toBe('Enter a duration, like 1h 30m')
    expect(f.input.attributes('aria-invalid')).toBe('true')
    await f.input.setValue('20m')
    await new Promise((r) => setTimeout(r, 5))
    expect(w!.find('[role=alert]').exists()).toBe(false)
  })

  it('reports wrong text, not "required", in a form, and blocks its submit', async () => {
    const submit = vi.fn()
    w = mount(defineComponent({
      setup: () => () => h(MForm, { onSubmit: submit }, () => h(MDurationField, { label: 'Time', name: 't', required: true, modelValue: null })),
    }), { attachTo: document.body })
    await w.find('input').setValue('soon')
    await w.find('form').trigger('submit')
    await new Promise((r) => setTimeout(r, 10))
    expect(submit).not.toHaveBeenCalled()
    expect(w.find('[role=alert]').text()).toContain('duration')
  })

  it('runs its rules', async () => {
    const f = field(30, { rules: [(v: number) => v >= 60 || 'At least an hour'] })
    await f.leave()
    expect(w!.find('[role=alert]').text()).toBe('At least an hour')
  })

  it('offers quick options', async () => {
    const f = field(30, { options: [15, '30m', { value: 60, label: 'One hour' }, 'nope'] })
    const chips = w!.findAll('[role=group] button')
    expect(chips).toHaveLength(3)
    expect(chips[1]!.attributes('aria-pressed')).toBe('true')
    await chips[2]!.trigger('click')
    expect(f.value.value).toBe(60)
  })

  it('has steppers and a clear button', async () => {
    const f = field(15, { stepper: true, step: 15, max: 30 })
    const [minus, plus] = w!.findAll('button')
    await plus!.trigger('click')
    expect(f.value.value).toBe(30)
    expect(plus!.attributes('disabled')).toBeDefined()
    await minus!.trigger('click')
    expect(f.value.value).toBe(15)
    w!.unmount()
    const c = field(15, { clearable: true })
    await w!.find('button').trigger('click')
    expect(c.value.value).toBeNull()
  })

  it('changes nothing while readonly or disabled', async () => {
    for (const p of [{ readonly: true }, { disabled: true }]) {
      const f = field(15, { ...p, options: [30], stepper: true })
      await f.key('ArrowUp')
      for (const b of w!.findAll('button')) await b.trigger('click')
      expect(f.updates).toEqual([])
      w!.unmount()
    }
  })

  it('takes a value set from outside while typing', async () => {
    const f = field(15)
    await f.input.setValue('2')
    f.value.value = 60
    await nextTick()
    expect(f.el.value).toBe('1h')
  })

  it('is a spinbutton read in words, in the app language', async () => {
    const f = field(90, {}, { plugins: [createM3UI({ locale: esLocale })] })
    expect(f.input.attributes()).toMatchObject({ role: 'spinbutton', 'aria-valuenow': '90', 'aria-valuetext': '1 hora y 30 minutos', 'aria-valuemin': '0' })
    expect(f.el.value).toBe('1h 30min')
    await f.input.setValue('2 horas y 5 minutos')
    expect(f.value.value).toBe(125)
  })
})

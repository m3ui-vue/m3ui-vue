import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import MSlotPicker from '../components/MSlotPicker.vue'
import { expandSlots, nowInZone, timeZoneLabel } from '../composables/_slotPicker'

afterEach(() => vi.useRealTimers())

describe('expandSlots', () => {
  it('splits ranges by duration, keeps explicit slots and sorts', () => {
    const out = expandSlots(['14:00', { from: '09:00', to: '10:30' }, { time: '09:30', booked: true }, '9:00'], 30)
    expect(out.map((s) => s.time)).toEqual(['09:00', '09:30', '10:00', '14:00'])
    expect(out[1]!.booked).toBe(true)
  })

  it('uses interval between starts and never runs past the range end', () => {
    expect(expandSlots([{ from: '09:00', to: '10:00' }], 45, 15).map((s) => s.time)).toEqual(['09:00', '09:15'])
  })

  it('reads now in a time zone', () => {
    const at = new Date(Date.UTC(2026, 11, 12, 2, 30))
    expect(nowInZone('UTC', at)).toEqual({ date: '2026-12-12', time: '02:30' })
    expect(nowInZone('America/Argentina/Buenos_Aires', at)).toEqual({ date: '2026-12-11', time: '23:30' })
  })

  it('labels a zone with its offset', () => {
    expect(timeZoneLabel('UTC', 'en')).toMatch(/UTC|GMT|Coordinated/)
  })
})

const availability = {
  '2030-03-04': [{ from: '09:00', to: '11:00' }, { time: '10:00', booked: true }],
  '2030-03-05': [{ time: '09:00', booked: true }],
}

function setup(extra: Record<string, unknown> = {}) {
  const w = mount(MSlotPicker, {
    props: {
      availability,
      min: '2030-03-01',
      timezone: 'UTC',
      locale: 'en-US',
      modelValue: null,
      'onUpdate:modelValue': (v: unknown) => w.setProps({ modelValue: v as never }),
      ...extra,
    },
  })
  return w
}

describe('MSlotPicker', () => {
  it('asks for a day first, and only days with a free slot can be picked', () => {
    const w = setup()
    expect(w.text()).toContain('Pick a day')
    expect(w.find('[data-iso="2030-03-04"]').attributes('disabled')).toBeUndefined()
    // Only booked slots, and a day missing from the record
    expect(w.find('[data-iso="2030-03-05"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-iso="2030-03-06"]').attributes('disabled')).toBeDefined()
  })

  it('shows the day\'s times, booked ones disabled, and picks one', async () => {
    const w = setup()
    await w.find('[data-iso="2030-03-04"]').trigger('click')
    expect(w.emitted('date-change')![0]).toEqual(['2030-03-04'])
    const slots = w.findAll('[data-slot]')
    expect(slots.map((s) => s.attributes('data-time'))).toEqual(['09:00', '09:30', '10:00', '10:30'])
    expect(slots[2]!.attributes('disabled')).toBeDefined()
    expect(slots[2]!.attributes('aria-label')).toContain('Booked')
    await slots[1]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual([{ date: '2030-03-04', time: '09:30' }])
    expect(w.find('[data-time="09:30"]').attributes('aria-pressed')).toBe('true')
    // Booked slots don't pick
    await slots[2]!.trigger('click')
    expect(w.emitted('update:modelValue')).toHaveLength(1)
  })

  it('formats times with the end time and shows the duration', async () => {
    const w = setup({ modelValue: { date: '2030-03-04', time: '09:00' }, showEndTime: true, duration: 30 })
    expect(w.find('[data-time="09:00"]').text()).toContain('9:00 AM – 9:30 AM')
    expect(w.text()).toContain('30 min')
    expect(w.text()).toMatch(/Times shown in/)
  })

  it('loads a day from an async function with a loading state', async () => {
    let resolve!: (v: string[]) => void
    const fn = vi.fn(() => new Promise<string[]>((r) => { resolve = r }))
    const w = setup({ availability: fn, modelValue: { date: '2030-03-04', time: '09:00' } })
    expect(fn).toHaveBeenCalledWith('2030-03-04')
    expect(w.find('[aria-busy="true"]').exists()).toBe(true)
    resolve(['08:00', '08:30'])
    await flushPromises()
    expect(w.find('[aria-busy="true"]').exists()).toBe(false)
    expect(w.findAll('[data-slot]')).toHaveLength(2)
  })

  it('ignores a stale async answer', async () => {
    const pending: Record<string, (v: string[]) => void> = {}
    const fn = (d: string) => new Promise<string[]>((r) => { pending[d] = r })
    const w = setup({ availability: fn, modelValue: { date: '2030-03-04', time: '09:00' } })
    await w.find('[data-iso="2030-03-05"]').trigger('click')
    pending['2030-03-05']!(['15:00'])
    await flushPromises()
    pending['2030-03-04']!(['08:00', '08:30'])
    await flushPromises()
    expect(w.findAll('[data-slot]').map((s) => s.attributes('data-time'))).toEqual(['15:00'])
  })

  it('shows the empty message when the day has no times', async () => {
    const w = setup({ availability: () => [], modelValue: { date: '2030-03-04', time: '09:00' } })
    await flushPromises()
    expect(w.text()).toContain('No times available')
  })

  it('hides today\'s times that already started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(Date.UTC(2030, 2, 4, 9, 45)))
    const w = setup({ min: undefined, modelValue: { date: '2030-03-04', time: '10:30' } })
    expect(w.findAll('[data-slot]').map((s) => s.attributes('data-time'))).toEqual(['10:00', '10:30'])
  })

  it('moves focus between free times with the arrows, skipping booked ones', async () => {
    const w = setup({ modelValue: { date: '2030-03-04', time: '09:30' } })
    const slots = w.findAll('[data-slot]')
    expect(slots[1]!.attributes('tabindex')).toBe('0')
    expect(slots[0]!.attributes('tabindex')).toBe('-1')
    document.body.appendChild(w.element)
    ;(slots[1]!.element as HTMLElement).focus()
    await slots[1]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(slots[3]!.element)
    await slots[3]!.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).toBe(slots[0]!.element)
    w.unmount()
  })

  it('pages a strip of days', async () => {
    const w = setup({ calendar: 'strip', stripDays: 7 })
    const days = () => w.findAll('[data-strip-day]').map((d) => d.attributes('data-iso'))
    expect(days()[0]).toBe('2030-03-01')
    expect(days()).toHaveLength(7)
    await w.find('button[aria-label="Next days"]').trigger('click')
    expect(days()[0]).toBe('2030-03-08')
    await w.find('button[aria-label="Previous days"]').trigger('click')
    expect(days()[0]).toBe('2030-03-01')
    expect(w.find('button[aria-label="Previous days"]').attributes('disabled')).toBeDefined()
    await w.find('[data-strip-day][data-iso="2030-03-04"]').trigger('click')
    expect(w.findAll('[data-slot]')).toHaveLength(4)
  })

  it('emits month-change when the month on view moves', async () => {
    const w = setup()
    await w.find('button[aria-label="Next month"]').trigger('click')
    expect(w.emitted('month-change')![0]).toEqual(['2030-04'])
  })
})

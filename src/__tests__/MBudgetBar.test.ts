import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MBudgetBar from '../components/MBudgetBar.vue'

const base = { currency: 'USD', locale: 'en-US', animate: false }
const widths = (w: ReturnType<typeof mount>) => w.findAll('[data-budget-part]').map((p) => (p.element as HTMLElement).style.width)

describe('MBudgetBar', () => {
  it('shows spent of budget and what is left', () => {
    const w = mount(MBudgetBar, { props: { ...base, budget: 500, spent: 200, label: 'Groceries' } })
    expect(w.text()).toContain('$200.00 of $500.00')
    expect(w.text()).toContain('$300.00 left')
    expect(w.text()).toContain('40%')
    expect(w.attributes('data-state')).toBe('ok')
    expect(widths(w)).toEqual(['calc((100% - 4px) * 0.4)'])
    expect((w.find('[data-budget-part]').element as HTMLElement).style.backgroundColor).toBe('var(--color-primary)')
    const meter = w.find('[role="meter"]')
    expect(meter.attributes('aria-valuenow')).toBe('200')
    expect(meter.attributes('aria-valuetext')).toContain('$300.00 left')
  })

  it('turns to the warning color past warnAt', () => {
    const w = mount(MBudgetBar, { props: { ...base, budget: 100, spent: 85 } })
    expect(w.attributes('data-state')).toBe('warning')
    expect((w.find('[data-budget-part]').element as HTMLElement).style.backgroundColor).toBe('var(--color-warning)')
    expect(mount(MBudgetBar, { props: { ...base, budget: 100, spent: 85, warnAt: false } }).attributes('data-state')).toBe('ok')
  })

  it('marks an over-budget state: full bar, tick at the budget, hatched overflow, error text', () => {
    const w = mount(MBudgetBar, { props: { ...base, budget: 400, spent: 500 } })
    expect(w.attributes('data-state')).toBe('over')
    expect(w.text()).toContain('$100.00 over budget')
    expect(w.text()).toContain('125%')
    expect(widths(w)).toEqual(['calc((100% - 0px) * 1)'])
    expect((w.find('[data-budget-part]').element as HTMLElement).style.backgroundColor).toBe('var(--color-error)')
    expect((w.find('[data-budget-marker]').element as HTMLElement).style.insetInlineStart).toBe('80%')
    expect((w.find('[data-budget-overflow]').element as HTMLElement).style.width).toMatch(/^19\.99|^20/)
    expect(w.find('[role="meter"]').attributes('aria-valuenow')).toBe('400')
  })

  it('splits the fill by category and sums them when spent is not given', async () => {
    const segments = [
      { label: 'Food', value: 150 },
      { label: 'Transport', value: 50, color: 'tertiary-container' },
    ]
    const w = mount(MBudgetBar, { props: { ...base, budget: 400, segments } })
    expect(w.text()).toContain('$200.00 of $400.00')
    expect(widths(w)).toEqual(['calc((100% - 8px) * 0.375)', 'calc((100% - 8px) * 0.125)'])
    const parts = w.findAll('[data-budget-part]')
    expect((parts[0]!.element as HTMLElement).style.backgroundColor).toBe('var(--color-primary)')
    expect((parts[1]!.element as HTMLElement).style.backgroundColor).toBe('var(--color-tertiary-container)')
    expect(w.findAll('li').map((l) => l.text())).toEqual(['Food$150.00', 'Transport$50.00'])
    await parts[1]!.trigger('click')
    expect(w.emitted('select')![0]).toEqual([segments[1], 1])
  })

  it('takes a custom formatter', () => {
    const w = mount(MBudgetBar, { props: { ...base, budget: 10, spent: 4, format: (v: number) => `${v} pts` } })
    expect(w.text()).toContain('4 pts of 10 pts')
  })
})

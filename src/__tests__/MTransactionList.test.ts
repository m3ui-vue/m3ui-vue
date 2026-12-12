import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTransactionList, { type Transaction } from '../components/MTransactionList.vue'

afterEach(() => vi.useRealTimers())

const txs: Transaction[] = [
  { id: 1, date: '2030-03-04T09:12:00', amount: -12.5, title: 'Coffee', category: 'food' },
  { id: 2, date: '2030-03-05', amount: 2500, title: 'Salary', category: 'income' },
  { id: 3, date: '2030-03-04T18:00:00', amount: -40, title: 'Groceries', category: 'food', pending: true },
  { id: 4, date: '2030-03-05', amount: -9.99, title: 'Music', icon: 'music_note', color: 'tertiary' },
  { id: 5, date: '2030-03-05', amount: -100, title: 'Hotel', currency: 'EUR' },
]
const categories = {
  food: { label: 'Food & drink', icon: 'restaurant', color: 'secondary' },
  income: { label: 'Income', icon: 'payments', color: 'success' },
}

function setup(extra: Record<string, unknown> = {}) {
  return mount(MTransactionList, { props: { transactions: txs, categories, currency: 'USD', locale: 'en-US', ...extra } })
}

describe('MTransactionList', () => {
  it('groups by day, newest first, with each day\'s total in the list currency', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2030, 2, 5, 12))
    const w = setup()
    const headers = w.findAll('h3').map((h) => h.text())
    expect(headers).toEqual(['Today', 'Yesterday'])
    const titles = w.findAll('[data-tx-id]').map((r) => r.attributes('data-tx-id'))
    // Newest first; same-day ties keep their given order
    expect(titles).toEqual(['2', '4', '5', '3', '1'])
    const totals = w.findAll('[role="listitem"].m3-tl-header').map((h) => h.text())
    // The EUR row isn't counted in the USD total
    expect(totals[0]).toContain('+$2,490.01')
    expect(totals[1]).toContain('-$52.50')
  })

  it('labels older days with the date and groups by month', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2030, 5, 1))
    expect(setup().findAll('h3')[0]!.text()).toBe('Tuesday, March 5')
    expect(setup({ groupBy: 'month' }).findAll('h3').map((h) => h.text())).toEqual(['March 2030'])
  })

  it('signs amounts, colors income and uses the category look', () => {
    const w = setup()
    const salary = w.find('[data-tx-id="2"]')
    expect(salary.text()).toContain('+$2,500.00')
    expect(salary.text()).toContain('Income')
    expect(salary.find('.text-success').exists()).toBe(true)
    const coffee = w.find('[data-tx-id="1"]')
    expect(coffee.text()).toContain('-$12.50')
    expect(coffee.text()).toContain('Food & drink')
    expect(coffee.find('.text-error').exists()).toBe(false)
    expect(coffee.html()).toContain('restaurant')
    expect(coffee.find('.rounded-full').attributes('style')).toContain('var(--color-secondary-container)')
    expect(w.find('[data-tx-id="5"]').text()).toContain('-€100.00')
    expect(w.find('[data-tx-id="3"]').text()).toContain('Pending')
  })

  it('colors expenses with amountColors="both"', () => {
    expect(setup({ amountColors: 'both' }).find('[data-tx-id="1"] .text-error').exists()).toBe(true)
  })

  it('emits select only when clickable', async () => {
    const plain = setup()
    expect(plain.find('[data-tx-id="1"] [role="button"]').exists()).toBe(false)
    const w = setup({ clickable: true })
    await w.find('[data-tx-id="1"] [role="button"]').trigger('click')
    expect(w.emitted('select')![0]![0]).toMatchObject({ id: 1 })
  })

  it('wraps rows in swipe actions and reports the transaction', async () => {
    const w = setup({ swipeActions: [{ label: 'Delete', icon: 'delete', color: 'error' }] })
    const btn = w.find('[data-tx-id="1"] button[aria-label="Delete"], [data-tx-id="1"] button')
    expect(btn.exists()).toBe(true)
    const buttons = w.find('[data-tx-id="1"]').findAll('button').filter((b) => b.text().includes('Delete'))
    await buttons[0]!.trigger('click')
    const [action, tx] = w.emitted('action')![0] as [{ label: string }, Transaction]
    expect(action.label).toBe('Delete')
    expect(tx.id).toBe(1)
  })

  it('shows the empty state', () => {
    expect(setup({ transactions: [] }).text()).toContain('No transactions yet')
  })

  it('renders only a window of rows when virtual, with the group header pinned', async () => {
    const many: Transaction[] = Array.from({ length: 500 }, (_, i) => ({
      id: i, date: new Date(2030, 0, 1 + Math.floor(i / 10), 12), amount: -i, title: `T${i}`,
    }))
    const w = mount(MTransactionList, { props: { transactions: many, virtual: true, locale: 'en-US' }, attachTo: document.body })
    await nextTick()
    const rendered = w.findAll('[data-tx-id]').length
    expect(rendered).toBeGreaterThan(0)
    expect(rendered).toBeLessThan(60)
    // Scroll far down: another window, and the header of the group the view starts in stays on top
    const el = w.element as HTMLElement
    // 72px rows (estimate), 11 rows a group: 8 rows into the 26th group, past its header and the overscan
    el.scrollTop = (275 + 8) * 72
    await w.trigger('scroll')
    await nextTick()
    expect(w.find('[data-tx-id="0"]').exists()).toBe(false)
    expect(w.find('.m3-tl-header--pinned').exists()).toBe(true)
    w.unmount()
  })
})

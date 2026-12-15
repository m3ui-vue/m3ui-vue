import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MOrderSummary from '../components/MOrderSummary.vue'

const rows = (w: any) => w.findAll('dl > div').map((r: any) => [r.find('dt').text(), r.find('dd .sr-only').text()])

describe('MOrderSummary', () => {
  it('adds up subtotal, discount, shipping, tax and your lines into the total', () => {
    const w = mount(MOrderSummary, {
      props: { subtotal: 100, items: 3, discount: 10, shipping: 0, tax: 21, lines: [{ label: 'Tip', amount: 5 }, { label: 'Gift card', amount: -20 }], currency: 'USD' },
    })
    expect(rows(w)).toEqual([
      ['Subtotal (3 items)', 'US$100.00'],
      ['Discount', 'US$10.00'],
      ['Shipping', 'Free'],
      ['Taxes', 'US$21.00'],
      ['Tip', 'US$5.00'],
      ['Gift card', 'US$20.00'],
    ])
    expect(w.find('.m3-order-summary-total .sr-only').text()).toBe('US$96.00')
  })

  it('an explicit total wins; unset lines are left out', () => {
    const w = mount(MOrderSummary, { props: { subtotal: 50, total: 55.5 } })
    expect(rows(w)).toHaveLength(1)
    expect(w.find('.m3-order-summary-total .sr-only').text()).toBe('55.50')
  })

  it('the coupon field emits apply-coupon; an applied code is a chip that removes it', async () => {
    const w: any = mount(MOrderSummary, { props: { subtotal: 50, couponField: true, 'onUpdate:coupon': (v: string | null) => w.setProps({ coupon: v }) } })
    await w.find('input').setValue('  SAVE10 ')
    await w.find('form').trigger('submit')
    expect(w.emitted('apply-coupon')).toEqual([['SAVE10']])
    await w.setProps({ coupon: 'SAVE10', discount: 5 })
    expect(w.find('form').exists()).toBe(false)
    expect(w.find('.m3-order-summary-discount').text()).toContain('(SAVE10)')
    await w.find('.m3-order-summary-coupon button[aria-label="Remove"]').trigger('click')
    expect(w.props('coupon')).toBe(null)
    expect(w.find('form').exists()).toBe(true)
    await w.setProps({ couponError: 'That code expired' })
    expect(w.text()).toContain('That code expired')
  })

  it('the checkout button emits checkout; actions replaces it', async () => {
    const w = mount(MOrderSummary, { props: { subtotal: 10, checkoutLabel: 'Pay' } })
    await w.find('.m3-order-summary-checkout').trigger('click')
    expect(w.emitted('checkout')).toHaveLength(1)
    expect(w.find('.m3-order-summary-checkout').text()).toBe('Pay')
    const own = mount(MOrderSummary, { props: { subtotal: 10, tax: 2 }, slots: { actions: '<template #actions="{ total }"><b>{{ total }}</b></template>' } })
    expect(own.find('b').text()).toBe('12')
    expect(own.find('.m3-order-summary-checkout').exists()).toBe(false)
  })
})

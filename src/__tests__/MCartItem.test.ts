import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createApp, defineComponent, h } from 'vue'
import MCartItem from '../components/MCartItem.vue'
import { createM3UI } from '../plugin'

function line(props: Record<string, unknown> = {}) {
  const w: any = mount(MCartItem, {
    props: { title: 'Linen shirt', price: 40, quantity: 2, currency: 'EUR', options: ['M', 'Blue'], ...props, 'onUpdate:quantity': (v: number) => w.setProps({ quantity: v }) },
  })
  return w
}

describe('MCartItem', () => {
  it('shows the options, the line total and the unit price when there are several', async () => {
    const w = line()
    expect(w.text()).toContain('M · Blue')
    expect(w.find('.m3-price .sr-only').text()).toBe('€80.00')
    expect(w.text()).toContain('€40.00 each')
    await w.setProps({ quantity: 1 })
    expect(w.text()).not.toContain('each')
  })

  it('the stepper sets the quantity; at 1 its delete, or the remove button, emit remove', async () => {
    const w = line({ quantity: 1, saveForLater: true })
    await w.find('.m3-quantity-stepper-inc').trigger('click')
    expect(w.props('quantity')).toBe(2)
    await w.find('.m3-cart-item-remove').trigger('click')
    await w.setProps({ quantity: 1 })
    await w.find('.m3-quantity-stepper-dec').trigger('click')
    expect(w.emitted('remove')).toHaveLength(2)
    await w.find('.m3-cart-item-later').trigger('click')
    expect(w.emitted('save-for-later')).toHaveLength(1)
  })

  it('readonly shows the quantity as text, with no stepper or remove', () => {
    const w = line({ readonly: true })
    expect(w.find('.m3-quantity-stepper').exists()).toBe(false)
    expect(w.find('.m3-cart-item-remove').exists()).toBe(false)
    expect(w.text()).toContain('Quantity: 2')
  })

  it('the unit price follows the app-wide currency, as the total does', () => {
    const el = document.createElement('div')
    const app = createApp(defineComponent({ render: () => h(MCartItem, { title: 'Mate', price: 1500, quantity: 2 }) }))
    app.use(createM3UI({ defaults: { MPrice: { currency: 'EUR', trimZeros: true } } }))
    app.mount(el)
    expect(el.querySelector('.m3-price .sr-only')!.textContent).toBe('€3,000')
    expect(el.textContent).toContain('€1,500 each')
    app.unmount()
  })
})

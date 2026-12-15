import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createApp, h, defineComponent } from 'vue'
import MPrice from '../components/MPrice.vue'
import { createM3UI } from '../plugin'
import { esLocale } from '../locales'

const visible = (w: ReturnType<typeof mount>) => w.find('[aria-hidden="true"]').text().replace(/\s+/g, ' ')

describe('MPrice', () => {
  it('writes the amount in the language, with the dollar-sign currencies saying their country', () => {
    const w = mount(MPrice, { props: { value: 1500, currency: 'USD' } })
    expect(w.find('.sr-only').text()).toBe('US$1,500.00')
    const ars = mount(MPrice, { props: { value: 1500, currency: 'ARS' } })
    expect(ars.find('.sr-only').text()).toContain('AR$')
    const local = mount(MPrice, { props: { value: 1500, currency: 'ARS', currencyDisplay: 'narrowSymbol', trimZeros: true } })
    expect(local.find('.sr-only').text()).not.toContain('AR')
    expect(local.find('.sr-only').text()).not.toContain('.00')
    expect(mount(MPrice, { props: { value: 3.5 } }).find('.sr-only').text()).toBe('3.50')
  })

  it('a higher compareAt is struck through, with the discount as a percentage or an amount, all spoken once', () => {
    const w = mount(MPrice, { props: { value: 80, compareAt: 100, currency: 'EUR' } })
    expect(w.find('s').text()).toBe('€100.00')
    expect(w.find('.m3-price-off').text()).toBe('20% off')
    expect(w.find('.sr-only').text()).toBe('€80.00, Previous price €100.00, 20% off')
    expect(w.attributes('data-on-sale')).toBe('true')
    const amount = mount(MPrice, { props: { value: 80, compareAt: 100, currency: 'EUR', discount: 'amount' } })
    expect(amount.find('.m3-price-off').text()).toBe('€20.00 off')
    const none = mount(MPrice, { props: { value: 80, compareAt: 100, discount: 'none' } })
    expect(none.find('.m3-price-off').exists()).toBe(false)
    // Not on sale: no chip; equal: nothing struck through
    expect(mount(MPrice, { props: { value: 120, compareAt: 100 } }).find('.m3-price-off').exists()).toBe(false)
    expect(mount(MPrice, { props: { value: 100, compareAt: 100 } }).find('s').exists()).toBe(false)
  })

  it('stacked puts the previous price above; a unit follows the amount; superscript raises the cents', () => {
    const w = mount(MPrice, { props: { value: 19.99, compareAt: 25, currency: 'USD', layout: 'stacked', unit: '/kg', superscript: true } })
    const root = w.element as HTMLElement
    expect(root.children[1]!.tagName).toBe('S')
    expect(w.find('.m3-price-unit').text()).toBe('/kg')
    expect(w.find('.m3-price-cents').text()).toBe('99')
    // The separator isn't drawn, but it's spoken
    expect(w.find('.m3-price-value').text()).toBe('US$1999/kg')
    expect(w.find('.sr-only').text()).toContain('US$19.99 /kg')
  })

  it('free says Free for 0, in the app language, and the currency comes from the app defaults', () => {
    const el = document.createElement('div')
    const app = createApp(defineComponent({ render: () => [h(MPrice, { value: 0, free: true }), h(MPrice, { value: 12500 })] }))
    app.use(createM3UI({ locale: esLocale, defaults: { MPrice: { currency: 'EUR', trimZeros: true } } }))
    app.mount(el)
    const spoken = [...el.querySelectorAll('.sr-only')].map((n) => n.textContent)
    expect(spoken[0]).toBe('Gratis')
    expect(spoken[1]).toMatch(/^12\.500\s€$/)
    app.unmount()
  })

  it('animated rolls the amount with MAnimatedNumber', () => {
    const w = mount(MPrice, { props: { value: 42, currency: 'USD', animated: true } })
    expect(w.findComponent({ name: 'MAnimatedNumber' }).exists()).toBe(true)
    expect(visible(w)).toContain('$')
  })
})

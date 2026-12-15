import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MProductCard from '../components/MProductCard.vue'

function card(props: Record<string, unknown> = {}) {
  const w: any = mount(MProductCard, {
    props: {
      title: 'Linen shirt',
      price: 80,
      compareAt: 100,
      currency: 'EUR',
      image: '/a.jpg',
      ...props,
      'onUpdate:quantity': (v: number) => w.setProps({ quantity: v }),
      'onUpdate:favorite': (v: boolean) => w.setProps({ favorite: v }),
    },
    attachTo: document.body,
  })
  return w
}

describe('MProductCard', () => {
  it('draws the picture, badges, name, rating with its reviews, and the price with the discount', () => {
    const w = card({ brand: 'Acme', badges: ['New', { label: 'Eco', color: 'tertiary' }], rating: 4.5, reviews: 12, hoverImage: '/b.jpg' })
    expect(w.findAll('img')).toHaveLength(2)
    expect(w.find('img').attributes('alt')).toBe('Linen shirt')
    expect(w.text()).toContain('Acme')
    expect(w.findAll('.rounded-full.px-2\\.5').map((b: any) => b.text())).toEqual(['New', 'Eco'])
    expect(w.find('.sr-only').text()).toBe('12 reviews')
    expect(w.find('.m3-price-off').text()).toBe('20% off')
  })

  it('the add button turns into a stepper bound to v-model:quantity; its delete takes it out of the cart', async () => {
    const w = card({ quantity: 0, max: 3 })
    expect(w.find('.m3-quantity-stepper').exists()).toBe(false)
    await w.find('[aria-label="Add to cart: Linen shirt"]').trigger('click')
    expect(w.emitted('add')).toHaveLength(1)
    expect(w.props('quantity')).toBe(1)
    await nextTick()
    expect(w.find('.m3-quantity-stepper').exists()).toBe(true)
    await w.find('.m3-quantity-stepper-dec').trigger('click')
    expect(w.emitted('remove')).toHaveLength(1)
    expect(w.props('quantity')).toBe(0)
  })

  it('without v-model:quantity the add button only emits add', async () => {
    const w = mount(MProductCard, { props: { title: 'Mug', price: 5 } })
    await w.find('button').trigger('click')
    expect(w.emitted('add')).toHaveLength(1)
    expect(w.emitted('update:quantity')).toBeUndefined()
  })

  it('sold out: a label, and the add button off', () => {
    const w = card({ soldOut: true, quantity: 0 })
    expect(w.text()).toContain('Sold out')
    expect(w.find('[aria-label="Add to cart: Linen shirt"]').attributes('disabled')).toBeDefined()
    expect(w.attributes('data-sold-out')).toBe('true')
  })

  it('favorite toggles through v-model:favorite; unbound there is no button', async () => {
    const w = card({ favorite: false })
    const fav = () => w.find('.m3-product-card-favorite')
    expect(fav().attributes('aria-label')).toBe('Add to favorites')
    await fav().trigger('click')
    expect(w.props('favorite')).toBe(true)
    expect(fav().attributes('aria-label')).toBe('Remove from favorites')
    expect(card().find('.m3-product-card-favorite').exists()).toBe(false)
  })

  it('to makes the name a link stretched over the card; clickable makes it a button that emits open', async () => {
    const w = card({ to: '/p/1' })
    expect(w.find('a.m3-product-card-link').attributes('href')).toBe('/p/1')
    const c = card({ clickable: true })
    await c.find('button.m3-product-card-link').trigger('click')
    expect(c.emitted('open')).toHaveLength(1)
    expect(card().find('.m3-product-card-link').element.tagName).toBe('SPAN')
  })

  it('variants: plain by default, an MCard otherwise; loading shows placeholders', () => {
    expect(card().findComponent({ name: 'MCard' }).exists()).toBe(false)
    expect(card({ variant: 'outlined' }).findComponent({ name: 'MCard' }).exists()).toBe(true)
    const l = card({ loading: true })
    expect(l.attributes('aria-busy')).toBe('true')
    expect(l.find('img').exists()).toBe(false)
    expect(l.find('h3').exists()).toBe(false)
  })
})

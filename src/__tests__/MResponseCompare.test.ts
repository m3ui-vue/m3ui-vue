import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MResponseCompare from '../components/MResponseCompare.vue'

const responses = [
  { id: 'a', model: 'Nova Pro', content: 'The sky is blue because of Rayleigh scattering.' },
  { id: 'b', model: 'Sage', content: 'The sky looks blue because of Rayleigh scattering of sunlight.', meta: '1.2 s' },
]

describe('MResponseCompare', () => {
  it('labels each response and picks one', async () => {
    const w = mount(MResponseCompare, { props: { responses } })
    const cards = w.findAll('article')
    expect(cards.map((c) => c.attributes('aria-label'))).toEqual(['Response 1', 'Response 2'])
    expect(w.text()).toContain('Nova Pro')
    expect(w.text()).toContain('1.2 s')
    await cards[1]!.find('button').trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['b'])
    await w.setProps({ modelValue: 'b' })
    expect(cards[1]!.attributes('data-selected')).toBe('true')
    expect(cards[1]!.text()).toContain('Preferred')
  })

  it('highlights the words that differ', () => {
    const w = mount(MResponseCompare, { props: { responses, diff: true } })
    const marks = w.findAll('article').map((c) => c.findAll('mark').map((m) => m.text().trim()))
    expect(marks[0]).toContain('is')
    expect(marks[1]).toContain('looks')
    expect(marks[1]!.join(' ')).toContain('sunlight')
  })

  it('rates responses', async () => {
    const w = mount(MResponseCompare, { props: { responses, ratable: true, hidePick: true } })
    expect(w.findAll('article')[0]!.findAll('button').length).toBe(0)
    const rating = w.findComponent({ name: 'MRating' })
    rating.vm.$emit('update:modelValue', 4)
    expect(w.emitted('update:ratings')![0]).toEqual([{ a: 4 }])
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import MButtonGroup from '../components/MButtonGroup.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const options = [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two', weight: 2 }, { value: 'c', label: 'Three' }]
const weightOf = (el: Element) => (el as HTMLElement).style.getPropertyValue('--m3-btn-group-weight')

describe('MButtonGroup fill', () => {
  it('stays at its natural width by default', () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options: [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }] } })
    expect(wrapper.classes()).toContain('inline-flex')
    expect(wrapper.findAll('button').every((b) => !b.classes().includes('m3-btn-group-weighted'))).toBe(true)
  })

  it('fill: full width, unweighted buttons share it equally and weights are kept', () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options, fill: true } })
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['flex', 'w-full']))
    expect(wrapper.findAll('button').map((b) => weightOf(b.element))).toEqual(['1', '2', '1'])
  })

  it('vertical fill: full width without weights', () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options, fill: true, orientation: 'vertical' } })
    expect(wrapper.classes()).toContain('w-full')
    expect(weightOf(wrapper.find('button').element)).toBe('')
  })

  it("'compact' and a number fill only while the container is narrower", async () => {
    let width = 400
    const Host = defineComponent({
      props: { fill: { type: [String, Number], default: 'compact' } },
      setup: (p) => () => h('div', { ref: (el) => { if (el) Object.defineProperty(el, 'offsetWidth', { get: () => width, configurable: true }) } }, [
        h(MButtonGroup, { modelValue: 'a', options: [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }], fill: p.fill }),
      ]),
    })
    wrapper = mount(Host, { attachTo: document.body })
    await nextTick()
    await nextTick()
    const group = () => wrapper!.find('[role="radiogroup"]')
    expect(group().classes()).toContain('w-full')

    // A container wider than the threshold: natural width
    width = 800
    wrapper.unmount()
    wrapper = mount(Host, { props: { fill: 700 }, attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(group().classes()).toContain('inline-flex')
  })
})

// Compose applies minimumInteractiveComponentSize through Surface(onClick / checked / selected): SegmentedButton,
// the ButtonGroup items, ToggleButton and SmallFloatingActionButton take at least 48dp in the layout.
import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MSegmentedButton from '../components/MSegmentedButton.vue'
import MButtonGroup from '../components/MButtonGroup.vue'
import MToggleButton from '../components/MToggleButton.vue'
import MFab from '../components/MFab.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const h = (el: Element) => (el as HTMLElement).style.getPropertyValue('--m3-mi-h')
const w = (el: Element) => (el as HTMLElement).style.getPropertyValue('--m3-mi-w')
const options = [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }]

describe('48dp minimum on Surface-based buttons', () => {
  it('MSegmentedButton segments take 48px of height', () => {
    wrapper = mount(MSegmentedButton, { props: { modelValue: 'a', options } })
    const seg = wrapper.find('button').element
    expect(seg.classList).toContain('m3-min-interactive-block')
    expect(h(seg)).toBe('40px')
    wrapper.unmount()
    wrapper = mount(MSegmentedButton, { props: { modelValue: 'a', options, density: 'compact' } })
    expect(h(wrapper.find('button').element)).toBe('32px')
  })

  it('MButtonGroup items take 48px of height', () => {
    wrapper = mount(MButtonGroup, { props: { modelValue: 'a', options, size: 'xs' } })
    const item = wrapper.find('.btn-group-item').element
    expect(item.classList).toContain('m3-min-interactive-block')
    expect(h(item)).toBe('32px')
  })

  it('MToggleButton takes 48px of height', () => {
    wrapper = mount(MToggleButton, { props: { checked: false }, slots: { default: 'T' } })
    expect(wrapper.classes()).toContain('m3-min-interactive-block')
    expect(h(wrapper.element)).toBe('40px')
  })

  it('a small MFab takes 48x48; the others are 56px and up', () => {
    // The FAB's root box (it renders more than one root: the menu panel goes through a portal)
    const root = (x: VueWrapper) => x.find('button').element.parentElement!
    wrapper = mount(MFab, { props: { icon: 'add', size: 'small' } })
    expect(root(wrapper).classList).toContain('m3-min-interactive')
    expect([w(root(wrapper)), h(root(wrapper))]).toEqual(['40px', '40px'])
    wrapper.unmount()
    wrapper = mount(MFab, { props: { icon: 'add' } })
    expect(root(wrapper).classList).not.toContain('m3-min-interactive')
  })
})

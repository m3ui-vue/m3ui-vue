import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import MList from '../components/MList.vue'
import MListItem from '../components/MListItem.vue'

// The current (expressive) Compose ListItem: ListItemDefaults.ContentPadding, verticalAlignment(), ListItemColors
// per state, ReorderListTokens for the dragged look, and the toggleable ListItem(checked, onCheckedChange)
let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const row = () => wrapper!.find('.mli-row')

describe('MListItem layout (ListItemDefaults)', () => {
  it('spaces its parts 12dp apart (ItemBetweenSpace) with 10dp top and bottom padding (ItemTopSpace)', () => {
    wrapper = mount(MListItem, { props: { title: 'A', icon: 'inbox', trailingText: '3' } })
    const cls = row().classes()
    expect(cls).toContain('gap-3')
    expect(cls).toContain('py-2.5')
    expect(cls).not.toContain('gap-4')
  })

  it('centers one- and two-line items and top-aligns three-line ones; align overrides it', async () => {
    wrapper = mount(MListItem, { props: { title: 'A', subtitle: 'B', icon: 'inbox' } })
    expect(row().classes()).toContain('items-center')
    await wrapper.setProps({ description: 'C' })
    expect(row().classes()).toContain('items-start')
    await wrapper.setProps({ align: 'center' })
    expect(row().classes()).toContain('items-center')
    await wrapper.setProps({ description: undefined, align: 'top' })
    expect(row().classes()).toContain('items-start')
  })

  it('sets the third line in BodyMedium like all supporting text (ItemSupportingTextFont)', () => {
    wrapper = mount(MListItem, { props: { title: 'A', subtitle: 'B', description: 'C' } })
    const p = wrapper.findAll('p').at(-1)!
    expect(p.text()).toBe('C')
    expect(p.classes()).toContain('text-body-medium')
  })

  it('rounds a leading image with CornerSmall (ItemLeadingImageExpressiveShape)', () => {
    wrapper = mount(MListItem, { props: { title: 'A', image: 'x.png' } })
    expect(wrapper.find('img').classes()).toContain('rounded-sm')
  })
})

describe('MListItem colors per state (ListItemColors)', () => {
  it('a disabled selected item drops the selected container and uses OnSurface', () => {
    wrapper = mount(MListItem, { props: { title: 'A', icon: 'inbox', active: true, disabled: true } })
    const cls = row().classes()
    expect(cls).not.toContain('bg-secondary-container')
    expect(cls).toContain('opacity-[0.38]')
    expect(wrapper.find('p').classes()).toContain('text-on-surface')
  })

  it('a selected segmented item has only the selected container color', () => {
    wrapper = mount(MList, {
      props: { segmented: true, selectable: true, selected: 'b' },
      slots: { default: () => [h(MListItem, { title: 'A', value: 'a' }), h(MListItem, { title: 'B', value: 'b' })] },
    })
    const [a, b] = wrapper.findAll('.mli-row')
    expect(a!.classes()).toContain('bg-surface-container')
    expect(b!.classes()).toContain('bg-secondary-container')
    expect(b!.classes()).not.toContain('bg-surface-container')
  })

  it('dragged: TertiaryContainer, OnTertiaryContainer content, elevation 4 (ReorderListTokens)', () => {
    wrapper = mount(MListItem, { props: { title: 'A', icon: 'inbox', dragged: true, active: true } })
    const cls = row().classes()
    expect(cls).toContain('bg-tertiary-container')
    expect(cls).toContain('shadow-elevation-4')
    expect(cls).not.toContain('bg-secondary-container')
    expect(wrapper.find('p').classes()).toContain('text-on-tertiary-container')
  })

  it('shows a focus ring in Secondary on a focusable row (ListTokens.FocusIndicatorColor)', () => {
    wrapper = mount(MListItem, { props: { title: 'A', clickable: true } })
    expect(row().classes()).toContain('focus-visible:outline-secondary')
  })
})

describe('MListItem leading selection controls', () => {
  it("renders leading='radio' as a radio that follows the list selection", async () => {
    wrapper = mount(MList, {
      props: { selectable: true, selected: 'a' },
      slots: { default: () => [h(MListItem, { title: 'A', value: 'a', leading: 'radio' }), h(MListItem, { title: 'B', value: 'b', leading: 'radio' })] },
    })
    const radios = wrapper.findAll('input[type="radio"]')
    expect(radios).toHaveLength(2)
    expect((radios[0]!.element as HTMLInputElement).checked).toBe(true)
    expect((radios[1]!.element as HTMLInputElement).checked).toBe(false)
  })

  it('a click on a leading checkbox selects the row once (the label no longer forwards a second click)', async () => {
    wrapper = mount(MList, {
      props: { selectable: true, selected: null },
      slots: { default: () => [h(MListItem, { title: 'A', value: 'a', leading: 'checkbox' })] },
      attachTo: document.body,
    })
    await wrapper.find('label').trigger('click')
    expect(wrapper.emitted('update:selected')).toEqual([['a']])
  })

  it('a click on the leading checkbox in a multi-select list checks the item once', async () => {
    wrapper = mount(MList, {
      props: { multiSelect: true, checked: [] },
      slots: { default: () => [h(MListItem, { title: 'A', value: 'a', leading: 'checkbox' })] },
      attachTo: document.body,
    })
    await wrapper.find('label').trigger('click')
    expect(wrapper.emitted('update:checked')!.at(-1)).toEqual([['a']])
  })
})

describe('MListItem toggleable (ListItem(checked, onCheckedChange))', () => {
  it('toggles once from a click anywhere, including on its switch', async () => {
    wrapper = mount(MListItem, {
      props: { title: 'Wi-Fi', trailing: 'switch', trailingValue: false, toggleable: true },
      attachTo: document.body,
    })
    const r = wrapper.find('[role="switch"].mli-row')
    expect(r.exists()).toBe(true)
    expect(r.attributes('aria-checked')).toBe('false')
    expect(r.attributes('tabindex')).toBe('0')
    await wrapper.find('p').trigger('click')
    expect(wrapper.emitted('update:trailingValue')).toEqual([[true]])
    // A click on the switch itself (its label forwards one to the input) still toggles once
    await wrapper.find('label').trigger('click')
    expect(wrapper.emitted('update:trailingValue')).toHaveLength(2)
  })

  it('is a checkbox with a trailing checkbox, toggles from Space, and takes the selected colors when on', async () => {
    wrapper = mount(MListItem, { props: { title: 'A', trailing: 'checkbox', trailingValue: true, toggleable: true } })
    const r = wrapper.find('[role="checkbox"].mli-row')
    expect(r.attributes('aria-checked')).toBe('true')
    expect(r.classes()).toContain('bg-secondary-container')
    await r.trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('update:trailingValue')).toEqual([[false]])
    // The built-in control is only an indicator, out of the tab order
    expect(wrapper.find('[data-mli-part]').attributes('inert')).toBeDefined()
  })

  it('a disabled toggleable row does nothing', async () => {
    wrapper = mount(MListItem, { props: { title: 'A', trailing: 'switch', toggleable: true, disabled: true } })
    await wrapper.find('p').trigger('click')
    expect(wrapper.emitted('update:trailingValue')).toBeUndefined()
  })
})

describe('MListItem links', () => {
  it('a `to` without vue-router renders a plain <a href>, not an unresolved <router-link>', () => {
    wrapper = mount(MListItem, { props: { title: 'Home', to: '/home' } })
    expect(wrapper.find('router-link').exists()).toBe(false)
    expect(wrapper.find('a').attributes('href')).toBe('/home')
  })

  it('a `to` with vue-router renders RouterLink', () => {
    const RouterLink = defineComponent({ props: { to: [String, Object] }, setup: (p, { slots }) => () => h('a', { href: String(p.to), 'data-router': '' }, slots.default?.()) })
    wrapper = mount(MListItem, { props: { title: 'Home', to: '/home' }, global: { components: { RouterLink } } })
    expect(wrapper.find('a[data-router]').attributes('href')).toBe('/home')
  })

  it('a disabled link has no destination and an active one is the current page', async () => {
    wrapper = mount(MListItem, { props: { title: 'Home', href: '/home', disabled: true } })
    expect(wrapper.find('a').attributes('href')).toBeUndefined()
    await wrapper.setProps({ disabled: false, active: true })
    expect(wrapper.find('a').attributes('href')).toBe('/home')
    expect(wrapper.find('a').attributes('aria-current')).toBe('page')
  })
})

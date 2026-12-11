// Compose's Modifier.minimumInteractiveComponentSize(): interactive elements under 48dp take 48dp in the layout
// (IconButton, Button, chips, and the standalone Checkbox / RadioButton / Switch), and the bars around them are laid
// out for it. happy-dom has no layout, so these check the classes and variables theme.css turns into the margin.
import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import MIconButton from '../components/MIconButton.vue'
import MButton from '../components/MButton.vue'
import MChip from '../components/MChip.vue'
import MCheckbox from '../components/MCheckbox.vue'
import MRadio from '../components/MRadio.vue'
import MSwitch from '../components/MSwitch.vue'
import MTopAppBar from '../components/MTopAppBar.vue'
import MBottomAppBar from '../components/MBottomAppBar.vue'
import MToolbar from '../components/MToolbar.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const vars = (el: Element) => {
  const s = (el as HTMLElement).style
  return { w: s.getPropertyValue('--m3-mi-w'), h: s.getPropertyValue('--m3-mi-h') }
}
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8')

describe('minimum interactive size', () => {
  it('theme.css turns the variables into a margin up to --m3-min-interactive-size (48px)', () => {
    const css = read('../styles/theme.css')
    expect(css).toMatch(/\.m3-min-interactive\s*\{[^}]*margin-block:[^}]*var\(--m3-min-interactive-size, 48px\)[^}]*margin-inline:/)
    expect(css).toMatch(/\.m3-min-interactive-block\s*\{[^}]*margin-block:/)
  })

  it('MIconButton takes a 48px box around its 40px / 32px container', () => {
    wrapper = mount(MIconButton, { props: { icon: 'menu', label: 'Menu' } })
    expect(wrapper.classes()).toContain('m3-min-interactive')
    expect(vars(wrapper.element)).toEqual({ w: '40px', h: '40px' })
    wrapper.unmount()
    wrapper = mount(MIconButton, { props: { icon: 'menu', label: 'Menu', size: 'xs' } })
    expect(vars(wrapper.element)).toEqual({ w: '32px', h: '32px' })
    wrapper.unmount()
    wrapper = mount(MIconButton, { props: { icon: 'menu', label: 'Menu', width: 'narrow' } })
    expect(vars(wrapper.element)).toEqual({ w: '32px', h: '40px' })
  })

  it('MButton and the typed MChip take 48px of height', () => {
    wrapper = mount(MButton, { props: { size: 'xs' }, slots: { default: 'OK' } })
    expect(wrapper.classes()).toContain('m3-min-interactive-block')
    expect(vars(wrapper.element).h).toBe('32px')
    wrapper.unmount()
    wrapper = mount(MChip, { props: { type: 'assist' }, slots: { default: 'Chip' } })
    expect(wrapper.classes()).toContain('m3-min-interactive-block')
    expect(vars(wrapper.element).h).toBe('32px')
  })

  it('a standalone checkbox / radio / switch takes 48px; with a label the row is the control', () => {
    const box = (w: VueWrapper) => w.find('input').element.parentElement!
    wrapper = mount(MCheckbox, { props: { modelValue: false, ariaLabel: 'x' } })
    expect(box(wrapper).classList).toContain('m3-min-interactive')
    expect(box(wrapper).classList).not.toContain('-m-[11px]')
    wrapper.unmount()
    wrapper = mount(MCheckbox, { props: { modelValue: false, label: 'Accept' } })
    expect(box(wrapper).classList).toContain('-m-[11px]')
    expect(box(wrapper).classList).not.toContain('m3-min-interactive')
    wrapper.unmount()

    wrapper = mount(MRadio, { props: { modelValue: 'a', value: 'a' } })
    expect(box(wrapper).classList).toContain('m3-min-interactive')
    wrapper.unmount()
    wrapper = mount(MRadio, { props: { modelValue: 'a', value: 'a', label: 'A' } })
    expect(box(wrapper).classList).toContain('-m-2.5')
    wrapper.unmount()

    const sw = (w: VueWrapper) => w.find('span.h-12').element
    wrapper = mount(MSwitch, { props: { modelValue: false } })
    expect(sw(wrapper).classList).toContain('m3-min-interactive-block')
    expect(sw(wrapper).classList).not.toContain('-my-2')
    wrapper.unmount()
    wrapper = mount(MSwitch, { props: { modelValue: false, label: 'Wi-Fi' } })
    expect(sw(wrapper).classList).toContain('-my-2')
  })

  it('MTopAppBar: 4px row padding, the title after max(12px, navigation), actions with no gap', () => {
    wrapper = mount(MTopAppBar, {
      props: { title: 'Title', navigationIcon: 'menu' },
      slots: { actions: () => [h(MIconButton, { icon: 'a', label: 'a' }), h(MIconButton, { icon: 'b', label: 'b' })] },
    })
    const row = wrapper.find('h1').element.parentElement!.parentElement!
    expect(row.classList).toContain('px-1')
    expect(wrapper.find('h1').element.parentElement!.classList).toContain('px-1')
    // TopAppBarTitleInset (12dp) without a navigation icon: the row's 4px + an 8px margin
    expect(wrapper.find('h1').element.parentElement!.classList).not.toContain('ms-2')
    const actions = wrapper.findAll('button')[1]!.element.parentElement!
    expect(actions.classList).not.toContain('gap-1')
    wrapper.unmount()
    wrapper = mount(MTopAppBar, { props: { title: 'Title' } })
    expect(wrapper.find('h1').element.parentElement!.classList).toContain('ms-2')
  })

  it('MBottomAppBar: no extra padding folded in for the icon buttons', () => {
    wrapper = mount(MBottomAppBar, { slots: { default: 'A' } })
    expect(wrapper.find('.justify-start').classes()).not.toContain('ps-1')
    wrapper.unmount()
    wrapper = mount(MBottomAppBar, { props: { flexible: true }, slots: { default: 'A' } })
    expect(wrapper.find('.h-16').classes()).toContain('px-4')
    expect(wrapper.find('.h-16').classes()).not.toContain('px-5')
  })

  it('MToolbar: no gap between items (40px between icon buttons with align="fixed")', () => {
    wrapper = mount(MToolbar, { slots: { default: () => h('button', 'a') } })
    expect(wrapper.find('.h-16').classes()).not.toContain('gap-1')
    wrapper.unmount()
    wrapper = mount(MToolbar, { props: { align: 'fixed' }, slots: { default: () => h('button', 'a') } })
    expect(wrapper.find('.h-16').classes()).toContain('gap-8')
  })
})

describe('MToolbar default arrangement', () => {
  it('a docked toolbar spreads its items (FlexibleHorizontalArrangement = SpaceBetween); a floating one centers them', () => {
    wrapper = mount(MToolbar, { slots: { default: () => h('button', 'a') } })
    expect(wrapper.find('.h-16').classes()).toContain('justify-between')
    wrapper.unmount()
    wrapper = mount(MToolbar, { props: { variant: 'floating' }, slots: { default: () => h('button', 'a') } })
    expect(wrapper.find('.min-h-16').classes()).toContain('justify-center')
  })
})

describe('MScrollable thumb', () => {
  it('switches its hover / press color at once (InteractiveScrollbar draws the color with no transition)', () => {
    const style = read('../components/MScrollable.vue').split('<style')[1]!
    const thumb = style.slice(style.indexOf('.m3-scrollable-thumb'))
    expect(thumb.slice(0, thumb.indexOf('}'))).not.toMatch(/^\s*transition\s*:/m)
  })
})

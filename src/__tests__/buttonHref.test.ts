import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MButton from '../components/MButton.vue'
import MIconButton from '../components/MIconButton.vue'

// `href` (+ target/rel): an <a> with the button's look for external links. A web plus: Compose has no links

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined })

describe('MButton href', () => {
  it('renders an <a href> with target and a safe rel for _blank, and no type/disabled', () => {
    w = mount(MButton, { props: { href: 'https://example.com', target: '_blank' }, slots: { default: 'Docs' } })
    const a = w.find('a')
    expect(a.exists()).toBe(true)
    expect(a.attributes('href')).toBe('https://example.com')
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    expect(a.attributes('type')).toBeUndefined()
    expect(a.attributes('disabled')).toBeUndefined()
    expect(a.text()).toBe('Docs')
  })

  it('keeps a given rel', () => {
    w = mount(MButton, { props: { href: '/x', target: '_blank', rel: 'me' } })
    expect(w.find('a').attributes('rel')).toBe('me')
  })

  it('state layer and hover elevation match a link too (not :enabled, which an <a> never is)', () => {
    w = mount(MButton, { props: { href: '/x' } })
    const cls = w.find('a').classes().join(' ')
    expect(cls).toContain('not-disabled:hover:before:opacity-[0.08]')
    expect(cls).toContain('not-disabled:hover:shadow-elevation-1')
    expect(cls).not.toMatch(/(^|\s)enabled:/)
  })

  it('disabled or loading: a disabled button with no href', () => {
    w = mount(MButton, { props: { href: '/x', disabled: true } })
    expect(w.find('a').exists()).toBe(false)
    expect(w.find('button').attributes('disabled')).toBeDefined()
    expect(w.find('button').attributes('href')).toBeUndefined()
    w.unmount()
    w = mount(MButton, { props: { href: '/x', loading: true } })
    expect(w.find('a').exists()).toBe(false)
  })
})

describe('MIconButton href', () => {
  it('renders an <a href> keeping its aria-label', () => {
    w = mount(MIconButton, { props: { icon: 'open_in_new', label: 'Open', href: 'https://example.com', target: '_blank' } })
    const a = w.find('a')
    expect(a.attributes('href')).toBe('https://example.com')
    expect(a.attributes('aria-label')).toBe('Open')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    expect(a.attributes('type')).toBeUndefined()
    expect(a.classes()).toContain('not-disabled:hover:before:opacity-[0.08]')
  })

  it('disabled: a disabled button; a toggle ignores href', () => {
    w = mount(MIconButton, { props: { icon: 'x', href: '/x', disabled: true } })
    expect(w.find('a').exists()).toBe(false)
    expect(w.find('button').attributes('disabled')).toBeDefined()
    w.unmount()
    w = mount(MIconButton, { props: { icon: 'x', href: '/x', checked: false } })
    expect(w.find('a').exists()).toBe(false)
    expect(w.find('button').exists()).toBe(true)
  })

  it('a disabled `to` button renders a disabled button, not a RouterLink that navigates', () => {
    const RouterLink = { name: 'RouterLink', props: ['to'], template: '<a href="#r"><slot /></a>' }
    const opts = { global: { components: { RouterLink } } }
    const b = mount(MButton, { props: { to: '/x', disabled: true }, slots: { default: 'Go' }, ...opts })
    expect(b.element.tagName).toBe('BUTTON')
    expect((b.element as HTMLButtonElement).disabled).toBe(true)
    const i = mount(MIconButton, { props: { to: '/x', disabled: true, icon: 'home', label: 'Home' }, ...opts })
    expect(i.element.tagName).toBe('BUTTON')
    expect((i.element as HTMLButtonElement).disabled).toBe(true)
  })
})

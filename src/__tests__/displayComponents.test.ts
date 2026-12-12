import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MBreadcrumbs from '../components/MBreadcrumbs.vue'
import MResult from '../components/MResult.vue'
import MEmptyState from '../components/MEmptyState.vue'
import MStatCard from '../components/MStatCard.vue'
import MLoadingOverlay from '../components/MLoadingOverlay.vue'
import MPageProgress from '../components/MPageProgress.vue'
import MEmoji from '../components/MEmoji.vue'
import MEmojiButton from '../components/MEmojiButton.vue'
import { usePageProgress } from '../composables/usePageProgress'
import { emojiCategories } from '../data/emojis'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('MBreadcrumbs', () => {
  const items = [{ label: 'Home', icon: 'home' }, { label: 'Locked', disabled: true }, { label: 'Docs' }, { label: 'Page' }]

  it('is a labelled nav with separators between items', () => {
    const w = mount(MBreadcrumbs, { props: { items } })
    expect(w.element.tagName).toBe('NAV')
    expect(w.attributes('aria-label')).toBe('Breadcrumb')
    expect(w.text().match(/chevron_right/g)).toHaveLength(3)
    expect(mount(MBreadcrumbs, { props: { items, separator: 'arrow_forward' } }).text()).toContain('arrow_forward')
  })

  it('earlier enabled items are buttons that emit select; the last and disabled ones are plain text', async () => {
    const w = mount(MBreadcrumbs, { props: { items } })
    const buttons = w.findAll('button')
    expect(buttons.map((b) => b.text().replace('home', ''))).toEqual(['Home', 'Docs'])
    await buttons[1]!.trigger('click')
    expect(w.emitted('select')![0]).toEqual([items[2], 2])
  })
})

describe('MResult', () => {
  it('uses the status default title and description from the locale', () => {
    const w = mount(MResult, { props: { status: 'success' } })
    expect(w.find('h2').text()).toBe('Success')
    expect(w.text()).toContain('check_circle')
    expect(w.find('.bg-success-container').exists()).toBe(true)
  })

  it('HTTP statuses show their code above the icon', () => {
    const w = mount(MResult, { props: { status: '404' } })
    expect(w.find('.text-display-small').text()).toBe('404')
    expect(w.find('h2').text()).toBe('Page not found')
    expect(w.find('p').text()).toContain('does not exist')
    expect(mount(MResult, { props: { status: 'success' } }).find('.text-display-small').exists()).toBe(false)
  })

  it('title and description override the defaults; slots render actions and extra content', () => {
    const w = mount(MResult, {
      props: { status: 'error', title: 'Payment failed', description: 'Try another card' },
      slots: { actions: () => h('button', 'Retry'), default: () => h('small', 'Ref 42') },
    })
    expect(w.find('h2').text()).toBe('Payment failed')
    expect(w.find('p').text()).toBe('Try another card')
    expect(w.find('button').text()).toBe('Retry')
    expect(w.find('small').text()).toBe('Ref 42')
  })
})

describe('MEmptyState', () => {
  it('shows the icon, title and description', () => {
    const w = mount(MEmptyState, { props: { title: 'No mail', description: 'You are all caught up', icon: 'mail' } })
    expect(w.find('h3').text()).toBe('No mail')
    expect(w.find('p').text()).toBe('You are all caught up')
    expect(w.text()).toContain('mail')
    expect(w.find('.h-16').exists()).toBe(true)
  })

  it('defaults to the inbox icon, without a description paragraph', () => {
    const w = mount(MEmptyState, { props: { title: 'Empty' } })
    expect(w.text()).toContain('inbox')
    expect(w.find('p').exists()).toBe(false)
  })

  it('compact shrinks it and the actions slot renders below', () => {
    const w = mount(MEmptyState, { props: { title: 'Empty', compact: true }, slots: { actions: () => h('button', 'Add') } })
    expect(w.find('.h-12').exists()).toBe(true)
    expect(w.find('h3').classes()).toContain('text-title-small')
    expect(w.find('button').text()).toBe('Add')
  })
})

describe('MStatCard', () => {
  it('shows the title, value and icon in the chosen color', () => {
    const w = mount(MStatCard, { props: { title: 'Revenue', value: '$12k', icon: 'payments', color: 'tertiary' } })
    expect(w.text()).toContain('Revenue')
    expect(w.text()).toContain('$12k')
    expect(w.find('.bg-tertiary-container').text()).toBe('payments')
  })

  it('a positive trend is green and up with a plus sign', () => {
    const w = mount(MStatCard, { props: { title: 'T', value: 1, trend: 12.5, trendLabel: 'vs last month' } })
    const trend = w.find('.text-success')
    expect(trend.text().replace(/\s+/g, '')).toBe('trending_up+12.5%')
    expect(w.text()).toContain('vs last month')
  })

  it('a negative trend is red and down, zero is flat', () => {
    expect(mount(MStatCard, { props: { title: 'T', value: 1, trend: -3 } }).find('.text-error').text().replace(/\s+/g, '')).toBe('trending_down-3%')
    expect(mount(MStatCard, { props: { title: 'T', value: 1, trend: 0 } }).text()).toContain('trending_flat')
  })

  it('loading shows a skeleton instead of the value', () => {
    const w = mount(MStatCard, { props: { title: 'T', value: 'hidden', loading: true } })
    expect(w.text()).not.toContain('hidden')
    expect(w.find('.animate-pulse').exists()).toBe(true)
  })

  it('without trend, label or footer there is no footer row', () => {
    const w = mount(MStatCard, { props: { title: 'T', value: 1 } })
    expect(w.element.children).toHaveLength(1)
    const f = mount(MStatCard, { props: { title: 'T', value: 1 }, slots: { footer: () => h('a', 'Details') } })
    expect(f.find('a').text()).toBe('Details')
  })
})

describe('MLoadingOverlay', () => {
  it('layers the spinner and text over its #content slot while visible', async () => {
    const w = mount(MLoadingOverlay, { props: { visible: true, text: 'Saving…' }, slots: { content: () => h('form', 'Form') } })
    expect(w.find('form').exists()).toBe(true)
    expect(w.find('.absolute.inset-0').text()).toContain('Saving…')
    await w.setProps({ visible: false })
    expect(w.find('.absolute.inset-0').exists()).toBe(false)
    expect(w.find('form').exists()).toBe(true)
  })

  it('opaque uses a solid surface', () => {
    const w = mount(MLoadingOverlay, { props: { visible: true, opaque: true } })
    expect(w.find('.absolute.inset-0').classes()).toContain('bg-surface')
  })

  it('fullscreen teleports a fixed layer to the body', () => {
    const w = mount(MLoadingOverlay, { props: { visible: true, fullscreen: true, text: 'Loading app' }, attachTo: document.body })
    const layer = document.body.querySelector('.fixed.inset-0')
    expect(layer).not.toBeNull()
    expect(layer!.textContent).toContain('Loading app')
    w.unmount()
  })
})

describe('MPageProgress', () => {
  it('is a hidden progressbar until started, then follows usePageProgress', async () => {
    vi.useFakeTimers()
    const w = mount(MPageProgress, { props: { auto: false, thickness: 4, color: 'tertiary' } })
    const bar = w.find('[role="progressbar"]')
    expect(bar.classes()).toContain('opacity-0')
    expect((bar.element as HTMLElement).style.height).toBe('4px')
    expect(bar.find('div').classes()).toContain('bg-tertiary')

    const p = usePageProgress()
    p.set(40)
    await nextTick()
    expect(bar.classes()).toContain('opacity-100')
    expect(bar.attributes('aria-valuenow')).toBe('40')
    expect((bar.find('div').element as HTMLElement).style.width).toBe('40%')

    p.done()
    await nextTick()
    expect((bar.find('div').element as HTMLElement).style.width).toBe('100%')
    vi.advanceTimersByTime(250)
    await nextTick()
    expect(bar.classes()).toContain('opacity-0')
  })

  it('pins to the bottom edge when asked', () => {
    expect(mount(MPageProgress, { props: { auto: false, position: 'bottom' } }).classes()).toContain('bottom-0')
  })

  it('wires itself to a vue-router found on the app, and unhooks on unmount', async () => {
    vi.useFakeTimers()
    const hooks: Record<string, () => void> = {}
    const off = vi.fn()
    const router = {
      beforeEach: (fn: () => void) => ((hooks.before = fn), off),
      afterEach: (fn: () => void) => ((hooks.after = fn), off),
      onError: (fn: () => void) => ((hooks.error = fn), off),
    }
    const w = mount(MPageProgress, { global: { config: { globalProperties: { $router: router } } } })
    hooks.before!()
    await nextTick()
    expect(w.find('[role="progressbar"]').classes()).toContain('opacity-100')
    hooks.after!()
    vi.advanceTimersByTime(250)
    await nextTick()
    expect(w.find('[role="progressbar"]').classes()).toContain('opacity-0')
    w.unmount()
    expect(off).toHaveBeenCalledTimes(3)
  })
})

describe('MEmoji', () => {
  it('sizes the emoji and stays decorative without a label', () => {
    const w = mount(MEmoji, { props: { emoji: '🎉', size: 32 } })
    expect(w.text()).toBe('🎉')
    expect((w.element as HTMLElement).style.fontSize).toBe('32px')
    expect(w.attributes('role')).toBeUndefined()
  })

  it('with a label it is an image', () => {
    const w = mount(MEmoji, { props: { emoji: '🎉', label: 'Party' } })
    expect(w.attributes('role')).toBe('img')
    expect(w.attributes('aria-label')).toBe('Party')
  })
})

describe('MEmojiButton', () => {
  it('emits the shown emoji on click, labelled by default', async () => {
    const w = mount(MEmojiButton, { props: { emoji: '🙂', size: 20 } })
    expect(w.attributes('aria-label')).toBe('Emoji 🙂')
    expect((w.element as HTMLElement).style.width).toBe('32px')
    await w.trigger('click')
    expect(w.emitted('click')![0]).toEqual(['🙂'])
  })

  it('hover cycles to a random emoji from the category, and a click emits that one', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const animals = emojiCategories.find((c) => c.id === 'animals')!.emojis
    const w = mount(MEmojiButton, { props: { category: 'animals' } })
    await w.trigger('mouseenter')
    expect(w.text()).toBe(animals[0])
    await w.trigger('click')
    expect(w.emitted('click')![0]).toEqual([animals[0]])
  })

  it('shows a new emoji prop', async () => {
    const w = mount(MEmojiButton, { props: { emoji: '🙂', randomOnHover: false } })
    await w.setProps({ emoji: '🚀' })
    expect(w.text()).toBe('🚀')
    await w.trigger('click')
    expect(w.emitted('click')![0]).toEqual(['🚀'])
  })

  it('randomOnHover false keeps the emoji; disabled ignores hover and click', async () => {
    const still = mount(MEmojiButton, { props: { emoji: '🙂', randomOnHover: false } })
    await still.trigger('mouseenter')
    expect(still.text()).toBe('🙂')

    const off = mount(MEmojiButton, { props: { emoji: '🙂', disabled: true, label: 'React' } })
    expect(off.attributes('aria-label')).toBe('React')
    expect(off.attributes('disabled')).toBeDefined()
    await off.trigger('mouseenter')
    expect(off.text()).toBe('🙂')
  })
})

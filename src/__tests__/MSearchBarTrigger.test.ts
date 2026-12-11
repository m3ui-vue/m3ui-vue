import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MSearchBar from '../components/MSearchBar.vue'

// `trigger`: the collapsed bar only opens the app's own search UI (a plus, Compose's SearchBar has no such mode)

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

describe('MSearchBar trigger', () => {
  it('is a button that emits click and never expands or takes typing', async () => {
    w = mount(MSearchBar, { props: { trigger: true, placeholder: 'Search components' }, attachTo: document.body })
    expect(w.find('input').exists()).toBe(false)
    const btn = w.find('button[data-search-trigger]')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('type')).toBe('button')
    expect(btn.attributes('aria-label')).toBe('Search components')
    expect(w.text()).toContain('Search components')
    await btn.trigger('click')
    await nextTick()
    expect(w.emitted('click')).toHaveLength(1)
    expect(w.emitted('update:expanded')).toBeUndefined()
    expect(document.body.querySelector('[data-search-view]')).toBeNull()
  })

  it('keeps the pill look, with a state layer and a keyboard-only focus ring', () => {
    w = mount(MSearchBar, { props: { trigger: true } })
    const pill = w.find('.rounded-full.h-14')
    expect(pill.classes()).toContain('bg-surface-container-high')
    // A mouse click doesn't ring the pill: the ring is the button's focus-visible one
    expect(pill.classes()).not.toContain('focus-within:outline')
    expect(w.find('button[data-search-trigger]').classes()).toContain('focus-visible:outline-2')
    expect(w.find('button[data-search-trigger] span').classes()).toContain('group-hover:opacity-8')
  })

  it('shows the query instead of the placeholder, and its trailing slot stays clickable above the button', () => {
    w = mount(MSearchBar, {
      props: { trigger: true, modelValue: 'slider' },
      slots: { trailing: () => h('button', { class: 'avatar' }, 'A') },
    })
    expect(w.text()).toContain('slider')
    expect(w.find('button[data-search-trigger]').attributes('aria-label')).toBe('slider')
    expect(w.find('.avatar').element.parentElement!.classList.contains('relative')).toBe(true)
    // No clear button in trigger mode
    expect(w.findAll('button')).toHaveLength(2)
  })

  it('disabled: the button is disabled', () => {
    w = mount(MSearchBar, { props: { trigger: true, disabled: true } })
    expect(w.find('button[data-search-trigger]').attributes('disabled')).toBeDefined()
  })

  it('without trigger the bar is still a search input that expands on focus', async () => {
    w = mount(MSearchBar, { props: {}, attachTo: document.body })
    expect(w.find('button[data-search-trigger]').exists()).toBe(false)
    await w.find('input').trigger('focus')
    expect(w.emitted('update:expanded')?.[0]).toEqual([true])
  })
})

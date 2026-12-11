import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MBadge from '../components/MBadge.vue'

// The badge itself: the absolutely positioned span next to the slot
const badge = (w: ReturnType<typeof mount>) => w.find('span.absolute')

// Badge.kt: Badge(content) shows any short content in the 16dp large badge (BadgeTokens.LargeSize), with 4dp of
// side padding (BadgeWithContentHorizontalPadding)
describe('MBadge content', () => {
  it('shows short text in a large badge', () => {
    const w = mount(MBadge, { props: { text: 'New' }, slots: { default: '<i>icon</i>' } })
    expect(badge(w).text()).toBe('New')
    expect(badge(w).classes()).toEqual(expect.arrayContaining(['h-4', 'min-w-4', 'px-1']))
  })

  it('shows a one-character text too, such as "!"', () => {
    const w = mount(MBadge, { props: { text: '!' } })
    expect(badge(w).text()).toBe('!')
  })

  it('takes custom content from the #content slot', () => {
    const w = mount(MBadge, { slots: { content: '<b class="custom">★</b>' } })
    expect(badge(w).find('.custom').exists()).toBe(true)
    expect(badge(w).classes()).toContain('h-4')
  })

  it('still hides a zero count and shows a dot', () => {
    expect(badge(mount(MBadge, { props: { count: 0 } })).exists()).toBe(false)
    const dot = badge(mount(MBadge, { props: { dot: true, text: 'New' } }))
    expect(dot.classes()).toContain('h-1.5')
    expect(dot.text()).toBe('')
  })

  // Badge.kt: defaultMinSize(16dp) + padding(horizontal = 4dp) for any content, one digit included
  it('gives a count of one or two digits the 16px minimum and 4px side padding too', () => {
    for (const count of [5, 12]) {
      const cls = badge(mount(MBadge, { props: { count } })).classes()
      expect(cls).toEqual(expect.arrayContaining(['h-4', 'min-w-4', 'px-1']))
      expect(cls).not.toContain('w-4')
    }
  })
})

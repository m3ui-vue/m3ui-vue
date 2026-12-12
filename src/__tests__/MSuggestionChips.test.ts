import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MSuggestionChips from '../components/MSuggestionChips.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('MSuggestionChips', () => {
  it('emits the chosen prompt', async () => {
    const w = mount(MSuggestionChips, { props: { suggestions: ['Plan a trip', { label: 'Code', value: 'Write code', icon: 'code' }] } })
    expect(w.attributes('role')).toBe('group')
    const chips = w.findAll('button')
    expect(chips).toHaveLength(2)
    await chips[1]!.trigger('click')
    expect(w.emitted('select')![0]![0]).toBe('Write code')
  })

  it('wraps or scrolls', () => {
    expect(mount(MSuggestionChips, { props: { suggestions: ['a'] } }).classes()).toContain('m3-suggestion-chips--scroll')
    expect(mount(MSuggestionChips, { props: { suggestions: ['a'], layout: 'wrap' } }).classes()).toContain('m3-suggestion-chips--wrap')
  })
})

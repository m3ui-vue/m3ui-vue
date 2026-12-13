import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTokenMeter from '../components/MTokenMeter.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

const segments = [
  { key: 'system', tokens: 2_000 },
  { key: 'history', tokens: 40_000 },
  { key: 'attachments', tokens: 18_000 },
  { key: 'output', tokens: 8_000 },
]

describe('MTokenMeter', () => {
  it('shows used of limit with a legend of the built-in segments', () => {
    const w = mount(MTokenMeter, { props: { limit: 200_000, segments } })
    expect(w.text()).toContain('68K of 200K tokens')
    expect(w.text()).toContain('System')
    expect(w.text()).toContain('Attachments')
    expect(w.text()).toContain('132K left')
    expect(w.attributes('data-state')).toBe('ok')
  })

  it('warns near the limit and says how far over it is', async () => {
    const w = mount(MTokenMeter, { props: { limit: 10_000, used: 8_500 } })
    expect(w.attributes('data-state')).toBe('warn')
    expect(w.text()).toContain('Near the context limit')
    await w.setProps({ used: 12_000 })
    expect(w.attributes('data-state')).toBe('over')
    expect(w.text()).toContain('2K over the limit')
  })

  it('formats numbers for the locale', () => {
    const w = mount(MTokenMeter, { props: { limit: 1_000_000, used: 250_000, locale: 'de' } })
    expect(w.text()).toMatch(/250\.000 of 1\sMio\./)
  })

  it('ring: shows the percentage and opens the breakdown on tap', async () => {
    const w = mount(MTokenMeter, { props: { limit: 100_000, segments, variant: 'ring' }, attachTo: document.body })
    const btn = w.find('button')
    expect(btn.text()).toContain('68%')
    expect(btn.attributes('aria-label')).toContain('68K of 100K tokens')
    await btn.trigger('click')
    await nextTick()
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain('History')
    w.unmount()
  })
})

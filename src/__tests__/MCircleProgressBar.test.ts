import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MCircleProgressBar from '../components/MCircleProgressBar.vue'

describe('MCircleProgressBar label', () => {
  it('names the progress bar with label, shown or (hideLabel) not', () => {
    const w = mount(MCircleProgressBar, { props: { value: 60, label: 'Humidity' } })
    expect(w.find('[role=progressbar]').attributes('aria-label')).toBe('Humidity')
    expect(w.text()).toContain('Humidity')
    const h = mount(MCircleProgressBar, { props: { value: 60, label: 'Humidity', hideLabel: true } })
    expect(h.find('[role=progressbar]').attributes('aria-label')).toBe('Humidity')
    expect(h.text()).not.toContain('Humidity')
  })
})

import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MIconButton from '../components/MIconButton.vue'

const cls = (props: Record<string, unknown>) =>
  mount(MIconButton, { props: { icon: 'add', label: 'Add', variant: 'outlined', ...props } }).classes()

describe('MIconButton vibrant and uniform', () => {
  it('keeps the content-colored outline by default', () => {
    expect(cls({})).toContain('border-current')
    expect(cls({ checked: false })).toContain('border-current')
  })

  it('vibrant draws the outline in outline-variant (OutlinedIconButtonTokens.OutlineColor)', () => {
    const c = cls({ vibrant: true })
    expect(c).toContain('border-outline-variant')
    expect(c).not.toContain('border-current')
    expect(cls({ vibrant: true, checked: false })).toContain('border-outline-variant')
    // A checked outlined toggle has no border (outlinedIconToggleButtonVibrantBorder returns null)
    expect(cls({ vibrant: true, checked: true })).not.toContain('border')
  })

  it("accepts Compose's 'uniform' width option as the square default", () => {
    const s = mount(MIconButton, { props: { icon: 'add', size: 'md', width: 'uniform' } }).attributes('style') ?? ''
    expect(s).toContain('width: 56px')
  })
})

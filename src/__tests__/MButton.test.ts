import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MButton from '../components/MButton.vue'

const style = (props: Record<string, unknown>) => (mount(MButton, { props, slots: { default: 'Go' } }).element as HTMLElement).style

describe('MButton contentColor', () => {
  it('colors the label with a role or a CSS color', () => {
    expect(style({ variant: 'text', contentColor: 'on-surface' }).color).toBe('var(--color-on-surface)')
    expect(style({ color: '#fff', contentColor: '#000' }).color).toBe('#000')
  })

  it('keeps a custom color\'s variables alongside it', () => {
    const s = style({ color: '#fff', contentColor: '#000' })
    expect(s.getPropertyValue('--color-primary')).toBe('#fff')
  })

  it('leaves disabled and loading buttons their own colors', () => {
    expect(style({ contentColor: '#000', disabled: true }).color).toBe('')
    expect(style({ contentColor: '#000', loading: true }).color).toBe('')
  })
})

describe('MButton named colors', () => {
  const cls = (props: Record<string, unknown>) => mount(MButton, { props, slots: { default: 'Go' } }).classes()

  it('paints every variant with a secondary or tertiary role', () => {
    expect(cls({ color: 'secondary' })).toEqual(expect.arrayContaining(['bg-secondary', 'text-on-secondary']))
    expect(cls({ color: 'tertiary', variant: 'tonal' })).toEqual(expect.arrayContaining(['bg-tertiary-container', 'text-on-tertiary-container']))
    expect(cls({ color: 'secondary', variant: 'tonal' })).toContain('bg-secondary-container')
    expect(cls({ color: 'tertiary', variant: 'outlined' })).toEqual(expect.arrayContaining(['border-outline-variant', 'text-tertiary']))
    expect(cls({ color: 'secondary', variant: 'text' })).toContain('text-secondary')
    expect(cls({ color: 'tertiary', variant: 'elevated' })).toEqual(expect.arrayContaining(['bg-surface-container-low', 'text-tertiary']))
  })

  it('treats roles as roles, not CSS colors (no inline overrides)', () => {
    expect(style({ color: 'tertiary' }).getPropertyValue('--color-primary')).toBe('')
  })

  it('keeps the default and error looks', () => {
    expect(cls({ variant: 'tonal' })).toContain('bg-secondary-container')
    expect(cls({ color: 'error', variant: 'tonal' })).toContain('bg-error-container')
    expect(cls({ color: 'error', variant: 'outlined' })).toContain('border-error')
  })

  it('draws a CSS color through primary classes and inline vars', () => {
    expect(cls({ color: '#e91e63' })).toContain('bg-primary')
    expect(style({ color: '#e91e63' }).getPropertyValue('--color-primary')).toBe('#e91e63')
  })
})

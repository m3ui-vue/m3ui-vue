import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MCard from '../components/MCard.vue'

const card = (props: Record<string, unknown>) => mount(MCard, { props, slots: { default: 'Body' } })

describe('MCard shape', () => {
  it('defaults to the spec medium corners (CardTokens.ContainerShape, 12dp)', () => {
    expect(card({}).classes()).toContain('rounded-md')
  })

  it('takes the M3 shape scale names', () => {
    expect(card({ shape: 'large' }).classes()).toContain('rounded-lg')
    expect(card({ shape: 'extra-large-increased' }).classes()).toContain('rounded-xl-increased')
    expect(card({ shape: 'extra-extra-large' }).classes()).toContain('rounded-xxl')
    expect(card({ shape: 'large' }).classes()).not.toContain('rounded-md')
  })

  it('takes any CSS radius', () => {
    const w = card({ shape: '24px' })
    expect((w.element as HTMLElement).style.borderRadius).toBe('24px')
    expect(w.classes().some((c) => c.startsWith('rounded-'))).toBe(false)
  })
})

describe('MCard colors', () => {
  it('containerColor: a role, with its content role', () => {
    const s = (card({ containerColor: 'primary-container' }).element as HTMLElement).style
    expect(s.backgroundColor).toBe('var(--color-primary-container)')
    expect(s.color).toBe('var(--color-on-primary-container)')
    expect(s.getPropertyValue('--field-bg')).toBe('var(--color-primary-container)')
  })

  it('contentColor and CSS colors', () => {
    const s = (card({ containerColor: '#123456', contentColor: 'white' }).element as HTMLElement).style
    expect(s.backgroundColor).toBe('#123456')
    expect(s.color).toBe('white')
  })

  it('a disabled card keeps the spec colors', () => {
    const s = (card({ containerColor: 'primary-container', disabled: true }).element as HTMLElement).style
    expect(s.backgroundColor).toBe('')
  })
})

import { describe, it, expect } from 'vitest'
import { fieldBoxClasses } from '../composables/_fieldLayout'

// The M3 text-field box shared by the fields (FilledTextFieldTokens / OutlinedTextFieldTokens)
const has = (classes: string, ...want: string[]) => {
  const set = new Set(classes.split(' '))
  for (const w of want) expect(set, `${w} in "${classes}"`).toContain(w)
}
const lacks = (classes: string, ...not: string[]) => {
  const set = new Set(classes.split(' '))
  for (const n of not) expect(set, `${n} not in "${classes}"`).not.toContain(n)
}

describe('fieldBoxClasses', () => {
  it('outlined: 1dp outline, onSurface on hover, 2dp primary focused, 12% onSurface disabled', () => {
    const base = { variant: 'outlined' as const, disabled: false, error: false }
    has(fieldBoxClasses({ ...base, active: false }), 'rounded-xs', 'border', 'bg-transparent', 'border-outline', 'hover:border-on-surface')
    has(fieldBoxClasses({ ...base, active: true }), 'border', 'border-primary', 'shadow-[inset_0_0_0_1px_var(--color-primary)]')
    has(fieldBoxClasses({ ...base, error: true, active: false }), 'border-error')
    has(fieldBoxClasses({ ...base, error: true, active: true }), 'border-error', 'shadow-[inset_0_0_0_1px_var(--color-error)]')
    const off = fieldBoxClasses({ ...base, disabled: true, active: true })
    has(off, 'border-on-surface/12')
    lacks(off, 'border-2', 'hover:border-on-surface', 'border-primary', 'shadow-[inset_0_0_0_1px_var(--color-primary)]')
  })

  it('filled: bottom indicator on surfaceContainerHighest, 38% indicator and a 4% container disabled', () => {
    const base = { variant: 'filled' as const, disabled: false, error: false }
    has(fieldBoxClasses({ ...base, active: false }), 'rounded-t-xs', 'border-b', 'bg-surface-container-highest', 'border-b-on-surface-variant', 'hover:border-b-on-surface')
    has(fieldBoxClasses({ ...base, active: true }), 'border-b', 'border-b-primary', 'shadow-[inset_0_-1px_0_0_var(--color-primary)]')
    has(fieldBoxClasses({ ...base, error: true, active: true }), 'border-b-error', 'shadow-[inset_0_-1px_0_0_var(--color-error)]')
    const off = fieldBoxClasses({ ...base, disabled: true, active: false })
    has(off, 'border-b-on-surface/38')
    expect(off).toContain('color-mix(in_srgb,var(--color-on-surface)_4%')
    lacks(off, 'bg-surface-container-highest', 'hover:border-b-on-surface')
  })

  it('leaves focus to CSS on a native input, a box around one or a button', () => {
    has(fieldBoxClasses({ variant: 'outlined', disabled: false, error: false, active: 'focus' }), 'focus:border-primary', 'focus:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'disabled:border-on-surface/12')
    has(fieldBoxClasses({ variant: 'filled', disabled: true, error: false, active: 'focus' }), 'focus:shadow-[inset_0_-1px_0_0_var(--color-primary)]', 'disabled:border-b-on-surface/38')
    has(fieldBoxClasses({ variant: 'filled', disabled: false, error: true, active: 'focus-within' }), 'border-b-error', 'focus-within:shadow-[inset_0_-1px_0_0_var(--color-error)]', 'focus-within:border-b-error')
    has(fieldBoxClasses({ variant: 'outlined', disabled: false, error: false, active: 'focus-visible' }), 'focus-visible:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'focus-visible:border-primary')
    // Outside a native input the component's own disabled wins: no CSS focus look
    lacks(fieldBoxClasses({ variant: 'outlined', disabled: true, error: false, active: 'focus-within' }), 'focus-within:border-primary')
  })
})

describe('error hover (ErrorHoverOutlineColor / ErrorHoverActiveIndicatorColor: onErrorContainer)', async () => {
  const { fieldBoxClasses: box, fieldLabelColor } = await import('../composables/_fieldLayout')
  it('the box', () => {
    expect(box({ variant: 'outlined', disabled: false, error: true, active: false })).toContain('hover:border-on-error-container')
    expect(box({ variant: 'filled', disabled: false, error: true, active: 'focus' })).toContain('hover:border-b-on-error-container')
    // focused by keyboard, an error box keeps its error color over the hover one
    expect(box({ variant: 'outlined', disabled: false, error: true, active: 'focus-visible' })).toContain('focus-visible:border-error')
    expect(box({ variant: 'outlined', disabled: false, error: true, active: true })).not.toContain('hover:')
  })
  it('the label (ErrorHoverLabelColor; HoverLabelColor onSurface outlined, onSurfaceVariant filled)', () => {
    expect(fieldLabelColor({ variant: 'filled', disabled: false, error: true, active: false })).toBe('text-error group-hover/field:text-on-error-container')
    expect(fieldLabelColor({ variant: 'outlined', disabled: false, error: false, active: false })).toContain('group-hover/field:text-on-surface')
    expect(fieldLabelColor({ variant: 'filled', disabled: false, error: false, active: false })).toBe('text-on-surface-variant')
    expect(fieldLabelColor({ variant: 'outlined', disabled: false, error: true, active: true })).toBe('text-error')
    expect(fieldLabelColor({ variant: 'outlined', disabled: true, error: true, active: false })).toBe('text-on-surface/38')
    expect(fieldLabelColor({ variant: 'outlined', disabled: false, error: true, active: 'peer' })).toContain('peer-hover:text-on-error-container')
    expect(fieldLabelColor({ variant: 'outlined', disabled: false, error: true, active: 'focus-within' })).toContain('[.group:hover:not(:focus-within)_&]:text-on-error-container')
  })
})

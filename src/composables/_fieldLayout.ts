import type { Directive } from 'vue'

/**
 * Shared layout of the M3 text-field shell (internal, not exported from the package).
 *
 * Every field draws the same pieces: a 56px box, a label that floats from the middle of the box to its top
 * edge (filled) or onto the border (outlined), an optional leading icon and trailing buttons. The rules that
 * keep long content from running over those pieces live here, so a new field gets them by reusing this:
 *
 * - The label is inset from the end by as much as the box's own end padding (`right`), so it never runs
 *   under a trailing button, floated (filled) or not. Floated on an outlined border, it shrinks to its own
 *   text but stops 12px before the far corner, whatever its left offset (a leading icon moves it to 44px).
 * - A value shown as text in a fixed-height box (`FIELD_VALUE`) stays on one line and ends in "…", and
 *   `vOverflowTitle` puts the whole of it in a tooltip only when it's cut. Screen readers get the full text
 *   either way: the ellipsis is only visual.
 */

export type FieldVariant = 'filled' | 'outlined'

/**
 * The layout a field's label and padding follow: its variant's, except a tonal (expressive) outlined field, whose
 * label sits inside the box like a filled one's (Compose's ExpressiveOutlinedTextField: `tonalColors()` with
 * `TextFieldLabelPosition.Inside`) instead of on the border
 */
export function fieldLayoutVariant(variant: FieldVariant | undefined, tonal?: boolean): FieldVariant {
  return tonal ? 'filled' : variant ?? 'filled'
}

/**
 * End inset of the label (right in LTR, left in RTL), which must equal the field's end padding: `end-4` with nothing trailing,
 * `end-10` with a dropdown arrow, `end-12` with one trailing button, `end-16` with a clear button and
 * an arrow, `end-24` with two 32px buttons (MNumberField's stepper).
 */
export type FieldEndInset = 'end-4' | 'end-10' | 'end-12' | 'end-16' | 'end-24'

/** Padding matching each inset, for the box itself */
export const FIELD_PADDING_END: Record<FieldEndInset, string> = {
  'end-4': 'pe-4',
  'end-10': 'pe-10',
  'end-12': 'pe-12',
  'end-16': 'pe-16',
  'end-24': 'pe-24',
}

/** One line, cut with "…", allowed to shrink inside its flex row */
export const FIELD_VALUE = 'block min-w-0 flex-1 truncate'

export interface FieldLabelOptions {
  variant: FieldVariant
  /** There is a leading icon (the label starts after it) */
  leading?: boolean
  right: FieldEndInset
  /**
   * `true`/`false` when the component knows whether the label floats; `'peer'` to float it with CSS from
   * the preceding `.peer` input (focused, or its `placeholder=" "` not shown because it has a value)
   */
  floated: boolean | 'peer'
  /** Color classes (they depend on each component's notion of focus / error / disabled) */
  color: string
  /** A shorter box (MTextField's `density`): a floated filled label sits higher. Default 56px */
  density?: 'default' | 'comfortable' | 'compact'
}

export function fieldLabelClasses(o: FieldLabelOptions): string {
  const outlined = o.variant === 'outlined'
  const left = o.leading ? (outlined ? 'start-11' : 'start-12') : outlined ? 'start-3' : 'start-4'
  const base = ['pointer-events-none absolute truncate transition-all duration-200', left, o.right]
  const rest = outlined ? 'top-1/2 -translate-y-1/2 text-body-large' : 'top-[53%] -translate-y-1/2 text-body-large'

  if (o.floated === 'peer') {
    // Literal class names (Tailwind only sees complete strings)
    const floatedPeer = outlined
      ? o.leading
        ? 'peer-focus:-top-2.5 peer-focus:translate-y-0 peer-focus:text-label-small peer-focus:end-auto peer-focus:max-w-[calc(100%-3.5rem)] peer-focus:bg-[var(--field-bg)] peer-focus:px-1 ' +
          'peer-[&:not(:placeholder-shown)]:-top-2.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small peer-[&:not(:placeholder-shown)]:end-auto peer-[&:not(:placeholder-shown)]:max-w-[calc(100%-3.5rem)] peer-[&:not(:placeholder-shown)]:bg-[var(--field-bg)] peer-[&:not(:placeholder-shown)]:px-1'
        : 'peer-focus:-top-2.5 peer-focus:translate-y-0 peer-focus:text-label-small peer-focus:end-auto peer-focus:max-w-[calc(100%-1.5rem)] peer-focus:bg-[var(--field-bg)] peer-focus:px-1 ' +
          'peer-[&:not(:placeholder-shown)]:-top-2.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small peer-[&:not(:placeholder-shown)]:end-auto peer-[&:not(:placeholder-shown)]:max-w-[calc(100%-1.5rem)] peer-[&:not(:placeholder-shown)]:bg-[var(--field-bg)] peer-[&:not(:placeholder-shown)]:px-1'
      : o.density === 'compact'
        ? 'peer-focus:top-0.5 peer-focus:translate-y-0 peer-focus:text-label-small ' +
          'peer-[&:not(:placeholder-shown)]:top-0.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
        : o.density === 'comfortable'
          ? 'peer-focus:top-1 peer-focus:translate-y-0 peer-focus:text-label-small ' +
            'peer-[&:not(:placeholder-shown)]:top-1 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
          : 'peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-label-small ' +
            'peer-[&:not(:placeholder-shown)]:top-2 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
    return [...base, rest, floatedPeer, o.color].join(' ')
  }

  const floated = outlined
    ? `-top-2.5 translate-y-0 text-label-small bg-[var(--field-bg)] px-1 end-auto ${o.leading ? 'max-w-[calc(100%-3.5rem)]' : 'max-w-[calc(100%-1.5rem)]'}`
    : `${o.density === 'compact' ? 'top-0.5' : o.density === 'comfortable' ? 'top-1' : 'top-2'} translate-y-0 text-label-small`
  return [...base, o.floated ? floated : rest, o.color].join(' ')
}

/**
 * How the label knows the field is focused: `true`/`false` from the component, `'peer'` when it's the sibling
 * after a native input (`peer-focus`, `peer-hover`, `peer-disabled`), `'focus-within'` inside a `group` that
 * holds the input. With `true`/`false`, hover comes from a `group/field` on the element around box and label
 */
export type FieldLabelActive = boolean | 'peer' | 'focus-within'

/**
 * The label's color by state, from `FilledTextFieldTokens`/`OutlinedTextFieldTokens`: `onSurfaceVariant`, `primary`
 * focused, `error` in error, 38% `onSurface` disabled; on hover (not while focused) `onErrorContainer` in error
 * (`ErrorHoverLabelColor`) and, outlined, `onSurface` (`HoverLabelColor`; filled keeps `onSurfaceVariant`).
 * Compose has no hover on Android: these come from the tokens, as Material Web uses them.
 */
export function fieldLabelColor(o: { variant?: FieldVariant; disabled: boolean; error: boolean; active: FieldLabelActive; tonal?: boolean }): string {
  // Tonal (expressive, TextFieldDefaults.tonalColors()): onSurfaceVariant focused or not, error in error, 38% disabled
  if (o.tonal) {
    if (o.active === 'peer') return o.error ? 'text-error peer-disabled:text-on-surface-variant/38' : 'text-on-surface-variant peer-disabled:text-on-surface-variant/38'
    if (o.disabled) return 'text-on-surface-variant/38'
    return o.error ? 'text-error' : 'text-on-surface-variant'
  }
  const outlined = o.variant === 'outlined'
  if (o.active === 'peer') {
    // peer-focus and peer-disabled come after peer-hover in Tailwind's variant order: they win when both apply
    return o.error
      ? 'text-error peer-hover:text-on-error-container peer-focus:text-error peer-disabled:text-on-surface/38'
      : outlined
        ? 'text-on-surface-variant peer-hover:text-on-surface peer-focus:text-primary peer-disabled:text-on-surface/38'
        : 'text-on-surface-variant peer-focus:text-primary peer-disabled:text-on-surface/38'
  }
  if (o.disabled) return 'text-on-surface/38'
  if (o.active === 'focus-within') {
    // focus-within comes before hover in the variant order, so the hover is written to skip a focused group
    return o.error
      ? 'text-error [.group:hover:not(:focus-within)_&]:text-on-error-container'
      : outlined
        ? 'text-on-surface-variant group-focus-within:text-primary [.group:hover:not(:focus-within)_&]:text-on-surface'
        : 'text-on-surface-variant group-focus-within:text-primary'
  }
  if (o.active) return o.error ? 'text-error' : 'text-primary'
  return o.error
    ? 'text-error group-hover/field:text-on-error-container'
    : outlined
      ? 'text-on-surface-variant group-hover/field:text-on-surface'
      : 'text-on-surface-variant'
}

/**
 * How the field's box knows it's focused: `true`/`false` when the component tracks it (an open list, a focused
 * trigger), or the CSS state that decides it on the box itself: `focus` (a native input or textarea, whose
 * `disabled` then also comes from CSS), `focus-within` (a box around the input), `focus-visible` (a button
 * trigger, keyboard focus only)
 */
export type FieldActive = boolean | 'focus' | 'focus-within' | 'focus-visible'

export interface FieldBoxOptions {
  variant: FieldVariant
  disabled: boolean
  error: boolean
  active: FieldActive
  /** The expressive look: `roundedShape` and `tonalColors()` */
  tonal?: boolean
}

const DISABLED_FILLED_BG = 'bg-[color-mix(in_srgb,var(--color-on-surface)_4%,var(--color-surface-container-highest))]'
const DISABLED_FILLED_BG_CSS = 'disabled:bg-[color-mix(in_srgb,var(--color-on-surface)_4%,var(--color-surface-container-highest))]'

// Literal class names, per CSS state (Tailwind only sees complete strings). Filled fields color their bottom
// border only (`border-b-*`), so a multiline field's transparent top band (MTextField) stays transparent
const ACTIVE_OUTLINED: Record<Exclude<FieldActive, boolean>, [ok: string, error: string]> = {
  focus: ['focus:border-2 focus:border-primary', 'focus:border-2 focus:border-error'],
  'focus-within': ['focus-within:border-2 focus-within:border-primary', 'focus-within:border-2 focus-within:border-error'],
  'focus-visible': ['focus-visible:border-2 focus-visible:border-primary', 'focus-visible:border-2 focus-visible:border-error'],
}
const ACTIVE_FILLED: Record<Exclude<FieldActive, boolean>, [ok: string, error: string]> = {
  focus: ['focus:border-b-2 focus:border-b-primary', 'focus:border-b-2 focus:border-b-error'],
  'focus-within': ['focus-within:border-b-2 focus-within:border-b-primary', 'focus-within:border-b-2 focus-within:border-b-error'],
  'focus-visible': ['focus-visible:border-b-2 focus-visible:border-b-primary', 'focus-visible:border-b-2 focus-visible:border-b-error'],
}

/**
 * The M3 text-field box: its shape (outlined: 4dp corners all round; filled: top corners and a bottom indicator
 * on `surfaceContainerHighest`) and its indicator by state, from androidx `OutlinedTextFieldTokens` /
 * `FilledTextFieldTokens`: 1dp `outline` (filled: `onSurfaceVariant`), `onSurface` on hover, 2dp `primary`
 * focused, `error` in error (`onErrorContainer` on hover, `ErrorHoverOutlineColor`/`ErrorHoverActiveIndicatorColor`), and disabled 12% (filled: 38%) `onSurface` with a 4% `onSurface` filled container.
 * Height, padding and cursor stay with each component.
 */
// Tonal outlined: only the border's thickness marks focus (its color stays outlineVariant). The second dp is an
// inset ring inside the 1dp border, not a wider border, so a box with an auto height (chips, multiline) doesn't grow
const TONAL_RING = 'shadow-[inset_0_0_0_1px_var(--color-outline-variant)]'
const TONAL_RING_ERROR = 'shadow-[inset_0_0_0_1px_var(--color-error)]'
const ACTIVE_TONAL_OUTLINED: Record<Exclude<FieldActive, boolean>, [ok: string, error: string]> = {
  focus: ['focus:shadow-[inset_0_0_0_1px_var(--color-outline-variant)]', 'focus:shadow-[inset_0_0_0_1px_var(--color-error)]'],
  'focus-within': ['focus-within:shadow-[inset_0_0_0_1px_var(--color-outline-variant)]', 'focus-within:shadow-[inset_0_0_0_1px_var(--color-error)]'],
  'focus-visible': ['focus-visible:shadow-[inset_0_0_0_1px_var(--color-outline-variant)]', 'focus-visible:shadow-[inset_0_0_0_1px_var(--color-error)]'],
}

/**
 * The expressive box (Compose's ExpressiveTextFieldSample / ExpressiveOutlinedTextFieldSample): `roundedShape`
 * (CornerMedium, 12dp all round) and `tonalColors()`. Filled: `surfaceContainer` with no indicator line at all,
 * `errorContainer` in error, 38% disabled. Outlined: transparent, an `outlineVariant` border (2dp focused, as every
 * OutlinedTextField, the second dp an inset ring), `error` in error. No hover colors: Compose has none and tonalColors() defines none
 */
function tonalBoxClasses(o: FieldBoxOptions): string {
  const css = o.active !== true && o.active !== false ? o.active : null
  const nativeDisabled = css === 'focus'
  if (o.variant === 'outlined') {
    const shape = `rounded-md border bg-transparent ${o.error ? 'border-error' : 'border-outline-variant'}`
    if (o.disabled && !nativeDisabled) return shape
    if (o.active === true) return `${shape} ${o.error ? TONAL_RING_ERROR : TONAL_RING}`
    return css ? `${shape} ${ACTIVE_TONAL_OUTLINED[css][o.error ? 1 : 0]}${nativeDisabled ? ' disabled:shadow-none' : ''}` : shape
  }
  // A transparent bottom border keeps the filled box's geometry (its text sits where the classic one's does)
  const shape = 'rounded-md border-b border-b-transparent'
  if (nativeDisabled) return `${shape} ${o.error ? 'bg-error-container' : 'bg-surface-container'} disabled:bg-surface-container/38`
  if (o.disabled) return `${shape} bg-surface-container/38`
  return `${shape} ${o.error ? 'bg-error-container' : 'bg-surface-container'}`
}

export function fieldBoxClasses(o: FieldBoxOptions): string {
  if (o.tonal) return tonalBoxClasses(o)
  const css = o.active !== true && o.active !== false ? o.active : null
  // A native input is disabled through its attribute: CSS picks the disabled look
  const nativeDisabled = css === 'focus'

  if (o.variant === 'outlined') {
    const shape = 'rounded-xs border bg-transparent'
    if (nativeDisabled) {
      return [shape, o.error ? 'border-error hover:border-on-error-container' : 'border-outline hover:border-on-surface', ACTIVE_OUTLINED.focus[o.error ? 1 : 0], 'disabled:border-on-surface/12'].join(' ')
    }
    if (o.disabled) return `${shape} border-on-surface/12`
    if (o.active === true) return `${shape} ${o.error ? 'border-2 border-error' : 'border-2 border-primary'}`
    const rest = o.error ? 'border-error hover:border-on-error-container' : 'border-outline hover:border-on-surface'
    return css ? `${shape} ${rest} ${ACTIVE_OUTLINED[css][o.error ? 1 : 0]}` : `${shape} ${rest}`
  }

  const shape = 'rounded-t-xs border-b bg-surface-container-highest'
  if (nativeDisabled) {
    return [
      shape,
      o.error ? 'border-b-error hover:border-b-on-error-container' : 'border-b-on-surface-variant hover:border-b-on-surface',
      ACTIVE_FILLED.focus[o.error ? 1 : 0],
      'disabled:border-b-on-surface/38', DISABLED_FILLED_BG_CSS,
    ].join(' ')
  }
  if (o.disabled) return `rounded-t-xs border-b border-b-on-surface/38 ${DISABLED_FILLED_BG}`
  if (o.active === true) return `${shape} ${o.error ? 'border-b-2 border-b-error' : 'border-b-2 border-b-primary'}`
  const rest = o.error ? 'border-b-error hover:border-b-on-error-container' : 'border-b-on-surface-variant hover:border-b-on-surface'
  return css ? `${shape} ${rest} ${ACTIVE_FILLED[css][o.error ? 1 : 0]}` : `${shape} ${rest}`
}

/** A label always floated inside a tonal box (the picker triggers with `tonal`); its start inset depends on the leading icon */
export const TONAL_FLOATED_LABEL = 'pointer-events-none absolute top-2 end-4 truncate text-label-small'

/** A label always floated on an outlined border (the picker triggers): cut before the far corner */
export const OUTLINED_FLOATED_LABEL =
  'pointer-events-none absolute -top-2.5 start-3 max-w-[calc(100%-1.5rem)] truncate bg-(--field-bg) px-1 text-label-small'

function fullText(el: HTMLElement): string {
  // By tag, not instanceof: the element may come from another realm (an iframe, a test DOM)
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'
    ? (el as HTMLInputElement).value
    : (el.textContent ?? '').trim()
}

function updateTitle(el: HTMLElement) {
  const cut = el.scrollWidth > el.clientWidth
  const text = cut ? fullText(el) : ''
  if (text) el.title = text
  else el.removeAttribute('title')
}

const hoverHandlers = new WeakMap<HTMLElement, () => void>()

/**
 * Puts the element's whole text (an input's value, or its text content) in `title` while it's cut by
 * overflow, measured when the pointer comes in, so a value that fits gets no redundant tooltip.
 */
export const vOverflowTitle: Directive<HTMLElement> = {
  mounted(el) {
    const handler = () => updateTitle(el)
    hoverHandlers.set(el, handler)
    el.addEventListener('pointerenter', handler)
  },
  updated(el) {
    // A value changed while hovered: keep the tooltip in step
    if (el.hasAttribute('title')) updateTitle(el)
  },
  beforeUnmount(el) {
    const handler = hoverHandlers.get(el)
    if (handler) el.removeEventListener('pointerenter', handler)
    hoverHandlers.delete(el)
  },
}

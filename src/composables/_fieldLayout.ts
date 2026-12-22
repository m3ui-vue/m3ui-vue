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
 *   text at the 16dp start padding (a leading icon or not, as Compose) and stops 12px before the far corner.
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
 * End inset of the label (right in LTR, left in RTL), which must equal the field's end padding. Compose's
 * TextFieldLayout puts the trailing content in a box of at least 48dp (minimumInteractiveComponentSize) flush with the
 * end edge, and the text 16dp - textFieldHorizontalIconPadding (12dp) = 4dp before it: `end-4` (16px) with nothing
 * trailing, `end-13` (52px) with one 48px trailing box (an icon button, a dropdown arrow, a clear button), `end-25`
 * (100px) with two (a clear button and an arrow, MNumberField's stepper).
 */
export type FieldEndInset = 'end-4' | 'end-13' | 'end-25'

/** Padding matching each inset, for the box itself */
export const FIELD_PADDING_END: Record<FieldEndInset, string> = {
  'end-4': 'pe-4',
  'end-13': 'pe-13',
  'end-25': 'pe-25',
}

/** The same insets in px */
export const FIELD_END_PX: Record<FieldEndInset, number> = { 'end-4': 16, 'end-13': 52, 'end-25': 100 }

/**
 * Compose's trailing icon slot: a row of 48px boxes flush with the field's end edge, centered on a single-line box
 * (`FIELD_TRAILING`) or on the first 56px row of one that grows (`FIELD_TRAILING_TOP`, the chip fields). An
 * MIconButton takes its 48px box by itself (its minimum interactive size); anything smaller (an icon, a 24px clear
 * button) goes in a `FIELD_ICON_BOX`, centered, so a 24dp icon sits 12dp from the edge as in Compose. The row lets
 * clicks through to the field under it (an arrow opens the select): its controls take them back with
 * `pointer-events-auto`
 */
export const FIELD_TRAILING = 'pointer-events-none absolute end-0 top-1/2 flex -translate-y-1/2 items-center'
export const FIELD_TRAILING_TOP = 'pointer-events-none absolute end-0 top-1 flex items-center'
export const FIELD_ICON_BOX = 'flex size-12 shrink-0 items-center justify-center'
/** Slot content of unknown size: at least the 48px box, centered (the trailing Box's minimumInteractiveComponentSize) */
export const FIELD_SLOT_BOX = 'pointer-events-auto flex min-h-12 min-w-12 shrink-0 items-center justify-center'

/** One line, cut with "…", allowed to shrink inside its flex row */
export const FIELD_VALUE = 'block min-w-0 flex-1 truncate'

export interface FieldLabelOptions {
  variant: FieldVariant
  /** There is a leading icon (the label starts after it) */
  leading?: boolean
  /**
   * The leading content is wider than its 48dp box (a `#leading` slot): the expanded label starts at
   * `--m3-field-lead` (its measured width + 4dp, set by _MFieldShell) instead of 52dp
   */
  leadingWide?: boolean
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
  /** Alignment of the floated (minimized) label. Default start */
  align?: FieldLabelAlign
  /** Alignment of the expanded label (resting in the box). Default start */
  expandedAlign?: FieldLabelAlign
  /** The label never expands (Compose's isAlwaysMinimized): only its minimized alignment counts */
  alwaysMinimized?: boolean
}

/** Horizontal alignment of a label (Compose's TextFieldLabelPosition `minimizedAlignment` / `expandedAlignment` / `Above(alignment)`) */
export type FieldLabelAlign = 'start' | 'center' | 'end'

/** Where the label sits (Compose's TextFieldLabelPosition): inside the box, cut into the outlined border, or above the box */
export type FieldLabelPosition = 'inside' | 'cutout' | 'above'

/** The label alignment props every field has, documented once (API.md reads them from here) */
export interface FieldLabelAlignProps {
  /**
   * Horizontal alignment of the label while it's small: floated (inside the box or on the outlined border), always
   * minimized, or `labelPosition="above"` (Compose's TextFieldLabelPosition `minimizedAlignment` / `Above(alignment)`).
   * Default `'start'`
   */
  labelAlignment?: 'start' | 'center' | 'end'
  /** Horizontal alignment of the label while it rests large in the empty, unfocused box (Compose's `expandedAlignment`). Default `'start'` */
  labelExpandedAlignment?: 'start' | 'center' | 'end'
}

/**
 * The look props a component built on fields (MAddressField, MCronField, MCreditCardInput…) passes on to them,
 * documented once; `fieldLookBindings()` picks them for a `v-bind` on each inner field
 */
export interface FieldLookProps extends FieldLabelAlignProps {
  /** The expressive look (Compose's `roundedShape` + `tonalColors()`): 12dp corners all round; filled on `surface-container` with no indicator line, outlined with an `outline-variant` border and its label inside the box */
  tonal?: boolean
  /**
   * Where the label sits (Compose's TextFieldLabelPosition): `'inside'` the box (filled's default, and a tonal outlined
   * field's), `'cutout'` into the outlined border (outlined's default), or `'above'` the box, always small
   */
  labelPosition?: 'inside' | 'cutout' | 'above'
  /** Keeps the label small even when the field is empty and unfocused, so its placeholder shows (Compose's `isAlwaysMinimized`) */
  labelAlwaysMinimized?: boolean
}

/** The FieldLookProps of `p` that are set, for `v-bind` on an inner field (unset ones leave the field's defaults) */
export function fieldLookBindings(p: FieldLookProps): FieldLookProps {
  const out: FieldLookProps = {}
  if (p.tonal) out.tonal = true
  if (p.labelPosition) out.labelPosition = p.labelPosition
  if (p.labelAlwaysMinimized) out.labelAlwaysMinimized = true
  if (p.labelAlignment) out.labelAlignment = p.labelAlignment
  if (p.labelExpandedAlignment) out.labelExpandedAlignment = p.labelExpandedAlignment
  return out
}

/** The field props of the dropdown pickers (MDatePicker, MDateRangePicker, MTimePicker, MColorPicker), documented once */
export interface PickerFieldProps {
  /**
   * The field's box: `'outlined'` (default) or `'filled'` (on `surface-container-highest` with a bottom indicator, as
   * Compose's TextField). With `tonal`, filled is the tonal box on `surface-container` with no indicator
   */
  variant?: 'filled' | 'outlined'
  /**
   * Where the label sits, always small (the field has no text to type): `'cutout'` into the outlined border (outlined's
   * default), `'inside'` the box (filled's and tonal's default), or `'above'` the box (Compose's TextFieldLabelPosition)
   */
  labelPosition?: 'inside' | 'cutout' | 'above'
  /** Horizontal alignment of the label (Compose's `minimizedAlignment` / `Above(alignment)`). Default `'start'` */
  labelAlignment?: 'start' | 'center' | 'end'
}

// Literal class names (Tailwind only sees complete strings). An inside label spans the box between its insets, so its
// text aligns; a label cut into the outlined border shrinks to its text, so its margins place it between the 16dp
// paddings (Compose aligns the minimized label in `width - startPadding - endPadding`, whatever the icons)
const TEXT_ALIGN: Record<FieldLabelAlign, string> = { start: 'text-start', center: 'text-center', end: 'text-end' }
const CUTOUT_ALIGN: Record<Exclude<FieldLabelAlign, 'start'>, string> = {
  center: 'start-3 end-3 w-fit mx-auto max-w-[calc(100%-1.5rem)]',
  end: 'start-3 end-3 w-fit ms-auto max-w-[calc(100%-1.5rem)]',
}

/**
 * Alignment classes for a label that's always floated (the picker triggers): `inside` for a label inside the box
 * (filled, tonal), `cutout` for one on the outlined border. Empty for start, the default
 */
export function floatedLabelAlignClasses(position: 'inside' | 'cutout', align: FieldLabelAlign | undefined): string {
  if (!align || align === 'start') return ''
  return position === 'inside' ? TEXT_ALIGN[align] : CUTOUT_ALIGN[align]
}

/** Alignment of a label above the box (Compose's `TextFieldLabelPosition.Above(alignment)`) */
export function aboveLabelAlignClass(align: FieldLabelAlign | undefined): string {
  return align && align !== 'start' ? TEXT_ALIGN[align] : ''
}

// An inside label whose expanded and minimized alignments differ slides between them, as Compose lerps its x
// (TextFieldLayout: lerp(expandedAlignment.align(..), minimizedAlignment.align(..), labelProgress)). text-align can't
// ease, so the label spans the box and carries the alignment's bias in --m3-label-x (0 start, 0.5 center, 1 end); its
// text (FIELD_LABEL_SLIDE) sits at that fraction of the free room: `inset-inline-start: x * 100%` of the label less
// `x * 100%` of itself, both easing with the label's own 200ms transition
const LABEL_X: Record<FieldLabelAlign, string> = { start: '[--m3-label-x:0]', center: '[--m3-label-x:0.5]', end: '[--m3-label-x:1]' }
const PEER_LABEL_X: Record<FieldLabelAlign, string> = {
  start: 'peer-focus:[--m3-label-x:0] peer-[&:not(:placeholder-shown)]:[--m3-label-x:0]',
  center: 'peer-focus:[--m3-label-x:0.5] peer-[&:not(:placeholder-shown)]:[--m3-label-x:0.5]',
  end: 'peer-focus:[--m3-label-x:1] peer-[&:not(:placeholder-shown)]:[--m3-label-x:1]',
}

/** The text of a sliding label (see `fieldLabelSlides`): one line cut with "…", placed by the label's --m3-label-x */
export const FIELD_LABEL_SLIDE =
  'relative inline-block max-w-full truncate align-top transition-all duration-200 ' +
  'start-[calc(var(--m3-label-x,0)*100%)] -translate-x-[calc(var(--m3-label-x,0)*100%*var(--m3-dir,1))]'

/**
 * The text of a sliding label cut into the outlined border: the cutout (the field's background, 4dp each side, Compose's
 * OutlinedTextFieldInnerPadding) is painted by the text itself, so it follows the text wherever it slides. Its 4dp
 * padding is cancelled by a negative margin (the text stays where the bias puts it), which the translate leaves out
 */
export const FIELD_LABEL_SLIDE_CUTOUT =
  'relative inline-block -mx-1 px-1 max-w-[calc(100%+0.5rem)] truncate align-top transition-all duration-200 bg-[var(--m3-label-cut,transparent)] ' +
  'start-[calc(var(--m3-label-x,0)*100%)] -translate-x-[calc(var(--m3-label-x,0)*(100%-0.5rem)*var(--m3-dir,1))]'

/**
 * The label slides between its alignments, its text in a `fieldLabelSlideClass` span: inside the box when the expanded
 * and minimized alignments differ; on the outlined border whenever either isn't start, since there the two are
 * measured in different room (after the icons expanded, between the 16dp paddings minimized), as Compose's
 * TextFieldLayout lerps it
 */
export function fieldLabelSlides(o: Pick<FieldLabelOptions, 'variant' | 'align' | 'expandedAlign' | 'alwaysMinimized'>): boolean {
  if (o.alwaysMinimized) return false
  const align = o.align ?? 'start'
  const expandedAlign = o.expandedAlign ?? 'start'
  return o.variant === 'outlined' ? align !== 'start' || expandedAlign !== 'start' : align !== expandedAlign
}

/** The class of a sliding label's text span */
export function fieldLabelSlideClass(variant: FieldVariant): string {
  return variant === 'outlined' ? FIELD_LABEL_SLIDE_CUTOUT : FIELD_LABEL_SLIDE
}

// A sliding label on the outlined border: expanded it spans the room after the icons, minimized the room between the
// 16dp paddings (the insets ease), and its text paints the cutout (--m3-label-cut) only while minimized
const CUTOUT_SLIDE_FLOATED = '-top-2.5 translate-y-0 text-label-small start-4 end-4 [--m3-label-cut:var(--field-bg)]'
const PEER_CUTOUT_SLIDE_FLOATED =
  'peer-focus:-top-2.5 peer-focus:translate-y-0 peer-focus:text-label-small peer-focus:start-4 peer-focus:end-4 peer-focus:[--m3-label-cut:var(--field-bg)] ' +
  'peer-[&:not(:placeholder-shown)]:-top-2.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small peer-[&:not(:placeholder-shown)]:start-4 peer-[&:not(:placeholder-shown)]:end-4 peer-[&:not(:placeholder-shown)]:[--m3-label-cut:var(--field-bg)]'

// After the leading content: its 48dp box + 4dp (Compose's 16dp start padding less the 12dp icon padding), or the
// measured width of wider #leading content + 4dp
const leadStart = (o: FieldLabelOptions) => (o.leadingWide ? 'start-[var(--m3-field-lead)]' : 'start-13')

function cutoutSlideLabelClasses(o: FieldLabelOptions, align: FieldLabelAlign, expandedAlign: FieldLabelAlign): string {
  const head = 'pointer-events-none absolute transition-all duration-200'
  const rest = [o.leading ? leadStart(o) : 'start-4', o.right, 'top-1/2 -translate-y-1/2 text-body-large', LABEL_X[expandedAlign]].join(' ')
  if (o.floated === 'peer') return [head, rest, PEER_CUTOUT_SLIDE_FLOATED, PEER_LABEL_X[align], o.color].join(' ')
  return [head, o.floated ? `${CUTOUT_SLIDE_FLOATED} ${LABEL_X[align]}` : rest, o.color].join(' ')
}

/**
 * The label's insets follow Compose's TextFieldLayout: with a leading icon (its 48dp box at the start edge) the
 * expanded label sits where the text does, 48dp + (16dp - 12dp icon padding) = 52dp in. A filled (inside) label stays
 * there minimized; one cut into the outlined border goes to the 16dp start padding whatever the icons (start-3 plus
 * its 4dp cutout padding), easing over as it shrinks. Without an icon the text and the label are 16dp in
 */
export function fieldLabelClasses(o: FieldLabelOptions): string {
  const outlined = o.variant === 'outlined'
  const align = o.align ?? 'start'
  const expandedAlign = o.expandedAlign ?? 'start'
  const slides = fieldLabelSlides(o)
  if (slides && outlined) return cutoutSlideLabelClasses(o, align, expandedAlign)
  const left = o.floated === true && outlined ? 'start-3' : o.leading ? leadStart(o) : 'start-4'
  const base = ['pointer-events-none absolute truncate transition-all duration-200', left, o.right]
  const rest = outlined ? 'top-1/2 -translate-y-1/2 text-body-large' : 'top-[53%] -translate-y-1/2 text-body-large'
  const restAlign = slides ? LABEL_X[expandedAlign] : expandedAlign === 'start' ? '' : TEXT_ALIGN[expandedAlign]

  if (o.floated === 'peer') {
    // Literal class names (Tailwind only sees complete strings)
    // (outlined here means both alignments are start: the others slide, above)
    const floatedPeer = outlined
      ? 'peer-focus:-top-2.5 peer-focus:translate-y-0 peer-focus:text-label-small peer-focus:start-3 peer-focus:end-auto peer-focus:max-w-[calc(100%-1.5rem)] peer-focus:bg-[var(--field-bg)] peer-focus:px-1 ' +
          'peer-[&:not(:placeholder-shown)]:-top-2.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small peer-[&:not(:placeholder-shown)]:start-3 peer-[&:not(:placeholder-shown)]:end-auto peer-[&:not(:placeholder-shown)]:max-w-[calc(100%-1.5rem)] peer-[&:not(:placeholder-shown)]:bg-[var(--field-bg)] peer-[&:not(:placeholder-shown)]:px-1'
      : o.density === 'compact'
        ? 'peer-focus:top-0.5 peer-focus:translate-y-0 peer-focus:text-label-small ' +
          'peer-[&:not(:placeholder-shown)]:top-0.5 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
        : o.density === 'comfortable'
          ? 'peer-focus:top-1 peer-focus:translate-y-0 peer-focus:text-label-small ' +
            'peer-[&:not(:placeholder-shown)]:top-1 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
          : 'peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-label-small ' +
            'peer-[&:not(:placeholder-shown)]:top-2 peer-[&:not(:placeholder-shown)]:translate-y-0 peer-[&:not(:placeholder-shown)]:text-label-small'
    // An inside label keeps its insets floated: its text slides to the minimized alignment
    const insideAlign = slides ? PEER_LABEL_X[align] : ''
    return [...base, rest, restAlign, floatedPeer, insideAlign, o.color].filter(Boolean).join(' ')
  }

  if (o.floated && outlined && align !== 'start') {
    // Placed by CUTOUT_ALIGN's own insets, not the expanded label's
    return ['pointer-events-none absolute truncate transition-all duration-200', `-top-2.5 translate-y-0 text-label-small bg-[var(--field-bg)] px-1 ${CUTOUT_ALIGN[align]}`, o.color].join(' ')
  }
  const floated = outlined
    ? '-top-2.5 translate-y-0 text-label-small bg-[var(--field-bg)] px-1 end-auto max-w-[calc(100%-1.5rem)]'
    : `${o.density === 'compact' ? 'top-0.5' : o.density === 'comfortable' ? 'top-1' : 'top-2'} translate-y-0 text-label-small${slides ? ` ${LABEL_X[align]}` : align === 'start' ? '' : ` ${TEXT_ALIGN[align]}`}`
  return [...base, o.floated ? floated : rest, o.floated ? '' : restAlign, o.color].filter(Boolean).join(' ')
}

/** The props a field passes on to _MFieldShell unchanged */
export interface FieldShellCommonProps extends FieldLabelAlignProps {
  variant?: FieldVariant
  tonal?: boolean
  labelPosition?: FieldLabelPosition
  labelAlwaysMinimized?: boolean
  label?: string
  required?: boolean
  leadingIcon?: string
  leadingIconFilled?: boolean
  fieldBg?: string
}

/**
 * What every field built on _MFieldShell binds the same way (`v-bind`): its label, box and icon props as given, plus
 * its resolved disabled/error states, end inset and whether a message shows below it. Each field adds its own ids,
 * floated/active states, affixes and padding
 */
export function fieldShellProps(
  p: FieldShellCommonProps,
  s: { disabled: boolean; error: boolean; rightInset: FieldEndInset; hasMessage: boolean },
) {
  return {
    variant: p.variant,
    tonal: p.tonal,
    labelPosition: p.labelPosition,
    labelAlwaysMinimized: p.labelAlwaysMinimized,
    labelAlignment: p.labelAlignment,
    labelExpandedAlignment: p.labelExpandedAlignment,
    label: p.label,
    required: p.required,
    leadingIcon: p.leadingIcon,
    leadingIconFilled: p.leadingIconFilled,
    disabled: s.disabled,
    error: s.error,
    rightInset: s.rightInset,
    fieldBg: p.fieldBg,
    hasMessage: s.hasMessage,
  }
}

/**
 * The `<input>`'s own look in a text-like field (MTextField, MMaskField, MNumberField); the box (padding, border,
 * shape), the label and the affixes come from _MFieldShell. `height` is the box's (h-14, a density's, or a
 * multiline's min height and resize)
 */
export function fieldInputClasses(error: boolean, height = 'h-14'): string[] {
  return [
    'peer block w-full text-body-large text-on-surface outline-none',
    'transition-[border-color,box-shadow] duration-150',
    'disabled:cursor-not-allowed disabled:text-on-surface/38',
    error ? 'caret-error' : 'caret-primary',
    height,
  ]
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
// border only (`border-b-*`), so a multiline field's transparent top band (MTextField) stays transparent.
// The focused indicator's second dp is an inset shadow inside the 1dp border, not a wider border: Compose draws the
// indicator over the container without laying anything out, so a box with an auto height (chips, multiline) must
// not grow 1-2px on focus (MMultiAutocomplete, MTagInput, MMultiSelect did)
const ACTIVE_OUTLINED: Record<Exclude<FieldActive, boolean>, [ok: string, error: string]> = {
  focus: ['focus:border-primary focus:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'focus:border-error focus:shadow-[inset_0_0_0_1px_var(--color-error)]'],
  'focus-within': ['focus-within:border-primary focus-within:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'focus-within:border-error focus-within:shadow-[inset_0_0_0_1px_var(--color-error)]'],
  'focus-visible': ['focus-visible:border-primary focus-visible:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'focus-visible:border-error focus-visible:shadow-[inset_0_0_0_1px_var(--color-error)]'],
}
const ACTIVE_FILLED: Record<Exclude<FieldActive, boolean>, [ok: string, error: string]> = {
  focus: ['focus:border-b-primary focus:shadow-[inset_0_-1px_0_0_var(--color-primary)]', 'focus:border-b-error focus:shadow-[inset_0_-1px_0_0_var(--color-error)]'],
  'focus-within': ['focus-within:border-b-primary focus-within:shadow-[inset_0_-1px_0_0_var(--color-primary)]', 'focus-within:border-b-error focus-within:shadow-[inset_0_-1px_0_0_var(--color-error)]'],
  'focus-visible': ['focus-visible:border-b-primary focus-visible:shadow-[inset_0_-1px_0_0_var(--color-primary)]', 'focus-visible:border-b-error focus-visible:shadow-[inset_0_-1px_0_0_var(--color-error)]'],
}
const FOCUSED_OUTLINED: [ok: string, error: string] = [
  'border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]',
  'border-error shadow-[inset_0_0_0_1px_var(--color-error)]',
]
const FOCUSED_FILLED: [ok: string, error: string] = [
  'border-b-primary shadow-[inset_0_-1px_0_0_var(--color-primary)]',
  'border-b-error shadow-[inset_0_-1px_0_0_var(--color-error)]',
]

/**
 * Vertical padding of a box whose height follows its content (a row of chips and an input: MMultiSelect,
 * MMultiAutocomplete, MTagInput), for `_MFieldShell`'s `padding`. A 24px row (a body-large input; 20px chips center in
 * it) sits where Compose puts the text: under the minimized label (8dp + 16dp) when the label floats, with 8dp
 * below it counting the 1dp indicator, so one row stays 56px tall whether the label floats or the field is focused
 */
export function chipFieldPadding(floated: boolean): { outlined: string; filled: string } {
  return { outlined: 'py-2', filled: floated ? 'pt-6 pb-[7px]' : 'pt-4 pb-[7px]' }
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

/**
 * The outline of an outlined multiline field whose label sits inside the box, drawn by an element over the textarea
 * (its `.peer` sibling) instead of by the textarea's own border: that one's top is the transparent 24px band that
 * clips scrolled text below the label (MTextField), so it can't also be the visible line. Same looks by state as
 * `fieldBoxClasses` with `active: 'focus'`, read from the textarea
 */
export function fieldOutlineClasses(o: { error: boolean; tonal?: boolean }): string {
  const e = o.error ? 1 : 0
  const base = 'pointer-events-none absolute inset-0 border transition-[border-color,box-shadow] duration-150'
  if (o.tonal) {
    return [
      base, 'rounded-md', ['border-outline-variant', 'border-error'][e],
      ['peer-focus:shadow-[inset_0_0_0_1px_var(--color-outline-variant)]', 'peer-focus:shadow-[inset_0_0_0_1px_var(--color-error)]'][e],
      'peer-disabled:shadow-none',
    ].join(' ')
  }
  return [
    base, 'rounded-xs',
    ['border-outline peer-hover:border-on-surface', 'border-error peer-hover:border-on-error-container'][e],
    ['peer-focus:border-primary peer-focus:shadow-[inset_0_0_0_1px_var(--color-primary)]', 'peer-focus:border-error peer-focus:shadow-[inset_0_0_0_1px_var(--color-error)]'][e],
    'peer-disabled:border-on-surface/12',
  ].join(' ')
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
    if (o.active === true) return `${shape} ${FOCUSED_OUTLINED[o.error ? 1 : 0]}`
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
  if (o.active === true) return `${shape} ${FOCUSED_FILLED[o.error ? 1 : 0]}`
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

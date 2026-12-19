import { computed, ref, useId, watchEffect } from 'vue'
import { checkFieldName } from './_devWarn'
import type MFieldShell from '../components/_MFieldShell.vue'
import { useFieldValidation, useFocusLeave } from './_useFieldValidation'
import type { ValidateOn, ValidationRule } from './validation'
import { useSplitAttrs } from './_splitAttrs'
import { useFieldBg } from './useFieldBg'
import { useLocale } from './useLocale'
import { useDropdownPopup } from './_useDropdownPopup'
import { useScrollLock } from './_useScrollLock'
import { useEscapeStack } from './_useEscapeStack'
import { useModalLayer } from './_useModalLayer'
import { usePopupMode, type PopupMode } from './_usePopupMode'
import { chipFieldPadding, fieldShellProps, type FieldLabelAlignProps } from './_fieldLayout'

/*
 * Internal (not exported from index.ts): what the select family (MSelect, MMultiSelect, MAutocomplete,
 * MMultiAutocomplete) shares in its script, so each keeps only its own value handling, search and keys:
 * - validation (rules, required, MForm) and the ids that tie the field, its message and its list together;
 * - the open dropdown (under the field, as wide as it, following it: _useDropdownPopup) and the modal list
 *   (`mode="modal"`: its z-index, the scroll lock), both closed by Escape or a back button before a dialog around
 *   the field;
 * - leaving the field (focus gone and the list closed): validation on blur and the `blur` event.
 */

/** The props every member of the select family has, documented once (API.md reads them from here) */
export interface SelectFieldBaseProps extends FieldLabelAlignProps {
  /** Field label */
  label?: string
  /** Placeholder when nothing is selected */
  placeholder?: string
  /** Visual style */
  variant?: 'filled' | 'outlined'
  /** The expressive look (Compose's `roundedShape` + `tonalColors()`): 12dp corners all round; filled on `surface-container` with no indicator line, outlined with an `outline-variant` border and its label inside the box */
  tonal?: boolean
  /**
   * Where the label sits (Compose's TextFieldLabelPosition): `'inside'` the box (filled's default, and a tonal outlined
   * field's), `'cutout'` into the outlined border (outlined's default), or `'above'` the box, always small
   */
  labelPosition?: 'inside' | 'cutout' | 'above'
  /** Keeps the label small even when nothing is selected and the field is unfocused (Compose's `isAlwaysMinimized`) */
  labelAlwaysMinimized?: boolean
  /**
   * The docked list in M3 Expressive's look (Compose's ExposedDropdownMenuSample): 16dp corners on
   * `surface-container-low`, options shaped by their place, the selected ones on `tertiary-container` with a check.
   * `false` for the baseline menu (4dp corners, flat rows)
   */
  expressiveMenu?: boolean
  /**
   * How the list opens: `docked` under the field, `modal` in a dialog, or `auto`: a dialog in a compact window (under
   * 600px wide, a phone), docked otherwise
   */
  mode?: PopupMode
  /** Disables the field */
  disabled?: boolean
  /** Error state. A string is also the message (`:error="errors.x"`) */
  error?: boolean | string
  /** Error message shown when error is true */
  errorLabel?: string
  /**
   * Validation rules: functions `(value, ctx) => true | 'message'` (may be async; see the built-in `required`,
   * `email`, `minLength`…) or a Standard Schema (zod, valibot…). Checked in order; the first failure is shown
   */
  rules?: ValidationRule | ValidationRule[]
  /** When the rules are checked and shown: on leaving the field (default; live after that), while typing, or only on submit (`MForm`) */
  validateOn?: ValidateOn
  /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
  validateDebounce?: number
  /** The key of this field in its `MForm`'s values, errors and schema */
  name?: string
  /** Hint text below the field */
  hint?: string
  /** Marks as required — adds a red asterisk after the label */
  required?: boolean
  /** Material Symbol shown before the value */
  leadingIcon?: string
  /** Fills the leading icon (Material Symbols' FILL axis, as `MIcon`'s `filled`): Compose's samples use `Icons.Filled` */
  leadingIconFilled?: boolean
  /** Show a clear button that empties the selection */
  clearable?: boolean
  /** Overrides the auto-detected background color used to cut the floating label out of the outlined border */
  fieldBg?: string
  /** Text shown when no option matches (or there are none) — defaults to the current locale's string */
  noResultsText?: string
}

/** What useSelectField reads */
export interface SelectFieldProps extends Pick<SelectFieldBaseProps,
  'variant' | 'tonal' | 'labelPosition' | 'labelAlwaysMinimized' | 'labelAlignment' | 'labelExpandedAlignment' | 'label'
  | 'leadingIcon' | 'leadingIconFilled' | 'clearable' | 'mode'> {
  modelValue: unknown
  rules?: ValidationRule | ValidationRule[]
  required?: boolean
  error?: boolean | string
  errorLabel?: string
  name?: string
  validateOn?: ValidateOn
  validateDebounce?: number
  disabled?: boolean
  hint?: string
  fieldBg?: string
}

/** Option values compare by identity, or by content for objects (`{ id: 1 }` from a fresh fetch) */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a == null || b == null) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The box of a select-like field that's a focusable trigger (MSelect, MMultiSelect, MCascader, MTreeSelect): a 56dp
 * row, or with chips (`multiple`) a box that grows by rows
 */
export function selectTriggerClasses(multiple: boolean | undefined, disabled: boolean): string {
  return [
    multiple
      ? 'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap'
      : 'flex h-14 w-full min-w-0 items-center text-body-large',
    'outline-none transition-[border-color,box-shadow] duration-150',
    disabled ? 'cursor-not-allowed' : 'cursor-pointer',
  ].join(' ')
}

/**
 * The box's padding by layout for _MFieldShell (the rest of the box, the label and the icon come from the shell): a
 * one-line value, or chips (`multiple`), whose top padding follows the label (`floated`)
 */
export function selectShellPadding(multiple: boolean | undefined, floated: boolean): { outlined: string; filled: string } {
  return multiple ? chipFieldPadding(floated) : { outlined: '', filled: 'pt-6 pb-2' }
}

export function useSelectField(
  props: SelectFieldProps,
  options: {
    /** Writes a value through v-model (MForm's reset) */
    setValue: (value: unknown) => void
    /** The element validation focuses and scrolls to (the trigger or the input) */
    control: () => HTMLElement | null | undefined
    /** The element validation reports against; defaults to `control` */
    validationEl?: () => HTMLElement | null | undefined
    /** Closes the dropdown and the modal list (and resets whatever search the component keeps) */
    close: () => void
    /** Emits the component's `blur` */
    onBlur: () => void
    /** The dropdown's width from the field's box; default: as wide as the field (MCascader's columns grow wider) */
    width?: (anchor: DOMRect) => number
  },
) {
  checkFieldName(() => props.label)
  const rootEl = ref<HTMLElement | null>(null)
  const fieldEl = ref<HTMLElement | null>(null)
  // The component's _MFieldShell (`ref="shellRef"`): its root and its box (the dropdown's anchor, focus-leave),
  // followed synchronously: the shell sets them after the component's own refs, and a list opening must find them
  const shellRef = ref<InstanceType<typeof MFieldShell> | null>(null)
  watchEffect(() => {
    rootEl.value = shellRef.value?.root ?? null
    fieldEl.value = shellRef.value?.field ?? null
  }, { flush: 'sync' })
  const dropdownEl = ref<HTMLElement | null>(null)

  const validation = useFieldValidation({
    value: () => props.modelValue,
    rules: () => props.rules,
    required: () => props.required,
    error: () => props.error,
    errorLabel: () => props.errorLabel,
    name: () => props.name,
    validateOn: () => props.validateOn,
    validateDebounce: () => props.validateDebounce,
    disabled: () => props.disabled,
    focus: () => { options.control()?.focus() },
    el: () => (options.validationEl ?? options.control)(),
    setValue: options.setValue,
  })

  const locale = useLocale()
  const id = useId()
  const { rootAttrs, inputAttrs, attrId } = useSplitAttrs()
  /** The control's id: the consumer's `id` if given (so `<label for>` works), else the generated one */
  const controlId = () => attrId() ?? id
  // Ours (the message below the field) plus any the consumer passed
  function describedBy() {
    return [validation.message.value || props.hint ? validation.messageId : '', inputAttrs()['aria-describedby']]
      .filter(Boolean)
      .join(' ') || undefined
  }
  const listId = `${id}-list`
  const optionId = (i: number) => `${id}-opt-${i}`

  const open = ref(false)
  const modalOpen = ref(false)
  /** The mode it opens in now (`auto` resolved by the window; kept while open) */
  const listMode = usePopupMode(() => props.mode, () => open.value || modalOpen.value)
  const layer = useModalLayer(modalOpen)
  const { resolvedFieldBg } = useFieldBg(fieldEl, () => props.fieldBg)

  // The list drops under the field, as wide as it (above it when it doesn't fit), follows it while open and closes
  // on a click outside
  const { style: dropPos, place } = useDropdownPopup({
    open: () => open.value,
    anchor: fieldEl,
    popup: dropdownEl,
    close: options.close,
    width: options.width ?? 'anchor',
    escape: false,
  })
  useScrollLock(modalOpen)
  // An open list (dropdown or modal) is a surface: Escape, or a back button, closes it first, before a dialog around
  // the field
  useEscapeStack(() => open.value || modalOpen.value, options.close)

  const onFocusOut = useFocusLeave(() => rootEl.value, () => {
    validation.onBlur()
    options.onBlur()
  }, () => open.value)

  /**
   * What every member binds on its _MFieldShell the same way (`v-bind`); each adds its own label/input id, floated
   * and active states and padding
   */
  const shellProps = computed(() => fieldShellProps(props, {
    disabled: validation.disabled.value,
    error: validation.hasError.value,
    // Room at the end for the arrow, and the clear button
    rightInset: props.clearable ? 'end-25' : 'end-13',
    hasMessage: !!(validation.message.value || props.hint),
  }))

  return {
    validation,
    shellRef,
    shellProps,
    /** Its own `disabled` or its MForm's */
    isDisabled: validation.disabled,
    hasError: validation.hasError,
    errorMessage: validation.message,
    messageId: validation.messageId,
    locale,
    id,
    rootAttrs,
    inputAttrs,
    controlId,
    describedBy,
    listId,
    optionId,
    open,
    modalOpen,
    listMode,
    /** Something of it is open */
    expanded: computed(() => open.value || modalOpen.value),
    layer,
    rootEl,
    fieldEl,
    dropdownEl,
    resolvedFieldBg,
    dropPos,
    place,
    onFocusOut,
  }
}

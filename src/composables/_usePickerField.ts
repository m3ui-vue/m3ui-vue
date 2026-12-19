import { computed, ref, watchEffect, type Ref } from 'vue'
import { checkFieldName } from './_devWarn'
import { useFieldValidation, useFocusLeave } from './_useFieldValidation'
import type { ValidateOn, ValidationRule } from './validation'
import { useDropdownPopup } from './_useDropdownPopup'
import type { PickerFieldProps } from './_fieldLayout'
import { usePopupMode, type PopupMode } from './_usePopupMode'
import type MPickerTrigger from '../components/_MPickerTrigger.vue'

/*
 * Internal (not exported from index.ts): what the dropdown pickers (MDatePicker, MDateRangePicker, MTimePicker,
 * MColorPicker) share in their script, so each keeps only its value, its panel and its dialog:
 * - validation (rules, required, MForm) against the field's button;
 * - the field (_MPickerTrigger), its box mirrored as the panel's anchor, and the props every picker binds on it the
 *   same way (`triggerProps`);
 * - the docked panel (under the field, following it: _useDropdownPopup) while `mode` isn't `modal`;
 * - leaving the field (focus gone and the picker closed): validation on blur and the `blur` event.
 */

/** The props every dropdown picker has, documented once (API.md reads them from here) */
export interface PickerFieldBaseProps extends PickerFieldProps {
  /** Field label */
  label?: string
  /** Disables the picker */
  disabled?: boolean
  /** The expressive look (Compose's `roundedShape` + `tonalColors()`): 12dp corners all round and the label inside the box; outlined with an `outline-variant` border, filled on `surface-container` with no indicator line */
  tonal?: boolean
  /** Error state. A string is also the message (`:error="errors.x"`) */
  error?: boolean | string
  /** Error message shown when error is true */
  errorLabel?: string
  /** Marks as required — adds a red asterisk after the label; inside an `MForm` or with `rules`, also validates it */
  required?: boolean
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
  /** Overrides the auto-detected background color used to cut the floating label out of the border */
  fieldBg?: string
}

export function usePickerField<T>(
  props: PickerFieldBaseProps & { modelValue: T; mode?: PopupMode },
  options: {
    /** Writes a value through v-model (MForm's reset) */
    setValue: (value: T) => void
    /** Emits the component's `blur` */
    onBlur: () => void
    /** What "not filled in" means for `required` (a date range needs both ends) */
    isEmpty?: (value: unknown) => boolean
    /** What validation reports against: the field's box (default) or its button */
    validationTarget?: 'field' | 'button'
    /** Closes the docked panel on a click outside; default: sets `open` to false */
    close?: () => void
    /** Escape or a back button on the docked panel; default: as `close` */
    escape?: () => void
  },
) {
  checkFieldName(() => props.label)
  const rootEl = ref<HTMLElement | null>(null)
  const open = ref(false)
  const trigger = ref<InstanceType<typeof MPickerTrigger> | null>(null)
  // The field's box (the panel's anchor) and its button, mirrored as soon as the trigger has rendered them
  const triggerEl = ref<HTMLElement | null>(null)
  const buttonEl = ref<HTMLButtonElement | null>(null) as Ref<HTMLButtonElement | null>
  watchEffect(() => {
    triggerEl.value = trigger.value?.field ?? null
    buttonEl.value = trigger.value?.button ?? null
  }, { flush: 'sync' })
  const panelEl = ref<HTMLElement | null>(null)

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
    focus: () => { buttonEl.value?.focus() },
    el: () => (options.validationTarget === 'button' ? buttonEl.value : triggerEl.value),
    setValue: (v) => options.setValue(v as T),
    isEmpty: options.isEmpty,
  })
  const { hasError, message: errorMessage, messageId } = validation

  /** Opens as a dialog instead of the docked panel (`auto` resolved by the window; kept while open) */
  const popupMode = usePopupMode(() => props.mode, () => open.value)
  const modal = computed(() => popupMode.value === 'modal')

  const close = options.close ?? (() => { open.value = false })
  // Under the field (above it when it doesn't fit), following it while open; a click outside or Escape closes it
  const { style: dropPos, place } = useDropdownPopup({
    open: () => open.value && !modal.value,
    anchor: triggerEl,
    popup: panelEl,
    close,
    ...(options.escape ? { escape: options.escape } : {}),
  })

  /** What every picker binds on its _MPickerTrigger the same way (`v-bind`) */
  const triggerProps = computed(() => ({
    label: props.label,
    required: props.required,
    tonal: props.tonal,
    variant: props.variant,
    labelPosition: props.labelPosition,
    labelAlignment: props.labelAlignment,
    disabled: validation.disabled.value,
    error: hasError.value,
    open: open.value,
    errorMessage: errorMessage.value,
    hint: props.hint,
    messageId,
    fieldBg: props.fieldBg,
  }))

  const onFocusOut = useFocusLeave(() => rootEl.value, () => {
    validation.onBlur()
    options.onBlur()
  }, () => open.value)

  return {
    validation,
    /** Its own `disabled` or its MForm's */
    isDisabled: validation.disabled,
    hasError,
    errorMessage,
    messageId,
    rootEl,
    open,
    modal,
    trigger,
    triggerEl,
    buttonEl,
    panelEl,
    dropPos,
    place,
    triggerProps,
    onFocusOut,
  }
}

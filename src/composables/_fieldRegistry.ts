// Internal: which of the lib's inputs edits each kind of value, and the props it gets. Shared by the components that
// render fields from a schema (MFormRenderer, MPropertyGrid) so a field type maps to the same input everywhere.
import type { Component } from 'vue'
import MTextField from '../components/MTextField.vue'
import MNumberField from '../components/MNumberField.vue'
import MSelect from '../components/MSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MRadioGroup from '../components/MRadioGroup.vue'
import MCheckbox from '../components/MCheckbox.vue'
import MSwitch from '../components/MSwitch.vue'
import MDatePicker from '../components/MDatePicker.vue'
import MTimePicker from '../components/MTimePicker.vue'
import MSlider from '../components/MSlider.vue'
import MRating from '../components/MRating.vue'
import MPhoneInput from '../components/MPhoneInput.vue'
import MColorPicker from '../components/MColorPicker.vue'
import MSegmentedButton from '../components/MSegmentedButton.vue'
import type { ValidationRule } from './validation'

/** The kinds of input the registry knows (MFormRenderer's value field types) */
export type RegistryFieldType =
  | 'text' | 'email' | 'password' | 'tel' | 'url' | 'textarea' | 'number'
  | 'select' | 'autocomplete' | 'radio' | 'checkbox' | 'switch'
  | 'date' | 'time' | 'slider' | 'rating' | 'phone' | 'color' | 'segmented'

/** A choice of a select, autocomplete or radio group */
export interface RegistryOption {
  label: string
  value: string | number | boolean
  icon?: string
  disabled?: boolean
}

/** What a field needs to pick and set up its input */
export interface RegistryField {
  type: RegistryFieldType | (string & {})
  name?: string
  label?: string
  placeholder?: string
  hint?: string
  required?: boolean
  disabled?: boolean
  rules?: ValidationRule[]
  options?: (RegistryOption | string)[]
  min?: number | string
  max?: number | string
  step?: number
  rows?: number
  icon?: string
  /** The text-like fields' variant (left out: each field's default) */
  variant?: 'filled' | 'outlined'
  /** M3 Expressive's tonal fields (Compose's roundedShape + tonalColors()); the picker triggers take only this */
  tonal?: boolean
}

/** A field's options as `{ label, value }` (a plain string is its own label and value) */
export const normalizeOptions = (options: RegistryField['options']): RegistryOption[] =>
  (options ?? []).map((o) => (typeof o === 'string' ? { label: o, value: o } : o))

export const toNumber = (v: unknown) =>
  typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined
const toStr = (v: unknown) => (typeof v === 'string' ? v : undefined)

/** The component and props for a field: the value (`modelValue`) and its update are the caller's */
export function fieldControl(f: RegistryField): { is: Component; props: Record<string, unknown> } {
  const common = {
    name: f.name,
    label: f.label,
    required: f.required,
    disabled: f.disabled,
    rules: f.rules ?? [],
    hint: f.hint,
  }
  const text = { ...common, placeholder: f.placeholder, leadingIcon: f.icon, variant: f.variant, tonal: f.tonal }
  // The picker triggers are outlined only: they take tonal, not a variant
  const picker = { ...common, placeholder: f.placeholder, tonal: f.tonal }
  switch (f.type) {
    case 'textarea': return { is: MTextField, props: { ...text, multiline: true, rows: f.rows ?? 3, autoGrow: true } }
    case 'number': return { is: MNumberField, props: { ...text, min: toNumber(f.min), max: toNumber(f.max), step: f.step } }
    case 'select': return { is: MSelect, props: { ...text, options: normalizeOptions(f.options), clearable: !f.required } }
    case 'autocomplete': return { is: MAutocomplete, props: { ...text, options: normalizeOptions(f.options), clearable: !f.required } }
    case 'radio': return { is: MRadioGroup, props: { ...common, hint: undefined, options: normalizeOptions(f.options) } }
    case 'checkbox': return { is: MCheckbox, props: { ...common, hint: undefined } }
    case 'switch': return { is: MSwitch, props: { ...common, hint: undefined } }
    case 'date': return { is: MDatePicker, props: { ...picker, min: toStr(f.min), max: toStr(f.max) } }
    case 'time': return { is: MTimePicker, props: { ...picker } }
    case 'slider': return { is: MSlider, props: { ...common, hint: undefined, min: toNumber(f.min) ?? 0, max: toNumber(f.max) ?? 100, step: f.step ?? 1, showValue: true } }
    case 'rating': return { is: MRating, props: { ...common, label: undefined, hint: undefined, max: toNumber(f.max) ?? 5 } }
    case 'color': return { is: MColorPicker, props: { ...picker, placeholder: undefined } }
    case 'segmented': return { is: MSegmentedButton, props: { ...common, label: undefined, hint: undefined, options: normalizeOptions(f.options) } }
    case 'phone': return { is: MPhoneInput, props: { ...text, leadingIcon: undefined } }
    default: return { is: MTextField, props: { ...text, type: f.type === 'text' ? undefined : f.type } }
  }
}

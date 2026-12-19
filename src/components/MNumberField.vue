<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A numeric text field with +/- stepper buttons, min/max clamping, and keyboard arrow support.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `inputmode`, `enterkeyhint`,
 * `maxlength`, `readonly`, `aria-*`, native listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted on every change — typing, stepper clicks, or arrow keys — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing (only when debounce > 0). Stepper
 *   clicks/arrow keys still emit instantly
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import { computed, ref, useId } from 'vue'
import { checkFieldName } from '../composables/_devWarn'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { useLocale } from '../composables/useLocale'
import MIconButton from './MIconButton.vue'
import { useDebounce } from '../composables/useDebounce'
import { FIELD_TRAILING, fieldInputClasses, vOverflowTitle, fieldShellProps, type FieldEndInset, type FieldLabelAlignProps } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'
import MFieldMessage from './_MFieldMessage.vue'

defineOptions({ inheritAttrs: false })

const locale = useLocale()

const props = withDefaults(
  defineProps<FieldLabelAlignProps & {
    /** Bound numeric value (v-model) */
    modelValue: number | null
    /** Field label */
    label: string
    /** Visual style */
    variant?: 'filled' | 'outlined'
    /** The expressive look (Compose's `roundedShape` + `tonalColors()`): 12dp corners all round; filled on `surface-container` with no indicator line, outlined with an `outline-variant` border and its label inside the box */
    tonal?: boolean
    /**
     * Where the label sits (Compose's TextFieldLabelPosition): `'inside'` the box (filled's default, and a tonal
     * outlined field's), `'cutout'` into the outlined border (outlined's default), or `'above'` the box, always small
     */
    labelPosition?: 'inside' | 'cutout' | 'above'
    /** Keeps the label small even when the field is empty and unfocused (Compose's `isAlwaysMinimized`) */
    labelAlwaysMinimized?: boolean
    /** Text before the value, e.g. `$` (Compose's `prefix`), shown while the field is focused or filled */
    prefix?: string
    /** Text after the value, e.g. `kg` (Compose's `suffix`), shown while the field is focused or filled */
    suffix?: string
    /** Minimum allowed value */
    min?: number
    /** Maximum allowed value */
    max?: number
    /** Increment/decrement step */
    step?: number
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
    /** Native `name`; also the key of this field in its `MForm`'s values, errors and schema */
    name?: string
    /** Hint text */
    hint?: string
    /** Disables the field */
    disabled?: boolean
    /** Marks as required — adds a red asterisk after the label */
    required?: boolean
    /** Material Symbol icon */
    leadingIcon?: string
    /** Fills the leading icon (Material Symbols' FILL axis, as `MIcon`'s `filled`): Compose's samples use `Icons.Filled` */
    leadingIconFilled?: boolean
    /** Show +/- buttons */
    stepper?: boolean
    /**
     * Overrides the auto-detected background color used to cut the floating label out of the outlined border
     */
    fieldBg?: string
    /** Delay (ms) before firing the @debounced event */
    debounce?: number
    /**
     * Shows and takes the number with the app language's decimal separator (`6,4` in Spanish, as the rest of the
     * library formats numbers), instead of the browser's number input (which follows the browser's own language, `6.4`).
     * Typing accepts both `,` and `.`; the phone shows its decimal keypad. Default false (the native number input)
     */
    localized?: boolean
  }>(),
  {
    tonal: () => globalDefault('MNumberField', 'tonal', false),
    localized: () => globalDefault('MNumberField', 'localized', false),
    variant: 'filled',
    step: 1,
    stepper: true,
    modelValue: null,
    debounce: 0,
  },
)
// Dev mode: a field with no label reads as an unnamed text box
checkFieldName(() => props.label)

const emit = defineEmits<{ blur: []; 'update:modelValue': [number | null]; debounced: [number | null] }>()

const shell = ref<InstanceType<typeof MFieldShell> | null>(null)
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
  focus: () => { inputEl.value?.focus() },
  el: () => inputEl.value,
  setValue: (v) => emit('update:modelValue', v as number | null),
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const { hasError, message: errorMessage, messageId } = validation
const onFocusOut = useFocusLeave(() => shell.value?.root ?? null, () => {
  validation.onBlur()
  emit('blur')
})

const { rootAttrs, inputAttrs, attrId } = useSplitAttrs()
const autoId = useId()
const id = computed(() => attrId() ?? autoId)
// Ours (the message below the field) plus any the consumer passed
function describedBy() {
  return [errorMessage.value || props.hint ? messageId : '', inputAttrs()['aria-describedby']].filter(Boolean).join(' ') || undefined
}
const inputEl = ref<HTMLInputElement | null>(null)

const { debounced: emitDebounced } = useDebounce((v: number | null) => emit('debounced', v), props.debounce)

const hasValue = computed(() => props.modelValue !== null && props.modelValue !== undefined)

function clamp(val: number): number {
  if (props.min !== undefined && val < props.min) return props.min
  if (props.max !== undefined && val > props.max) return props.max
  return val
}

// `localized`: the value in the app language's digits (no grouping, so it edits as typed), and the text being typed
// kept as is while the field has focus (a trailing "6," isn't reformatted away under the caret)
const draft = ref<string | null>(null)
const decimalSep = computed(() => new Intl.NumberFormat(locale.lang).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.')
const shown = computed(() => {
  if (props.modelValue === null || props.modelValue === undefined) return ''
  if (!props.localized) return props.modelValue
  if (draft.value !== null) return draft.value
  return new Intl.NumberFormat(locale.lang, { useGrouping: false, maximumFractionDigits: 20 }).format(props.modelValue)
})
/** The typed text as a number: both separators read as the decimal point (NaN if it isn't one) */
function parseTyped(raw: string): number {
  if (!props.localized) return Number(raw)
  const t = raw.trim().replace(/\s/g, '').replace(decimalSep.value, '.').replace(',', '.').replace('−', '-')
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN
}

function onInput(e: Event) {
  const raw = (e.target as HTMLInputElement).value
  if (props.localized) draft.value = raw
  if (raw === '') {
    emit('update:modelValue', null)
    if (props.debounce > 0) emitDebounced(null)
    return
  }
  const n = parseTyped(raw)
  if (!Number.isNaN(n)) {
    const v = clamp(n)
    emit('update:modelValue', v)
    if (props.debounce > 0) emitDebounced(v)
  }
}

function increment() {
  if (isDisabled.value) return
  draft.value = null
  const v = clamp((props.modelValue ?? 0) + props.step)
  emit('update:modelValue', v)
  if (props.debounce > 0) emitDebounced(v)
}

function decrement() {
  if (isDisabled.value) return
  draft.value = null
  const v = clamp((props.modelValue ?? 0) - props.step)
  emit('update:modelValue', v)
  if (props.debounce > 0) emitDebounced(v)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowUp') { e.preventDefault(); increment() }
  if (e.key === 'ArrowDown') { e.preventDefault(); decrement() }
}

// The label and the text both stop before the trailing controls
const rightInset = computed<FieldEndInset>(() => (props.stepper ? 'end-25' : 'end-4'))
const shellProps = computed(() => fieldShellProps(props, {
  disabled: isDisabled.value, error: hasError.value, rightInset: rightInset.value, hasMessage: hasMessage.value,
}))

const inputClasses = computed(() => fieldInputClasses(hasError.value))
const hasMessage = computed(() => !!(errorMessage.value || props.hint))

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
  /** The `<input>` (or `<textarea>`) element */
  inputEl: inputEl,
  /** Focuses the field */
  focus: (options?: FocusOptions) => inputEl.value?.focus(options),
  /** Takes focus away from the field */
  blur: () => inputEl.value?.blur(),
  /** Selects all its text */
  select: () => inputEl.value?.select(),
})
</script>

<template>
  <MFieldShell
    ref="shell"
    v-bind="{ ...rootAttrs(), ...shellProps }"
    :input-id="id"
    :prefix="prefix"
    :suffix="suffix"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <input
        ref="inputEl"
        v-bind="inputAttrs()"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :id="id"
        :type="localized ? 'text' : 'number'"
        :inputmode="localized ? 'decimal' : undefined"
        :role="localized ? 'spinbutton' : undefined"
        :aria-valuenow="localized ? (modelValue ?? undefined) : undefined"
        :aria-valuemin="localized ? min : undefined"
        :aria-valuemax="localized ? max : undefined"
        :name="name"
        :value="shown"
        :disabled="isDisabled"
        :required="required"
        :min="min"
        :max="max"
        :step="step"
        placeholder=" "
        :class="[inputClasses, boxClass, placeholderClass]"
        :style="boxStyle"
        v-overflow-title
        @input="onInput"
        @blur="draft = null"
        @keydown="onKeydown"
      />
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <!-- Not M3: two 32px icon buttons in Compose's trailing slot, each in its 48px minimum interactive box, flush
           with the end edge and centered on the 56px box; the text stops 4px before them (end-25) -->
      <div v-if="stepper" :class="FIELD_TRAILING">
        <MIconButton class="pointer-events-auto" icon="remove" :label="locale.decrease" :size="32" :disabled="isDisabled || (min !== undefined && (modelValue ?? 0) <= min)" @click="decrement" />
        <MIconButton class="pointer-events-auto" icon="add" :label="locale.increase" :size="32" :disabled="isDisabled || (max !== undefined && (modelValue ?? 0) >= max)" @click="increment" />
      </div>
    </template>

    <template #after>
      <MFieldMessage v-if="errorMessage || hint" :id="messageId" :error="errorMessage" :hint="hint" />
    </template>
  </MFieldShell>
</template>

<style scoped>
input[type="number"]::-webkit-inner-spin-button,
input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
input[type="number"] {
  -moz-appearance: textfield;
}
</style>

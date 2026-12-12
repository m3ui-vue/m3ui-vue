<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A text field with a formatting mask — built-in presets or a custom pattern where `#` stands for a digit.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `inputmode`, `enterkeyhint`,
 * `maxlength`, `readonly`, `aria-*`, native listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted on every keystroke — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing (only when debounce > 0)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import { computed, ref, useId, watch } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { useDebounce } from '../composables/useDebounce'
import { useLocale } from '../composables/useLocale'
import { FIELD_ICON_BOX, FIELD_TRAILING, vOverflowTitle, type FieldEndInset, type FieldLabelAlignProps } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

export type MaskPreset = 'credit-card' | 'phone' | 'date' | 'time' | 'cpf' | 'cnpj' | 'zip'

const locale = useLocale()
const PRESETS: Record<MaskPreset, string> = {
  'credit-card': '#### #### #### ####',
  phone: '(###) ###-####',
  date: '##/##/####',
  time: '##:##',
  cpf: '###.###.###-##',
  cnpj: '##.###.###/####-##',
  zip: '#####-####',
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<FieldLabelAlignProps & {
    /** Masked value (v-model) */
    modelValue: string
    /** Field label */
    label: string
    /** Mask pattern (# = digit) or a built-in preset name (see `MaskPreset`) */
    mask: string | MaskPreset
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
    /** Show clear button */
    clearable?: boolean
    /**
     * Overrides the auto-detected background color used to cut the floating label out of the outlined border
     */
    fieldBg?: string
    /** Delay (ms) before firing the @debounced event */
    debounce?: number
  }>(),
  {
    tonal: () => globalDefault('MMaskField', 'tonal', false),
    variant: 'filled',
    clearable: false,
    debounce: 0,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [string]; debounced: [string] }>()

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
  setValue: (v) => emit('update:modelValue', v as string),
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

const resolvedMask = computed(() => PRESETS[props.mask as MaskPreset] ?? props.mask)

const { debounced: emitDebounced, cancel: cancelDebounce } = useDebounce((v: string) => emit('debounced', v), props.debounce)

const showClear = computed(() => props.clearable && props.modelValue.length > 0 && !isDisabled.value)

function rawToMasked(raw: string, mask: string): string {
  let result = ''
  let ri = 0
  for (let mi = 0; mi < mask.length && ri < raw.length; mi++) {
    if (mask[mi] === '#') {
      result += raw[ri++]
    } else {
      result += mask[mi]
      if (raw[ri] === mask[mi]) ri++
    }
  }
  return result
}

function maskedToRaw(masked: string): string {
  const mask = resolvedMask.value
  let raw = ''
  for (let i = 0; i < masked.length && i < mask.length; i++) {
    if (mask[i] === '#') raw += masked[i]
  }
  return raw
}

function onInput(e: Event) {
  const input = e.target as HTMLInputElement
  const raw = input.value.replace(/[^\d]/g, '')
  const masked = rawToMasked(raw, resolvedMask.value)
  emit('update:modelValue', masked)
  if (props.debounce > 0) emitDebounced(masked)

  requestAnimationFrame(() => {
    if (inputEl.value) inputEl.value.value = masked
  })
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Backspace' && props.modelValue.length > 0) {
    const raw = maskedToRaw(props.modelValue)
    if (raw.length > 0) {
      e.preventDefault()
      const newRaw = raw.slice(0, -1)
      const masked = rawToMasked(newRaw, resolvedMask.value)
      emit('update:modelValue', masked)
      if (props.debounce > 0) emitDebounced(masked)
      requestAnimationFrame(() => {
        if (inputEl.value) inputEl.value.value = masked
      })
    }
  }
}

const hasTrailing = computed(() => props.clearable)

// The label and the text both stop before the trailing controls
const rightInset = computed<FieldEndInset>(() => (hasTrailing.value ? 'end-13' : 'end-4'))

// The input's own look; the box (padding, border, shape), the label and the affixes come from _MFieldShell
const inputClasses = computed(() => [
  'peer block w-full text-body-large text-on-surface outline-none',
  'transition-[border-color,box-shadow] duration-150',
  'disabled:cursor-not-allowed disabled:text-on-surface/38',
  hasError.value ? 'caret-error' : 'caret-primary',
  'h-14',
])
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
  /** Selects part of its text (e.g. a file name without its extension) */
  setSelectionRange: (start: number, end: number, direction?: 'forward' | 'backward' | 'none') => inputEl.value?.setSelectionRange(start, end, direction),
})
</script>

<template>
  <MFieldShell
    ref="shell"
    v-bind="rootAttrs()"
    :variant="variant"
    :tonal="tonal"
    :label-position="labelPosition"
    :label-always-minimized="labelAlwaysMinimized"
    :label-alignment="labelAlignment"
    :label-expanded-alignment="labelExpandedAlignment"
    :label="label"
    :required="required"
    :input-id="id"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :prefix="prefix"
    :suffix="suffix"
    :has-message="hasMessage"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <input
        :id="id"
        ref="inputEl"
        v-bind="inputAttrs()"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        type="text"
        inputmode="numeric"
        :value="modelValue"
        :disabled="isDisabled"
        :required="required"
        placeholder=" "
        :class="[inputClasses, boxClass, placeholderClass]"
        :style="boxStyle"
        v-overflow-title
        @input="onInput"
        @keydown="onKeydown"
      />
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <!-- Compose's trailing slot: a 48dp box flush with the end edge (see _fieldLayout's FIELD_TRAILING) -->
      <div v-if="showClear" :class="FIELD_TRAILING">
        <span :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
            @click="cancelDebounce(); emit('update:modelValue', '')"
          >
            <MIcon name="close" :size="18" />
          </button>
        </span>
      </div>
    </template>

    <template #after>
      <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
      <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
    </template>
  </MFieldShell>
</template>

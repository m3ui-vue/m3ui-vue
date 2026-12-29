<script lang="ts">
/** A quick option: a duration (a number in the field's `unit`, or text like `'45m'` / `'PT45M'`), or one with its own label */
export type DurationOption = number | string | { value: number | string; label?: string }
</script>

<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * A text field for a length of time, typed as people write it: "1h 30m", "90 min", "1h30", "1.5h", "1:30", ISO 8601
 * "PT1H30M", or the units of the app's language ("2 horas y 15 minutos"). On leaving the field (or Enter) the text is
 * rewritten in the language's own format. v-model is a number in `unit` (minutes by default) or, with `iso`, an ISO
 * 8601 string; it's null while the field is empty or its text isn't a duration, which shows as an error once left.
 *
 * "1:30" is an hour and a half; with `colon="m:ss"` it's a minute and a half. Up and Down step the unit under the
 * caret (the hours in "1h 30m" with the caret on the 1). Not an M3 component; it's the M3 text field.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `enterkeyhint`, `aria-*`,
 * native listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted whenever the duration changes, by typing, the arrows, the buttons or an option — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing (only when debounce > 0). The arrows, buttons and
 *   options only emit `update:modelValue`
 * @event blur Focus left the field, its buttons and options included
 * @slot leading Any content in the leading icon's place, instead of `leading-icon`: a box at least 48dp wide
 */
import { computed, nextTick, ref, useId, watch } from 'vue'
import { checkFieldName } from '../composables/_devWarn'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import { isEmpty, type ValidateOn, type ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MChip from './MChip.vue'
import MIconButton from './MIconButton.vue'
import MFieldShell from './_MFieldShell.vue'
import MFieldMessage from './_MFieldMessage.vue'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { useLocale } from '../composables/useLocale'
import { useDebounce } from '../composables/useDebounce'
import { UNIT_MS, readDuration, writeDuration, type DurationColon, type DurationStyle, type DurationUnit } from '../composables/duration'
import { FIELD_ICON_BOX, FIELD_TRAILING, fieldInputClasses, vOverflowTitle, fieldShellProps, type FieldEndInset, type FieldLabelAlignProps } from '../composables/_fieldLayout'

defineOptions({ inheritAttrs: false })

const locale = useLocale()

const props = withDefaults(
  defineProps<FieldLabelAlignProps & {
    /** The duration (v-model): a number in `unit`, or an ISO 8601 string with `iso`. null when empty */
    modelValue?: number | string | null
    /** Field label */
    label?: string
    /** The unit of v-model's number, of `min` / `max` / `step` / `options`, and of a number typed on its own ("90") */
    unit?: DurationUnit
    /** v-model as an ISO 8601 string (`PT1H30M`) instead of a number */
    iso?: boolean
    /** What a number typed with no unit is, when it isn't `unit` (a v-model in seconds, typed in minutes) */
    bareUnit?: DurationUnit
    /** What "1:30" means: `'h:mm'` an hour and a half, `'m:ss'` a minute and a half. "1:30:00" is always h:mm:ss */
    colon?: DurationColon
    /** How the value is written once left: `narrow` 1h 30m, `short` 1 hr, 30 min, `long` 1 hour, 30 minutes, `digital` 1:30, `iso` PT1H30M */
    format?: DurationStyle
    /** The largest unit written: with `'days'`, 36 hours reads "1d 12h" */
    largest?: 'days' | 'hours' | 'minutes' | 'seconds'
    /** Shortest duration allowed: a number in `unit` or text like `'15m'`. What's typed below it becomes it */
    min?: number | string
    /** Longest duration allowed: a number in `unit` or text like `'8h'`. What's typed above it becomes it */
    max?: number | string
    /**
     * What the arrows and buttons add, a number in `unit` or text like `'15m'`. On a larger unit the arrows add at
     * least one of it (`15m` steps the minutes by 15 and the hours by 1). Default one of the unit under the caret
     */
    step?: number | string
    /** Quick options shown as chips under the field */
    options?: DurationOption[]
    /** Shown while the field is empty and focused (or its label is always small), e.g. `1h 30m` */
    placeholder?: string
    /** Show +/- buttons */
    stepper?: boolean
    /** Show a clear button (not together with `stepper`, whose buttons take its place) */
    clearable?: boolean
    /** Shows the value without letting it change; it can still be focused and copied */
    readonly?: boolean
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
    /** Text before the value, e.g. `max` (Compose's `prefix`), shown while the field is focused or filled */
    prefix?: string
    /** Text after the value, e.g. `a day` (Compose's `suffix`), shown while the field is focused or filled */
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
    /** Native `name`; also the key of this field in its `MForm`'s values, errors and schema */
    name?: string
    /** Supporting text under the field, replaced by an error */
    hint?: string
    /** Disables the field */
    disabled?: boolean
    /** Marks as required — adds a red asterisk after the label */
    required?: boolean
    /** Material Symbol icon */
    leadingIcon?: string
    /** Fills the leading icon (Material Symbols' FILL axis, as `MIcon`'s `filled`): Compose's samples use `Icons.Filled` */
    leadingIconFilled?: boolean
    /**
     * Overrides the auto-detected background color used to cut the floating label out of the outlined border
     */
    fieldBg?: string
    /** Delay (ms) before firing the @debounced event */
    debounce?: number
  }>(),
  {
    tonal: () => globalDefault('MDurationField', 'tonal', false),
    modelValue: null,
    variant: 'filled',
    unit: 'minutes',
    colon: 'h:mm',
    format: 'narrow',
    largest: 'hours',
    min: 0,
    debounce: 0,
  },
)
// Dev mode: a field with no label reads as an unnamed text box
checkFieldName(() => props.label)

const emit = defineEmits<{ blur: []; 'update:modelValue': [value: number | string | null]; debounced: [value: number | string | null] }>()

// Everything below works in milliseconds; the unit only matters at the edges
function toMs(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v * UNIT_MS[props.unit] : null
  return readDuration(v, readOptions.value)?.ms ?? null
}
const readOptions = computed(() => ({ unit: props.unit, bareUnit: props.bareUnit, colon: props.colon, lang: locale.lang }))
const writeOptions = computed(() => ({ unit: props.unit, style: props.format, colon: props.colon, largest: props.largest, lang: locale.lang }))
const toModel = (ms: number | null) => (ms === null ? null : props.iso ? writeDuration(ms, { style: 'iso' }) : ms / UNIT_MS[props.unit])

const modelMs = computed(() => toMs(props.modelValue))
const minMs = computed(() => toMs(props.min))
const maxMs = computed(() => toMs(props.max))
const stepMs = computed(() => { const s = toMs(props.step); return s && s > 0 ? s : null })
function clamp(ms: number): number {
  if (minMs.value !== null && ms < minMs.value) return minMs.value
  if (maxMs.value !== null && ms > maxMs.value) return maxMs.value
  return ms
}

/** The text as typed, while it isn't the value's own format yet; null shows the value */
const draft = ref<string | null>(null)
const shown = computed(() => draft.value ?? (modelMs.value === null ? '' : writeDuration(modelMs.value, writeOptions.value)))
const invalidText = computed(() => !!draft.value?.trim() && !readDuration(draft.value, readOptions.value))

const shell = ref<InstanceType<typeof MFieldShell> | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)

// Text that isn't a duration leaves v-model null, so the field itself has to say it isn't just empty
const textRule: ValidationRule = () => !invalidText.value || locale.durationFieldInvalid
const validation = useFieldValidation({
  value: () => props.modelValue,
  rules: () => {
    const own = props.rules ? (Array.isArray(props.rules) ? props.rules : [props.rules]) : []
    return invalidText.value ? [textRule, ...own] : own
  },
  isEmpty: (v) => !invalidText.value && isEmpty(v),
  required: () => props.required,
  error: () => props.error,
  errorLabel: () => props.errorLabel,
  name: () => props.name,
  validateOn: () => props.validateOn,
  validateDebounce: () => props.validateDebounce,
  disabled: () => props.disabled,
  focus: () => { inputEl.value?.focus() },
  el: () => inputEl.value,
  setValue: (v) => { draft.value = null; emit('update:modelValue', v as number | string | null) },
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const locked = computed(() => isDisabled.value || !!props.readonly)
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

const { debounced: emitDebounced, cancel: cancelDebounce } = useDebounce((v: number | string | null) => emit('debounced', v), props.debounce)

/** The value last sent: a change of v-model to anything else came from outside and replaces what's being typed */
let sent: number | null = modelMs.value
function setMs(ms: number | null) {
  sent = ms
  if (ms !== modelMs.value) emit('update:modelValue', toModel(ms))
}
watch(modelMs, (ms) => {
  if (ms !== sent) draft.value = null
  sent = ms
})

function onInput(e: Event) {
  const text = (e.target as HTMLInputElement).value
  draft.value = text
  const read = readDuration(text, readOptions.value)
  const ms = read ? clamp(read.ms) : null
  setMs(ms)
  if (props.debounce > 0) emitDebounced(toModel(ms))
}

/** Rewrites what was typed in the value's own format; text that isn't a duration stays, to be corrected */
function normalize() {
  if (!invalidText.value) draft.value = null
}

function pick(ms: number | null) {
  if (locked.value) return
  cancelDebounce()
  draft.value = null
  setMs(ms)
}

/** The +/- buttons: `step`, or one of the field's unit */
function stepBy(dir: 1 | -1) {
  if (invalidText.value) return
  pick(clamp((modelMs.value ?? 0) + dir * (stepMs.value ?? UNIT_MS[props.unit])))
}

/** The arrows: the unit under the caret, which stays selected (and shown, even at 0) for the next press */
function stepAtCaret(dir: 1 | -1) {
  const el = inputEl.value
  if (!el || locked.value || invalidText.value) return
  const read = readDuration(el.value, readOptions.value)
  const caret = el.selectionStart ?? el.value.length
  const segment = read?.segments.find((s) => caret <= s.end) ?? read?.segments[read.segments.length - 1]
  const unit = segment?.unit ?? props.bareUnit ?? props.unit
  const size = UNIT_MS[unit]
  const amount = stepMs.value ? Math.ceil(size / stepMs.value) * stepMs.value : size
  const next = clamp((read?.ms ?? 0) + dir * amount)
  cancelDebounce()
  draft.value = writeDuration(next, writeOptions.value, unit === 'weeks' ? 'days' : unit)
  setMs(next)
  nextTick(() => {
    const at = readDuration(el.value, readOptions.value)?.segments
    const s = at?.find((x) => x.unit === unit) ?? at?.[at.length - 1]
    if (s) el.setSelectionRange(s.start, s.numberEnd)
  })
}

function onKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    stepAtCaret(e.key === 'ArrowUp' ? 1 : -1)
  } else if (e.key === 'Enter') normalize()
}

const quick = computed(() =>
  (props.options ?? []).flatMap((o) => {
    const value = typeof o === 'object' ? o.value : o
    const ms = toMs(value)
    if (ms === null) return []
    return [{ ms, label: (typeof o === 'object' && o.label) || writeDuration(ms, writeOptions.value) }]
  }),
)

const showClear = computed(() => !!props.clearable && !props.stepper && !locked.value && shown.value !== '')
// The label and the text both stop before the trailing controls
const rightInset = computed<FieldEndInset>(() => (props.stepper ? 'end-25' : props.clearable ? 'end-13' : 'end-4'))
const hasMessage = computed(() => !!(errorMessage.value || props.hint))
const shellProps = computed(() => fieldShellProps(props, {
  // The chips break an MTextFieldGroup below the field as a message does
  disabled: isDisabled.value, error: hasError.value, rightInset: rightInset.value, hasMessage: hasMessage.value || quick.value.length > 0,
}))
const inputClasses = computed(() => fieldInputClasses(hasError.value))
const inUnit = (ms: number | null) => (ms === null ? undefined : ms / UNIT_MS[props.unit])

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
  /** The `<input>` element */
  inputEl,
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
    :placeholder="!!placeholder"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <!-- A text box whose arrows change a number: a spinbutton, read out in words -->
      <input
        :id="id"
        ref="inputEl"
        type="text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        v-bind="inputAttrs()"
        role="spinbutton"
        :aria-valuenow="inUnit(modelMs)"
        :aria-valuetext="modelMs === null ? undefined : writeDuration(modelMs, { unit, largest, lang: locale.lang, style: 'long' })"
        :aria-valuemin="inUnit(minMs)"
        :aria-valuemax="inUnit(maxMs)"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :aria-readonly="readonly || undefined"
        :aria-required="required || undefined"
        :name="name"
        :value="shown"
        :disabled="isDisabled"
        :readonly="readonly"
        :required="required"
        :placeholder="placeholder || ' '"
        :class="[inputClasses, boxClass, placeholderClass]"
        :style="boxStyle"
        v-overflow-title
        @input="onInput"
        @blur="normalize"
        @keydown="onKeydown"
      />
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <div v-if="stepper" :class="FIELD_TRAILING">
        <MIconButton class="pointer-events-auto" icon="remove" :label="locale.decrease" :size="32" :disabled="locked || (minMs !== null && (modelMs ?? 0) <= minMs)" @click="stepBy(-1)" />
        <MIconButton class="pointer-events-auto" icon="add" :label="locale.increase" :size="32" :disabled="locked || (maxMs !== null && (modelMs ?? 0) >= maxMs)" @click="stepBy(1)" />
      </div>
      <div v-else-if="showClear" :class="FIELD_TRAILING">
        <span :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant outline-none transition-colors hover:bg-on-surface/8 hover:text-on-surface focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary"
            @click="pick(null); inputEl?.focus()"
          >
            <MIcon name="close" :size="18" />
          </button>
        </span>
      </div>
    </template>

    <template #after>
      <MFieldMessage v-if="errorMessage || hint" :id="messageId" :error="errorMessage" :hint="hint" />
      <div v-if="quick.length" role="group" :aria-label="locale.durationFieldOptions" class="flex flex-wrap gap-x-2">
        <MChip
          v-for="(o, i) in quick"
          :key="i"
          type="filter"
          :selected="o.ms === modelMs"
          :disabled="locked"
          @click="pick(clamp(o.ms))"
        >{{ o.label }}</MChip>
      </div>
    </template>
  </MFieldShell>
</template>

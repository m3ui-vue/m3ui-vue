<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Type and press Enter or comma to add a free-form tag. Backspace on an empty input removes the last tag.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `inputmode`, `enterkeyhint`,
 * `maxlength`, `readonly`, `aria-*`, native listeners like `@keydown`) goes on the `<input>`.
 *
 * @event update:modelValue Emitted whenever a tag is added or removed — powers v-model
 * @event debounced Emitted debounce ms after the tag list stops changing (only when debounce > 0)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import { computed, ref, useId, watchEffect } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { useDebounce } from '../composables/useDebounce'
import { useLocale } from '../composables/useLocale'
import { FIELD_ICON_BOX, FIELD_TRAILING_TOP, vOverflowTitle, chipFieldPadding, type FieldEndInset, type FieldLabelAlignProps } from '../composables/_fieldLayout'
import MFieldShell from './_MFieldShell.vue'

const locale = useLocale()
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<FieldLabelAlignProps & {
    /** Array of tags (v-model) */
    modelValue: string[]
    /** Floating label text */
    label?: string
    /** Input placeholder */
    placeholder?: string
    /** Field style */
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
    /** Helper text below field */
    hint?: string
    /** Marks as required — adds a red asterisk after the label */
    required?: boolean
    /** Material Symbol icon name */
    leadingIcon?: string
    /** Fills the leading icon (Material Symbols' FILL axis, as `MIcon`'s `filled`): Compose's samples use `Icons.Filled` */
    leadingIconFilled?: boolean
    /**
     * Overrides the auto-detected background color used to cut the floating label out of the outlined border
     */
    fieldBg?: string
    /** Max number of tags allowed */
    maxTags?: number
    /** Allow duplicate tags */
    duplicates?: boolean
    /** Show a clear-all button */
    clearable?: boolean
    /** Delay (ms) before firing the @debounced event */
    debounce?: number
  }>(),
  {
    tonal: () => globalDefault('MTagInput', 'tonal', false),
    modelValue: () => [],
    variant: 'filled',
    disabled: false,
    required: false,
    duplicates: false,
    clearable: false,
    debounce: 0,
  },
)

const emit = defineEmits<{ blur: []; 'update:modelValue': [string[]]; debounced: [string[]] }>()

const rootEl = ref<HTMLElement | null>(null)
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
  setValue: (v) => emit('update:modelValue', v as string[]),
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const { hasError, message: errorMessage, messageId } = validation
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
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
const focused = ref(false)
const inputValue = ref('')
const fieldEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)

const { debounced: emitDebounced, cancel: cancelDebounce } = useDebounce((v: string[]) => emit('debounced', v), props.debounce)

const hasValue = computed(() => props.modelValue.length > 0)
const canAddMore = computed(() => props.maxTags == null || props.modelValue.length < props.maxTags)

function addTag(raw: string) {
  const tag = raw.trim()
  if (!tag) return
  if (!props.duplicates && props.modelValue.includes(tag)) return
  if (!canAddMore.value) return
  const next = [...props.modelValue, tag]
  emit('update:modelValue', next)
  if (props.debounce > 0) emitDebounced(next)
}

function removeTag(index: number, e?: Event) {
  e?.stopPropagation()
  const next = [...props.modelValue]
  next.splice(index, 1)
  emit('update:modelValue', next)
  if (props.debounce > 0) emitDebounced(next)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    addTag(inputValue.value)
    inputValue.value = ''
  } else if (e.key === 'Backspace' && inputValue.value === '' && props.modelValue.length > 0) {
    removeTag(props.modelValue.length - 1)
  }
}

function onInput(e: Event) {
  const value = (e.target as HTMLInputElement).value
  // Handle comma typed via input event (covers paste with commas too)
  if (value.includes(',')) {
    const parts = value.split(',')
    for (const part of parts.slice(0, -1)) {
      addTag(part)
    }
    inputValue.value = parts[parts.length - 1] ?? ''
  } else {
    inputValue.value = value
  }
}

function onPaste(e: ClipboardEvent) {
  const pasted = e.clipboardData?.getData('text') ?? ''
  if (pasted.includes(',')) {
    e.preventDefault()
    const parts = pasted.split(',')
    for (const part of parts) {
      addTag(part)
    }
  }
}

function onBlur() {
  if (inputValue.value.trim()) {
    addTag(inputValue.value)
    inputValue.value = ''
  }
  focused.value = false
}

function focusInput() {
  if (!isDisabled.value) {
    inputEl.value?.focus()
  }
}

// Chips wrap before the clear button's 48px box (4px before it, as Compose's text); the label stops there too
const rightInset = computed<FieldEndInset>(() => (props.clearable ? 'end-13' : 'end-4'))

const triggerClasses = computed(() => [
  'flex min-h-[56px] w-full min-w-0 items-center gap-1.5 flex-wrap',
  'transition-[border-color,box-shadow] duration-150',
  isDisabled.value ? 'cursor-not-allowed' : 'cursor-text',
].join(' '))
// The box's padding by layout (the rest of the box, the label and the icon come from _MFieldShell)
const shellPadding = computed(() => chipFieldPadding(hasValue.value || focused.value || !!props.labelAlwaysMinimized))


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
// rootEl / fieldEl (the dropdown's anchor, focus-leave) are the shell's root and box. Followed through its exposed
// refs, synchronously: the shell sets them after this component's own refs, and a list opening must find them
const shellRef = ref<InstanceType<typeof MFieldShell> | null>(null)
watchEffect(() => {
  rootEl.value = shellRef.value?.root ?? null
  fieldEl.value = shellRef.value?.field ?? null
}, { flush: 'sync' })
</script>

<template>
  <MFieldShell
    ref="shellRef"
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
    :floated="focused || hasValue"
    :label-active="focused"
    :box-active="focused"
    :has-message="!!(errorMessage || hint)"
    :placeholder="!!placeholder"
    :padding="shellPadding"
    @focusout="onFocusOut"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
      <!-- Trigger field -->
      <div
        :class="[triggerClasses, boxClass]"
        :style="boxStyle"
        @click="focusInput"
      >
        <span
          v-for="(tag, i) in modelValue"
          :key="i"
          class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-label-small"
          :class="isDisabled ? 'bg-on-surface/12 text-on-surface/38' : 'bg-secondary-container text-on-secondary-container'"
        >
          <span v-overflow-title class="min-w-0 truncate">{{ tag }}</span>
          <button
            :aria-label="`${locale.remove} ${tag}`"
            v-if="!isDisabled"
            type="button"
            class="flex h-4 w-4 shrink-0 items-center justify-center rounded-full hover:bg-on-secondary-container/8"
            @click="removeTag(i, $event)"
          >
            <MIcon name="close" :size="12" />
          </button>
        </span>

        <input
          ref="inputEl"
          v-bind="inputAttrs()"
          :id="id"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
          :value="inputValue"
          type="text"
          enterkeyhint="done"
          autocomplete="off"
          :class="[
            'min-w-[60px] flex-1 bg-transparent text-body-large outline-none',
            placeholderClass,
            hasError ? 'caret-error' : 'caret-primary',
            isDisabled ? 'text-on-surface/38' : 'text-on-surface',
          ]"
          :placeholder="!hasValue ? placeholder : ''"
          :disabled="isDisabled"
          :readonly="!canAddMore"
          @input="onInput"
          @keydown="onKeydown"
          @paste="onPaste"
          @focus="focused = true"
          @blur="onBlur"
        />
      </div>
    </template>

    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <!-- Compose's trailing slot: a 48dp box flush with the end edge, on the first row (see _fieldLayout) -->
      <div v-if="clearable && hasValue && !isDisabled" :class="FIELD_TRAILING_TOP">
        <span :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
            @click.stop="cancelDebounce(); emit('update:modelValue', []); inputValue = ''"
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

<script setup lang="ts">
/*
 * Internal (not exported from index.ts): one typed date of the date pickers' input mode, Compose's
 * DateInputTextField: an outlined field labelled "Date" (or "Start date" / "End date" in a range) with the locale's
 * pattern as placeholder. It takes digits only, up to the pattern's eight, and draws the delimiters between the parts
 * as they're typed. Once every digit is in, the date is validated (_dateInput.ts) and the message shows under the
 * field; the value emitted is the date when it passes, null while it's incomplete or wrong.
 */
import { computed, nextTick, ref, watch } from 'vue'
import MTextField from './MTextField.vue'
import { useLocale } from '../composables/useLocale'
import {
  digitsToIso,
  formatDigits,
  isoToDigits,
  validateDateInput,
  type DateInputFormat,
  type DateInputRules,
} from '../composables/_dateInput'

const props = defineProps<{
  /** The date it shows (YYYY-MM-DD): set from outside, it replaces the text (Compose's LaunchedEffect(initialDateMillis)) */
  modelValue: string | null
  label: string
  format: DateInputFormat
  rules: DateInputRules
  /** The resolved BCP 47 locale */
  locale: string
}>()

const emit = defineEmits<{ 'update:modelValue': [iso: string | null] }>()
const t = useLocale()

const digits = ref(props.modelValue ? isoToDigits(props.modelValue, props.format) : '')
const text = computed(() => formatDigits(digits.value, props.format))

watch(() => props.modelValue, (iso) => {
  if (iso && isoToDigits(iso, props.format) !== digits.value) digits.value = isoToDigits(iso, props.format)
})

// The message only once every digit is in, as Compose's errorText
const error = computed(() => {
  if (digits.value.length !== props.format.length) return ''
  return validateDateInput(digitsToIso(digits.value, props.format), props.format, props.rules, {
    invalidPattern: t.dateInputInvalidPattern,
    invalidYearRange: t.dateInputInvalidYearRange,
    notAllowed: t.dateInputNotAllowed,
    invalidRange: t.dateRangeInputInvalid,
  }, props.locale)
})

const field = ref<InstanceType<typeof MTextField> | null>(null)

// The value the field says: a date that passes, else null (DateInputTransformation's onDateSelectionChange)
function commit() {
  if (digits.value.length !== props.format.length) return emit('update:modelValue', null)
  const iso = digitsToIso(digits.value, props.format)
  emit('update:modelValue', iso && !error.value ? iso : null)
}

const countDigits = (s: string) => s.replace(/\D/g, '').length

function onInput(raw: string) {
  const input = field.value?.inputEl as HTMLInputElement | undefined
  const caret = input?.selectionStart ?? raw.length
  let next = raw.replace(/\D/g, '')
  let digitsBefore = countDigits(raw.slice(0, caret))
  // Backspace over a drawn delimiter removed no digit: take the digit before it, as deleting it in Compose's buffer
  if (raw.length < text.value.length && next === digits.value && digitsBefore > 0) {
    next = next.slice(0, digitsBefore - 1) + next.slice(digitsBefore)
    digitsBefore--
  }
  // More digits than the pattern has: the edit is refused (Compose's revertAllChanges)
  if (next.length > props.format.length) {
    next = digits.value
    digitsBefore = Math.min(digitsBefore, next.length)
  }
  digits.value = next
  commit()
  // The field shows `text` again (the same string when nothing changed): put the caret back after the same digits
  nextTick(() => {
    if (!input) return
    if (input.value !== text.value) input.value = text.value
    let pos = 0
    for (let seen = 0; pos < text.value.length && seen < digitsBefore; pos++) if (/\d/.test(text.value[pos]!)) seen++
    // Past a delimiter drawn right after the caret, so typing goes on into the next part
    if (digitsBefore > 0 && text.value[pos] === props.format.delimiter) pos++
    if (document.activeElement === input) input.setSelectionRange(pos, pos)
  })
}

defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <MTextField
    ref="field"
    :model-value="text"
    variant="outlined"
    :label="label"
    :placeholder="format.pattern"
    :error="error || false"
    inputmode="numeric"
    autocomplete="off"
    spellcheck="false"
    :aria-label="`${label}, ${format.pattern}`"
    @update:model-value="onInput(String($event))"
  />
</template>

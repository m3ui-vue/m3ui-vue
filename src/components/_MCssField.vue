<script setup lang="ts" generic="T">
/**
 * Internal: a value shown as CSS that can be typed or pasted back, with a copy button (MCurveEditor, MGradientEditor).
 * What's typed is applied as soon as it reads as a value; the text is only rewritten (or called wrong) on leaving.
 */
import { ref, watch } from 'vue'
import MCopyButton from './MCopyButton.vue'
import MTextField from './MTextField.vue'

const props = defineProps<{
  label: string
  /** The value as CSS */
  css: string
  /** Reads typed text; without it the field only shows and copies */
  parse?: (text: string) => T | null
  /** Shown when the text can't be read */
  invalid?: string
  hint?: string
  disabled?: boolean
}>()
const emit = defineEmits<{ apply: [value: T] }>()

const draft = ref<string | null>(null)
const error = ref(false)
let focused = false

function onInput(text: string) {
  if (!props.parse || props.disabled) return
  draft.value = text
  error.value = false
  const value = props.parse(text)
  if (value) emit('apply', value)
}

function settle() {
  if (draft.value === null || !props.parse) return
  if (props.parse(draft.value)) draft.value = null
  else error.value = true
}

function onFocus() {
  focused = true
}
function onBlur() {
  focused = false
  settle()
}

// The value changed some other way (a drag, a preset): what was typed is out of date
watch(() => props.css, () => {
  if (focused) return
  draft.value = null
  error.value = false
})
</script>

<template>
  <MTextField
    class="[&_input]:font-mono"
    variant="outlined"
    :label="label"
    :model-value="draft ?? css"
    :error="error ? invalid || true : false"
    :hint="hint"
    :disabled="disabled"
    :readonly="!parse || undefined"
    spellcheck="false"
    autocomplete="off"
    autocapitalize="off"
    @update:model-value="onInput"
    @focus="onFocus"
    @blur="onBlur"
    @keydown.enter="settle"
  >
    <template #trailing>
      <MCopyButton :value="css" :disabled="disabled" />
    </template>
  </MTextField>
</template>

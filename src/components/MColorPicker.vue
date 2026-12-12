<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * An outlined field that opens a color picker in a dropdown: saturation/brightness area, hue (and optional
 * opacity) slider, eyedropper, HEX/RGB/HSL fields, recent colors and preset swatches. Updates the value live
 * while picking.
 *
 * @event update:modelValue Emitted with the picked color, live while dragging or typing.
 */
import MPortal from './_MPortal.vue'
import MColorPickerModal from './MColorPickerModal.vue'
import { nextTick, ref, watch, watchEffect } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MColorPanel from './_MColorPanel.vue'
import MPickerTrigger from './_MPickerTrigger.vue'
import type { PickerFieldProps } from '../composables/_fieldLayout'
import { useLocale } from '../composables/useLocale'
import { useDropdownPopup } from '../composables/_useDropdownPopup'
import { defaultColorPresets, normalizeHex, pushRecentColor } from '../composables/_colorUtils'

const props = withDefaults(defineProps<PickerFieldProps & {
  /** Selected color in hex format (v-model). `#rrggbb`, or `#rrggbbaa` when `alpha` is on and the color isn't opaque. */
  modelValue: string
  /** Field label */
  label?: string
  /** Preset color swatches shown in the panel */
  presets?: string[]
  /** Adds an opacity slider and an alpha channel to the value */
  alpha?: boolean
  /** Remember picked colors and show them above the presets (stored in localStorage, shared by every picker). */
  recent?: boolean
  /** How many recent colors to keep. */
  recentLimit?: number
  /** Show a button to pick a color from the screen, where the browser supports it (Chrome, Edge). */
  eyedropper?: boolean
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
  /** How it opens: a panel under the field (`docked`), or the same picker as a dialog (`modal`, its `MColorPickerModal`) */
  mode?: 'docked' | 'modal'
  /** The dialog's title (`mode="modal"`); defaults to the label, then the locale's "Select color" */
  dialogTitle?: string
}>(), {
  tonal: () => globalDefault('MColorPicker', 'tonal', false),
  presets: () => defaultColorPresets,
  alpha: false,
  recent: true,
  recentLimit: 7,
  eyedropper: true,
})

const emit = defineEmits<{ blur: []; 'update:modelValue': [string] }>()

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
  focus: () => { buttonEl.value?.focus() },
  el: () => buttonEl.value,
  setValue: (v) => emit('update:modelValue', v as string),
})
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled
const { hasError, message: errorMessage, messageId } = validation
const t = useLocale()

const open = ref(false)
const trigger = ref<InstanceType<typeof MPickerTrigger> | null>(null)
// The field's box (the panel's anchor) and its button, mirrored as soon as the trigger has rendered them
const triggerEl = ref<HTMLElement | null>(null)
const buttonEl = ref<HTMLButtonElement | null>(null)
watchEffect(() => {
  triggerEl.value = trigger.value?.field ?? null
  buttonEl.value = trigger.value?.button ?? null
}, { flush: 'sync' })
const panelEl = ref<HTMLElement | null>(null)
const colorPanel = ref<InstanceType<typeof MColorPanel> | null>(null)

// The value when the panel opened: shown as the "before" half of the preview, and compared on close to
// decide whether the color goes into the recents
const original = ref('')

function close(refocus = false) {
  if (!open.value) return
  open.value = false
  if (refocus) buttonEl.value?.focus()
}

// Under the field (above it when it doesn't fit), following it while open; a click outside closes it, and Escape, or a
// back button, closes it and gives the focus back to the field, before a dialog around it
const { style: dropPos, place } = useDropdownPopup({
  open: () => open.value && props.mode !== 'modal',
  anchor: triggerEl,
  popup: panelEl,
  close: () => close(),
  escape: () => close(true),
})

function onPanelKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    close(true)
  }
}

// The panel is teleported to <body>, so tabbing out of it lands outside the field: close when focus leaves
function onPanelFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (!to || panelEl.value?.contains(to) || triggerEl.value?.contains(to)) return
  close()
}

// In a dialog (mode="modal") MColorPickerModal keeps the original and the recent colors itself
watch(open, async (v) => {
  if (props.mode === 'modal') return
  if (v) {
    original.value = normalizeHex(props.modelValue)
    await nextTick()
    place()
    colorPanel.value?.focus()
  } else {
    const picked = normalizeHex(props.modelValue)
    if (props.recent && picked && picked !== original.value) pushRecentColor(picked, props.recentLimit)
  }
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

// Last: it watches `open`, declared above
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
  validation.onBlur()
  emit('blur')
}, () => open.value)
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-1" @focusout="onFocusOut">
    <MPickerTrigger
      ref="trigger"
      :label="label"
      :required="required"
      :tonal="tonal"
      :variant="variant"
      :label-position="labelPosition"
      :label-alignment="labelAlignment"
      :disabled="isDisabled"
      :error="hasError"
      :open="open"
      :value="modelValue"
      value-class="font-mono"
      :gap="3"
      native-disabled
      :error-message="errorMessage"
      :hint="hint"
      :message-id="messageId"
      :field-bg="fieldBg"
      @toggle="open = !open"
    >
      <template #leading>
        <span
          class="m3-cp-swatch h-6 w-6 shrink-0 rounded-full"
          :class="isDisabled ? 'opacity-38' : ''"
          :style="{ background: `linear-gradient(${modelValue}, ${modelValue}), repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 0 0 / 8px 8px` }"
        />
      </template>
      <template #trailing>
        <MIcon
          name="palette"
          :size="24"
          class="shrink-0 transition-colors"
          :class="isDisabled ? 'text-on-surface/38' : open ? (hasError ? 'text-error' : 'text-primary') : 'text-on-surface-variant'"
        />
      </template>
    </MPickerTrigger>

    <MPortal>
      <Transition name="m3-cp-drop">
        <div
          v-if="open && mode !== 'modal'"
          ref="panelEl"
          role="dialog"
          :aria-label="label || t.selectColor"
          class="fixed z-500 w-[312px] max-w-[calc(100vw-16px)] rounded-lg bg-surface-container p-4 shadow-elevation-2"
          :style="dropPos"
          @keydown="onPanelKeydown"
          @focusout="onPanelFocusOut"
        >
          <MColorPanel
            ref="colorPanel"
            :model-value="modelValue"
            :presets="presets"
            :alpha="alpha"
            :recent="recent"
            :eyedropper="eyedropper"
            :original="original"
            @update:model-value="emit('update:modelValue', $event)"
          />
        </div>
      </Transition>
    </MPortal>
    <!-- mode="modal": the picker's dialog instead of the panel -->
    <MColorPickerModal
      v-if="mode === 'modal'"
      :show="open"
      :model-value="modelValue"
      :presets="presets"
      :alpha="alpha"
      :recent="recent"
      :recent-limit="recentLimit"
      :eyedropper="eyedropper"
      :title="dialogTitle || label || undefined"
      @update:show="open = $event"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>

<style scoped>
.m3-cp-swatch {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-on-surface) 12%, transparent);
}
.m3-cp-drop-enter-active {
  transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1), transform 250ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-cp-drop-leave-active {
  transition: opacity 100ms ease, transform 100ms ease;
}
.m3-cp-drop-enter-from,
.m3-cp-drop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>

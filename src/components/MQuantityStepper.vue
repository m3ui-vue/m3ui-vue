<script setup lang="ts">
/**
 * A compact quantity stepper, "− 2 +" in a pill, for cart lines and product cards. The number can be typed (it's a
 * spinbutton: arrows step, Page Up / Down step ten, Home / End go to the limits), and with `removable` the − turns
 * into a delete button at the minimum, which emits `remove`. Not an M3 spec component: icon buttons on a tonal,
 * outlined or filled pill.
 *
 * @event update:modelValue The new quantity, clamped to `min`…`max` and rounded to `step`
 * @event remove The delete button at the minimum was pressed (`removable`)
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import MIconButton from './MIconButton.vue'

const props = withDefaults(defineProps<{
  modelValue: number
  min?: number
  max?: number
  step?: number
  /** At the minimum, the − becomes a delete button that emits `remove` (a cart line's quantity going to zero) */
  removable?: boolean
  /** The pill: secondary-container, an outline, or primary */
  variant?: 'tonal' | 'outlined' | 'filled'
  /** 32 or 40px tall */
  size?: 'sm' | 'md'
  disabled?: boolean
  /** What the number is the quantity of, for assistive technology (default: the locale's "Quantity") */
  label?: string
}>(), {
  min: 1,
  max: Infinity,
  step: 1,
  removable: false,
  variant: 'tonal',
  size: 'md',
  disabled: false,
  label: undefined,
})
const emit = defineEmits<{ 'update:modelValue': [value: number]; remove: [] }>()
const locale = useLocale()

const draft = ref(String(props.modelValue))
watch(() => props.modelValue, (v) => { draft.value = String(v) })

function clamp(v: number) {
  const stepped = props.min + Math.round((v - props.min) / props.step) * props.step
  // Steps like 0.1 add float noise: keep the step's own decimals
  const decimals = (String(props.step).split('.')[1] ?? '').length
  return Math.min(props.max, Math.max(props.min, Number(stepped.toFixed(decimals))))
}
function set(v: number) {
  const next = clamp(v)
  draft.value = String(next)
  if (next !== props.modelValue) emit('update:modelValue', next)
}
const atMin = computed(() => props.modelValue <= props.min)
const atMax = computed(() => props.modelValue >= props.max)
const removing = computed(() => props.removable && atMin.value)

function decrease() {
  if (removing.value) emit('remove')
  else set(props.modelValue - props.step)
}
function commit() {
  const n = Number(draft.value.replace(',', '.'))
  if (draft.value.trim() === '' || Number.isNaN(n)) draft.value = String(props.modelValue)
  else set(n)
}
function onKeydown(e: KeyboardEvent) {
  const big = props.step * 10
  const keys: Record<string, () => void> = {
    ArrowUp: () => set(props.modelValue + props.step),
    ArrowDown: () => set(props.modelValue - props.step),
    PageUp: () => set(props.modelValue + big),
    PageDown: () => set(props.modelValue - big),
    Home: () => set(props.min),
    End: () => { if (Number.isFinite(props.max)) set(props.max) },
    Enter: commit,
  }
  const run = keys[e.key]
  if (!run) return
  e.preventDefault()
  run()
}

const COLORS = {
  tonal: 'bg-secondary-container text-on-secondary-container',
  outlined: 'border border-outline-variant text-on-surface',
  filled: 'bg-primary text-on-primary',
} as const
const buttonSize = computed(() => (props.size === 'sm' ? 'xs' : 'sm'))
</script>

<template>
  <div
    class="m3-quantity-stepper inline-flex items-center rounded-full"
    :class="[COLORS[variant], size === 'sm' ? 'h-8' : 'h-10', disabled ? 'opacity-38' : '']"
    :data-variant="variant"
  >
    <MIconButton
      :icon="removing ? 'delete' : 'remove'"
      :label="removing ? locale.remove : locale.commerceDecrease"
      :size="buttonSize"
      :disabled="disabled || (atMin && !removable)"
      content-color="currentColor"
      class="m3-quantity-stepper-dec"
      @click="decrease"
    />
    <input
      v-model="draft"
      class="m3-quantity-stepper-input min-w-0 bg-transparent text-center font-medium tabular-nums outline-none"
      :class="size === 'sm' ? 'text-label-large' : 'text-title-medium'"
      :style="{ width: `${Math.max(2, draft.length) + 0.5}ch` }"
      type="text"
      inputmode="decimal"
      role="spinbutton"
      :aria-label="label ?? locale.commerceQuantity"
      :aria-valuenow="modelValue"
      :aria-valuemin="min"
      :aria-valuemax="Number.isFinite(max) ? max : undefined"
      :disabled="disabled"
      @keydown="onKeydown"
      @blur="commit"
      @focus="($event.target as HTMLInputElement).select()"
    />
    <MIconButton
      icon="add"
      :label="locale.commerceIncrease"
      :size="buttonSize"
      :disabled="disabled || atMax"
      content-color="currentColor"
      class="m3-quantity-stepper-inc"
      @click="set(modelValue + step)"
    />
  </div>
</template>

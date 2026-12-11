<script setup lang="ts">
/**
 * Internal (MPropertyGrid): the built-in editor of one property. Comfortable density uses the lib's fields through
 * the shared field registry (the same inputs MFormRenderer renders); compact density draws design-tool sized boxes
 * (32px, a native control inside) for text, numbers, vectors, selects, dates and colors, and keeps the lib's
 * switch, slider and segmented button. With `readonly` it shows the value as text. With `mixed` (several objects
 * whose value differs) the fields show a `—` placeholder (the row draws one beside the rest) and screen readers hear "Mixed".
 */
import { computed, inject } from 'vue'
import MSwitch from './MSwitch.vue'
import MSlider from './MSlider.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MNumberField from './MNumberField.vue'
import MIcon from './MIcon.vue'
import { fieldControl, toNumber } from '../composables/_fieldRegistry'
import { MIXED, PROPERTY_GRID_KEY, formatValue, propertyOptions } from '../composables/_propertyGrid'
import { useLocale } from '../composables/useLocale'
import type { PropertyField, PropertyType } from './MPropertyGrid.vue'

const props = defineProps<{
  type: PropertyType
  field: PropertyField
  value: unknown
  label: string
  disabled: boolean
  readonly: boolean
  invalid: boolean
  density: 'comfortable' | 'compact'
  inputId: string
  labelId: string
  describedBy?: string
  /** The value differs across the edited objects */
  mixed?: boolean
}>()

const emit = defineEmits<{ update: [value: unknown] }>()

const compact = computed(() => props.density === 'compact')
const t = useLocale()
const mixedId = computed(() => `${props.inputId}-mixed`)
const described = computed(() => [props.describedBy, props.mixed ? mixedId.value : ''].filter(Boolean).join(' ') || undefined)
const placeholder = computed(() => (props.mixed ? MIXED : props.field.placeholder))
const grid = inject(PROPERTY_GRID_KEY, null)
const variant = computed(() => grid?.variant() ?? 'outlined')
const tonal = computed(() => grid?.tonal() ?? false)
const options = computed(() => propertyOptions(props.field.options))
const min = computed(() => toNumber(props.field.min))
const max = computed(() => toNumber(props.field.max))

// ── Numbers ──────────────────────────────────────────────────────────────────────────────────────────
const clamp = (n: number) => Math.min(max.value ?? Infinity, Math.max(min.value ?? -Infinity, n))
function parseNumber(raw: string): number | undefined {
  if (raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? clamp(n) : undefined
}
function onNumberInput(e: Event) {
  const n = parseNumber((e.target as HTMLInputElement).value)
  if (n !== undefined && n !== props.value) emit('update', n)
}
// On leaving, an empty or out-of-range entry shows the value again
function onNumberChange(e: Event) {
  const input = e.target as HTMLInputElement
  const n = parseNumber(input.value)
  if (n === undefined) input.value = props.value == null ? '' : String(props.value)
  else input.value = String(n)
}

/** A slider's value with its unit: `90°`, `50%`, `12 px` */
const withUnit = (v: unknown) => `${typeof v === 'number' ? v : (min.value ?? 0)}${/^[°%]/.test(props.field.unit ?? '') ? '' : ' '}${props.field.unit}`

// ── Vectors: an object ({ x, y }) or an array ([x, y]) ───────────────────────────────────────────────
const components = computed<string[]>(() => {
  if (props.field.components?.length) return props.field.components
  const v = props.value
  if (Array.isArray(v)) return v.map((_, i) => ['x', 'y', 'z', 'w'][i] ?? String(i))
  if (v && typeof v === 'object') return Object.keys(v)
  return ['x', 'y']
})
function component(i: number): number | null {
  const v = props.value
  const n = Array.isArray(v) ? v[i] : v && typeof v === 'object' ? (v as Record<string, unknown>)[components.value[i]!] : undefined
  return typeof n === 'number' ? n : null
}
function setComponent(i: number, n: number | null) {
  if (n === null || n === component(i)) return
  const v = props.value
  if (Array.isArray(v)) {
    const copy = v.slice()
    copy[i] = n
    emit('update', copy)
  } else emit('update', { ...(v && typeof v === 'object' ? v : {}), [components.value[i]!]: n })
}
const componentId = (i: number) => `${props.inputId}-c${i}`

// ── Colors ───────────────────────────────────────────────────────────────────────────────────────────
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
/** `<input type="color">` only takes #rrggbb */
const swatchValue = computed(() => {
  const v = typeof props.value === 'string' ? props.value : ''
  if (/^#[0-9a-f]{3,4}$/i.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  if (/^#[0-9a-f]{6}/i.test(v)) return v.slice(0, 7)
  return '#000000'
})
function onHex(e: Event) {
  const input = e.target as HTMLInputElement
  let v = input.value.trim()
  if (v && !v.startsWith('#')) v = `#${v}`
  if (HEX.test(v)) emit('update', v.toLowerCase())
  else input.value = String(props.value ?? '')
}

// ── Selects: the native <select> holds indexes, so values keep their type ──────────────────────────
const selectedIndex = computed(() => String(options.value.findIndex((o) => o.value === props.value)))
function onSelect(e: Event) {
  const o = options.value[Number((e.target as HTMLSelectElement).value)]
  if (o) emit('update', o.value)
}

// ── Comfortable: the lib's field for the type ───────────────────────────────────────────────────────
const REGISTRY: Partial<Record<PropertyType, string>> = {
  text: 'text', number: 'number', select: 'select', date: 'date', slider: 'slider', boolean: 'switch', color: 'color',
}
const control = computed(() => {
  const kind = REGISTRY[props.type]
  if (!kind) return null
  const f = props.field
  const c = fieldControl({ type: kind, disabled: props.disabled, placeholder: f.placeholder, options: propertyOptions(f.options), min: f.min, max: f.max, step: f.step, variant: variant.value, tonal: tonal.value })
  const extra: Record<string, unknown> = { label: undefined }
  if (kind === 'text' || kind === 'number' || kind === 'select') {
    extra.variant = variant.value
    extra.suffix = f.unit
    extra.error = props.invalid
  }
  if (kind === 'number') extra.label = ''
  if (props.mixed && kind === 'text') extra.placeholder = MIXED
  if (kind === 'select') extra.clearable = false
  if (kind === 'date') extra.clearable = false
  return { is: c.is, props: { ...c.props, ...extra } }
})
// Fields whose native control takes the label's `for`; the rest are named by a group around them
const labelable = computed(() => ['text', 'number', 'select', 'boolean'].includes(props.type))

const readonlyClass = computed(() => {
  const v = props.value
  if (v === null || v === undefined) return 'italic text-on-surface-variant'
  if (typeof v === 'number') return 'font-mono text-primary'
  if (typeof v === 'boolean') return 'font-mono text-tertiary'
  return 'text-on-surface'
})
const shown = computed(() => (props.mixed ? MIXED : props.field.format ? props.field.format(props.value) : formatValue(props.value)))
const isColor = computed(() => typeof props.value === 'string' && HEX.test(props.value))

const box = computed(() => [
  'm3-property-grid__box flex h-8 min-w-0 items-center gap-1 bg-surface-container-highest px-2 text-body-small text-on-surface',
  tonal.value ? 'rounded-md' : 'rounded-xs',
  'outline-offset-0 focus-within:outline-2 focus-within:outline-primary',
  props.invalid ? 'outline-2 outline-error' : '',
  props.disabled ? 'opacity-38 pointer-events-none' : '',
])
const inputClass = 'min-w-0 flex-1 bg-transparent text-body-small text-on-surface outline-none placeholder:text-on-surface-variant'
</script>

<template>
  <!-- Readonly: the value as text, in the label's name -->
  <output
    v-if="readonly"
    :id="inputId"
    :aria-labelledby="labelId"
    :aria-describedby="described"
    class="m3-property-grid__value flex min-w-0 items-center gap-2 break-all"
    :class="[compact ? 'min-h-8 text-body-small' : 'min-h-10 text-body-medium', readonlyClass]"
  >
    <span v-if="isColor" class="size-4 shrink-0 rounded-xs border border-outline-variant" :style="{ background: value as string }" aria-hidden="true" />
    <template v-if="type === 'vector' && value && typeof value === 'object'">
      <span v-for="(c, i) in components" :key="c" class="font-mono text-primary"><span class="text-on-surface-variant">{{ c }}</span> {{ component(i) }}</span>
    </template>
    <span v-else>{{ shown }}</span>
  </output>

  <!-- Switch, slider, segmented: the lib's own in both densities -->
  <MSwitch
    v-else-if="type === 'boolean'"
    :id="inputId"
    :model-value="!!value"
    :disabled="disabled"
    :aria-labelledby="labelId"
    :aria-describedby="described"
    @update:model-value="emit('update', $event)"
  />
  <div v-else-if="type === 'slider'" role="group" :aria-labelledby="labelId" class="flex min-w-0 items-center gap-2">
    <MSlider
      class="min-w-0 flex-1"
      :model-value="typeof value === 'number' ? value : (min ?? 0)"
      :min="min ?? 0"
      :max="max ?? 100"
      :step="field.step ?? 1"
      :disabled="disabled"
      :aria-labelledby="labelId"
      :show-value="!compact && !field.unit"
      @update:model-value="emit('update', $event)"
    />
    <!-- Comfortable with a unit: the value and its unit beside the track (the slider's own readout has no unit) -->
    <span v-if="!compact && field.unit" class="m3-property-grid__slider-value shrink-0 tabular-nums text-label-large text-on-surface-variant">{{ withUnit(value) }}</span>
    <span v-if="compact" :class="box" class="w-16 shrink-0">
      <input
        :id="inputId"
        :class="inputClass"
        class="m3-property-grid__number"
        type="number"
        :value="value"
        :min="min"
        :max="max"
        :step="field.step ?? 1"
        :disabled="disabled"
        :aria-labelledby="labelId"
        :aria-describedby="described"
        @input="onNumberInput"
        @change="onNumberChange"
      >
      <span v-if="field.unit" class="shrink-0 text-on-surface-variant">{{ field.unit }}</span>
    </span>
  </div>
  <div v-else-if="type === 'segmented'" role="group" :aria-labelledby="labelId" :aria-describedby="described" class="min-w-0">
    <MSegmentedButton
      :model-value="value as string | number"
      :options="options.map((o) => ({ value: o.value as string | number, label: o.label, icon: o.icon, disabled: disabled || o.disabled }))"
      :density="compact ? 'compact' : 'default'"
      @update:model-value="emit('update', $event)"
    />
  </div>

  <!-- Vector: a number per component -->
  <div v-else-if="type === 'vector'" role="group" :aria-labelledby="labelId" :aria-describedby="described" class="flex min-w-0 gap-2">
    <template v-if="compact">
      <span v-for="(c, i) in components" :key="c" :class="box" class="flex-1">
        <span :id="componentId(i) + '-l'" class="shrink-0 text-label-small uppercase text-on-surface-variant" aria-hidden="false">{{ c }}</span>
        <input
          :id="i === 0 ? inputId : componentId(i)"
          :class="inputClass"
          class="m3-property-grid__number"
          type="number"
          :value="component(i)"
          :min="min"
          :max="max"
          :step="field.step ?? 1"
          :disabled="disabled"
          :aria-labelledby="`${labelId} ${componentId(i)}-l`"
          :data-component="c"
          :placeholder="mixed && component(i) === null ? MIXED : undefined"
          @input="(e) => { const n = parseNumber((e.target as HTMLInputElement).value); if (n !== undefined) setComponent(i, n) }"
          @change="onNumberChange"
        >
      </span>
    </template>
    <template v-else>
      <!-- No +/- buttons: two or three of them share one editor column, the value needs the room -->
      <MNumberField
        v-for="(c, i) in components"
        :id="i === 0 ? inputId : componentId(i)"
        :key="c"
        class="min-w-0 flex-1"
        :variant="variant"
        :tonal="tonal"
        :label="c.toUpperCase()"
        :stepper="false"
        :model-value="component(i)"
        :min="min"
        :max="max"
        :step="field.step"
        :suffix="field.unit"
        :disabled="disabled"
        :data-component="c"
        @update:model-value="setComponent(i, $event)"
      />
    </template>
  </div>

  <!-- Compact: design-tool boxes -->
  <template v-else-if="compact">
    <span v-if="type === 'number'" :class="box">
      <input
        :id="inputId"
        :class="inputClass"
        class="m3-property-grid__number"
        type="number"
        :value="value"
        :min="min"
        :max="max"
        :step="field.step ?? 1"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-invalid="invalid || undefined"
        :aria-describedby="described"
        @input="onNumberInput"
        @change="onNumberChange"
      >
      <span v-if="field.unit" class="shrink-0 text-on-surface-variant">{{ field.unit }}</span>
    </span>
    <span v-else-if="type === 'select'" :class="box" class="relative pe-1">
      <select
        :id="inputId"
        :class="inputClass"
        class="cursor-pointer appearance-none pe-5"
        :value="selectedIndex"
        :disabled="disabled"
        :aria-invalid="invalid || undefined"
        :aria-describedby="described"
        @change="onSelect"
      >
        <option v-if="selectedIndex === '-1'" value="-1" disabled>{{ placeholder ?? '' }}</option>
        <option v-for="(o, i) in options" :key="i" :value="String(i)" :disabled="o.disabled">{{ o.label }}</option>
      </select>
      <MIcon name="arrow_drop_down" :size="18" class="pointer-events-none absolute end-1 text-on-surface-variant" />
    </span>
    <span v-else-if="type === 'date'" :class="box">
      <input
        :id="inputId"
        :class="inputClass"
        type="date"
        :value="value ?? ''"
        :min="typeof field.min === 'string' ? field.min : undefined"
        :max="typeof field.max === 'string' ? field.max : undefined"
        :disabled="disabled"
        :aria-invalid="invalid || undefined"
        :aria-describedby="described"
        @change="emit('update', ($event.target as HTMLInputElement).value || null)"
      >
    </span>
    <span v-else-if="type === 'color'" :class="box" role="group" :aria-labelledby="labelId">
      <span class="relative size-5 shrink-0 overflow-hidden rounded-xs border border-outline-variant" :style="{ background: (value as string) || 'transparent' }">
        <input
          type="color"
          class="absolute inset-0 size-full cursor-pointer opacity-0"
          :value="swatchValue"
          :disabled="disabled"
          :aria-labelledby="labelId"
          @input="emit('update', ($event.target as HTMLInputElement).value)"
        >
      </span>
      <input
        :id="inputId"
        :class="inputClass"
        class="font-mono uppercase"
        type="text"
        spellcheck="false"
        :placeholder="mixed ? MIXED : undefined"
        :value="value ?? ''"
        :disabled="disabled"
        :aria-labelledby="labelId"
        :aria-invalid="invalid || undefined"
        :aria-describedby="described"
        @change="onHex"
        @keydown.enter="onHex"
      >
    </span>
    <span v-else :class="box">
      <input
        :id="inputId"
        :class="inputClass"
        type="text"
        :value="value ?? ''"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-invalid="invalid || undefined"
        :aria-describedby="described"
        @input="emit('update', ($event.target as HTMLInputElement).value)"
      >
      <span v-if="field.unit" class="shrink-0 text-on-surface-variant">{{ field.unit }}</span>
    </span>
  </template>

  <!-- Comfortable: the lib's field from the shared registry -->
  <div v-else-if="control" :role="labelable ? undefined : 'group'" :aria-labelledby="labelable ? undefined : labelId" class="min-w-0">
    <component
      :is="control.is"
      v-bind="control.props"
      :id="inputId"
      class="w-full"
      :model-value="type === 'text' ? (value ?? '') : value"
      :aria-labelledby="labelId"
      :aria-describedby="described"
      @update:model-value="emit('update', $event)"
    />
  </div>
  <output v-else :id="inputId" :aria-labelledby="labelId" class="text-body-medium text-on-surface">{{ shown }}</output>

  <!-- Mixed: what screen readers hear (the row draws a dash beside controls that have no placeholder) -->
  <span v-if="mixed" :id="mixedId" class="sr-only">{{ t.propertyMixed }}</span>
</template>

<style>
/* Number boxes: no spinner arrows (the arrow keys still step) */
.m3-property-grid__number { appearance: textfield; -moz-appearance: textfield; }
.m3-property-grid__number::-webkit-inner-spin-button,
.m3-property-grid__number::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
</style>

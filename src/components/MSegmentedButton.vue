<script lang="ts">
export interface SegmentedOption<V extends string | number = string | number> {
  value: V
  label: string
  icon?: string
  disabled?: boolean
}
</script>

<script setup lang="ts" generic="V extends string | number, M extends V | V[] = V">
/**
 * A row of joined segments for choosing between a small set of related options — single or multi select.
 *
 * @event update:modelValue Emitted on selection change — powers v-model
 * @event blur Emitted when focus leaves the segments
 */
import { MIN_INTERACTIVE_BLOCK, TOUCH_TARGET, minInteractiveVars } from '../composables/_touchTarget'
import { vRipple } from '../directives/vRipple'
import { vTooltip } from '../directives/vTooltip'
import { computed, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import { DEFAULT_EFFECTS, FAST_SPATIAL, type SpringSpec } from '../composables/_useSpring'
import { playSamples, prefersReducedMotion, SAMPLE_MS, sampleAt, sampleSpring } from '../composables/_springAnimation'
import { isRtl } from '../composables/_rtl'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'

const props = withDefaults(defineProps<{
  /** Selected value, or values with `multiSelect` (v-model); typed after the options' values */
  modelValue: M
  /** The options to choose from; see `SegmentedOption`. */
  options: SegmentedOption<V>[]
  /** Allow multiple selections */
  multiSelect?: boolean
  /** Button density */
  density?: 'default' | 'comfortable' | 'compact'
  /** Selected segment color */
  color?: 'primary' | 'secondary' | 'tertiary'
  /** Error state. A string is also the message */
  error?: boolean | string
  /** Error message shown when `error` is true */
  errorLabel?: string
  /** Inside an `MForm` or with `rules`, a segment must be selected */
  required?: boolean
  /** Validation rules (functions or a Standard Schema); see `MForm` */
  rules?: ValidationRule | ValidationRule[]
  /** When the rules are checked and shown: on leaving it (default), on change, or only on submit */
  validateOn?: ValidateOn
  /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
  validateDebounce?: number
  /** The key of this field in its `MForm` */
  name?: string
}>(), { multiSelect: false, density: 'default', color: 'primary' })

// Segments + their message: attributes go on the segments
defineOptions({ inheritAttrs: false })

const emit = defineEmits<{ 'update:modelValue': [M]; blur: [] }>()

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
  disabled: () => false,
  focus: () => { rootEl.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus() },
  el: () => rootEl.value,
  setValue: (v) => emit('update:modelValue', v as M),
})
const { hasError, message: errorMessage, messageId } = validation
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
  validation.onBlur()
  emit('blur')
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})

// Segments whose label is cut (the group is narrower than its labels) show it whole in a tooltip
const cut = ref<boolean[]>([])
function measure() {
  const labels = rootEl.value?.querySelectorAll<HTMLElement>('[data-segment-label]') ?? []
  const next = [...labels].map((l) => l.scrollWidth > l.clientWidth + 1)
  if (next.length !== cut.value.length || next.some((c, i) => c !== cut.value[i])) cut.value = next
}
let resize: ResizeObserver | undefined
onMounted(() => {
  measure()
  if (typeof ResizeObserver === 'undefined' || !rootEl.value) return
  resize = new ResizeObserver(() => measure())
  resize.observe(rootEl.value)
})
onUpdated(measure)
onBeforeUnmount(() => resize?.disconnect())

/*
 * The check, as androidx SegmentedButton.kt draws it (SegmentedButtonDefaults.Icon + SegmentedButtonContentMeasurePolicy).
 * The content always keeps room for an 18dp icon and 8dp of spacing before the label. With no icon showing, the
 * label moves back by half of that (-13px) so it stays centered; when the check appears or leaves, that offset
 * springs on FastSpatial, so the label glides aside. Without an option icon the check enters with a fade
 * (DefaultEffects) and a scale from 0 anchored at its bottom-start corner (FastSpatial), and leaves at once
 * (ExitTransition.None). With an option icon the two crossfade on DefaultEffects. Played as Web Animations over the
 * end state the template writes (see _springAnimation.ts).
 */
const ICON_SIZE = 18
const ICON_SPACING = 8
const LABEL_SHIFT = (ICON_SIZE + ICON_SPACING) / 2

function labelOffset(opt: SegmentedOption<V>, modelValue: M) {
  return opt.icon || isSelected(opt.value, modelValue) ? 0 : -LABEL_SHIFT
}

const running = new Map<string, { anim: Animation; samples: number[] }>()

function spring(key: string, el: Element | null | undefined, from: number, to: number, spec: SpringSpec, keyframe: (v: number) => Keyframe) {
  let velocity = 0
  const prev = running.get(key)
  if (prev) {
    // Interrupted: carry on from where it is, at the speed it had
    if (prev.anim.playState === 'running') {
      const t = Number(prev.anim.currentTime ?? 0)
      from = sampleAt(prev.samples, t)
      velocity = (sampleAt(prev.samples, t + SAMPLE_MS) - from) / (SAMPLE_MS / 1000)
    }
    prev.anim.cancel()
    running.delete(key)
  }
  if (!el || from === to) return
  const samples = sampleSpring(from, to, velocity, spec, 0.002)
  const anim = playSamples(el, samples, keyframe)
  if (!anim) return
  running.set(key, { anim, samples })
  anim.addEventListener('finish', () => { if (running.get(key)?.anim === anim) running.delete(key) })
}

const segmentStates = computed(() => props.options.map((o) => ({
  value: o.value,
  selected: isSelected(o.value, props.modelValue),
  icon: !!o.icon,
  offset: labelOffset(o, props.modelValue),
})))

watch(segmentStates, (now, before) => {
  const buttons = rootEl.value?.querySelectorAll<HTMLElement>(':scope > button')
  if (!buttons) return
  const reduce = prefersReducedMotion()
  const old = new Map(before.map((s) => [s.value, s]))
  now.forEach((s, i) => {
    const prev = old.get(s.value)
    const btn = buttons[i]
    if (!prev || !btn) return
    const dir = isRtl(btn) ? -1 : 1
    const label = btn.querySelector<HTMLElement>('[data-segment-label]')
    if (prev.offset !== s.offset) {
      if (reduce) spring(`label:${s.value}`, null, 0, 0, FAST_SPATIAL, () => ({}))
      else spring(`label:${s.value}`, label, prev.offset, s.offset, FAST_SPATIAL, (v) => ({ transform: `translateX(${v * dir}px)` }))
    }
    if (prev.selected === s.selected || reduce) return
    const check = btn.querySelector<HTMLElement>('[data-segment-check]')
    if (s.icon) {
      const icon = btn.querySelector<HTMLElement>('[data-segment-icon]')
      const opacity = (v: number) => ({ opacity: v })
      spring(`check:${s.value}`, check, s.selected ? 0 : 1, s.selected ? 1 : 0, DEFAULT_EFFECTS, opacity)
      spring(`icon:${s.value}`, icon, s.selected ? 1 : 0, s.selected ? 0 : 1, DEFAULT_EFFECTS, opacity)
    } else if (s.selected) {
      // A fresh element: whatever ran on the last one is gone with it
      spring(`check:${s.value}`, check, 0, 1, DEFAULT_EFFECTS, (v) => ({ opacity: v }))
      spring(`checkScale:${s.value}`, check, 0, 1, FAST_SPATIAL, (v) => ({ transform: `scale(${v})` }))
    } else {
      for (const k of [`check:${s.value}`, `checkScale:${s.value}`]) { running.get(k)?.anim.cancel(); running.delete(k) }
    }
  })
}, { flush: 'post' })
onBeforeUnmount(() => { for (const r of running.values()) r.anim.cancel(); running.clear() })

function isSelected(value: V, modelValue: M) {
  return Array.isArray(modelValue) ? modelValue.includes(value) : modelValue === value
}

function toggle(opt: SegmentedOption<V>, modelValue: M, multi: boolean) {
  if (opt.disabled) return
  if (multi) {
    const arr: V[] = Array.isArray(modelValue) ? [...modelValue] : [modelValue as V]
    const idx = arr.indexOf(opt.value)
    if (idx >= 0) arr.splice(idx, 1)
    else arr.push(opt.value)
    emit('update:modelValue', arr as M)
  } else {
    emit('update:modelValue', opt.value as M)
  }
}
</script>

<template>
  <!-- Equal segments (Compose gives each weight 1f in a row of IntrinsicSize.Min): as wide as the widest, or
       sharing the width when the group is stretched or capped -->
  <div
    ref="rootEl"
    v-bind="$attrs"
    class="m3-segmented inline-grid auto-cols-[minmax(0,1fr)] grid-flow-col"
    role="group"
    :aria-invalid="hasError || undefined"
    :aria-describedby="errorMessage ? messageId : undefined"
    @focusout="onFocusOut"
  >
    <button
      v-for="(opt, i) in options"
      :key="opt.value"
      v-ripple="{ disabled: opt.disabled }"
      v-tooltip="{ text: opt.label, disabled: !cut[i] }"
      type="button"
      class="relative inline-flex min-w-0 items-center justify-center border text-label-large font-medium transition-[background-color,color] duration-150 outline-none before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:opacity-0 before:transition-opacity before:duration-150 enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1]"
      :class="[
        // The pill's ends round the first and last segment (the group doesn't clip, so the touch target reaches past it).
        // Each segment is a Surface(onClick) in Compose, which applies minimumInteractiveComponentSize: 48px of
        // height in the layout, the segment centered in it
        TOUCH_TARGET, MIN_INTERACTIVE_BLOCK,
        i === 0 && 'rounded-s-full',
        i === options.length - 1 && 'rounded-e-full',
        // Each segment has its own outline, overlapping its neighbor's by 1px (Compose: spacedBy(-BorderWidth))
        i > 0 && '-ms-px',
        density === 'compact' ? 'h-8 px-1' : density === 'comfortable' ? 'h-10 px-2' : 'h-10 px-3',
        opt.disabled ? 'border-outline/12' : 'border-outline',
        opt.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        isSelected(opt.value, modelValue) && (
          color === 'secondary' ? 'bg-secondary-container'
          : color === 'tertiary' ? 'bg-tertiary-container'
          : 'bg-primary-container'
        ),
        opt.disabled
          ? 'text-on-surface/38'
          : isSelected(opt.value, modelValue)
            ? color === 'secondary' ? 'text-on-secondary-container'
              : color === 'tertiary' ? 'text-on-tertiary-container'
              : 'text-on-primary-container'
            : 'text-on-surface',
      ]"
      :style="minInteractiveVars(null, density === 'compact' ? 32 : 40)"
      :disabled="opt.disabled"
      :aria-pressed="isSelected(opt.value, modelValue)"
      @click="toggle(opt, modelValue, multiSelect)"
    >
      <span class="inline-flex min-w-0 items-center">
        <!-- Room for the icon whether or not one shows, so the label only slides by half of it -->
        <span class="relative me-2 size-[18px] shrink-0">
          <template v-if="opt.icon">
            <MIcon
              name="check"
              :size="18"
              class="absolute inset-0"
              :style="{ opacity: isSelected(opt.value, modelValue) ? 1 : 0 }"
              data-segment-check
            />
            <MIcon
              :name="opt.icon"
              :size="18"
              class="absolute inset-0"
              :style="{ opacity: isSelected(opt.value, modelValue) ? 0 : 1 }"
              data-segment-icon
            />
          </template>
          <MIcon
            v-else-if="isSelected(opt.value, modelValue)"
            name="check"
            :size="18"
            class="absolute inset-0 origin-bottom-left m3-rtl:origin-bottom-right"
            data-segment-check
          />
        </span>
        <!-- Narrower than the labels: the segments share the width and cut their text, instead of running past the group -->
        <span
          class="min-w-0 truncate"
          :style="labelOffset(opt, modelValue) ? { transform: `translateX(calc(${labelOffset(opt, modelValue)}px * var(--m3-dir, 1)))` } : undefined"
          data-segment-label
        >{{ opt.label }}</span>
      </span>
    </button>
  </div>
  <!-- M3's segmented button has no error state: the message says so -->
  <p v-if="errorMessage" :id="messageId" role="alert" class="mt-1 text-body-small text-error">{{ errorMessage }}</p>
</template>

<style>
@layer base {
  /* Never wider than its container (in @layer base, so a consumer's max-w-* wins) */
  .m3-segmented {
    max-width: 100%;
  }
}
</style>

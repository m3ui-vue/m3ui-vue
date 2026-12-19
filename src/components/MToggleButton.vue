<script setup lang="ts">
/**
 * M3 Expressive's standalone toggle button — morphs its own shape between a pill and a squared corner on check,
 * and squishes further while pressed, all on a real spring. Distinct from MSegmentedButton/MButtonGroup, which
 * are groups of options — this is a single button.
 *
 * @slot default The button's label, after the icon.
 * @event update:checked Emitted when clicked — powers v-model:checked
 */
import { toggleColorClasses, toggleDisabledClasses } from '../composables/_toggleColors'
import { computed, onMounted, onUnmounted, ref, useAttrs, useSlots, watch } from 'vue'
import { DEV, checkAccessibleName } from '../composables/_devWarn'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { MIN_INTERACTIVE_BLOCK, minInteractiveVars } from '../composables/_touchTarget'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    /** Whether the toggle button is checked/selected — v-model. */
    checked: boolean
    /** Visual style, matching MButton's naming */
    variant?: 'filled' | 'tonal' | 'outlined' | 'elevated'
    /** Disables interaction */
    disabled?: boolean
    /** Material Symbol icon name shown before the label */
    icon?: string
    /** Same 5-tier expressive sizing as MButton */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    /** Any CSS color for the press ripple; defaults to the button's content color */
    rippleColor?: string
  }>(),
  {
    variant: 'filled',
    disabled: false,
    size: 'sm',
  },
)

const emit = defineEmits<{ 'update:checked': [boolean] }>()

// Same 5-tier expressive sizing as MButton — ToggleButton.kt reuses the exact same
// Button{XSmall,Small,Medium,Large,XLarge}Tokens (ContainerHeight/IconSize/IconLabelSpace all
// verbatim identical), confirmed against the real source rather than assumed. Padding is
// deliberately reused from MButton's own (already-audited) px values rather than porting
// ToggleButtonDefaults' own separate ToggleButtonStartPadding/EndPadding constants, which
// resolve to the same pixel values at every tier this library implements.
// pillRadius is each tier's exact half-height (32/40/56/96/136 ÷ 2), not an arbitrarily huge
// stand-in like 9999 — CSS clamps border-radius at 50% of the box's smaller dimension anyway,
// so anything past that is wasted, invisible spring travel. With 9999 as the target, unchecking
// (small radius → 9999) spent its entire *visible* range right at the start of the trajectory,
// exactly where a spring aimed at something 9987px away is accelerating hardest — it blew
// through the visible range in a couple of frames and looked like a snap instead of a spring.
// Checking happened to look fine only because its visible range fell in the spring's slow,
// already-decelerating tail. Using the real clamp value makes the whole trajectory visible and
// symmetric in both directions.
const sizeMap = {
  xs: { h: 'h-8', height: 32, text: 'text-label-large', icon: 20, gap: 'gap-1', px: 'px-3', checkedRadius: 12, pressedRadius: 8, pillRadius: 16 },
  sm: { h: 'h-10', height: 40, text: 'text-label-large', icon: 20, gap: 'gap-2', px: 'px-4', checkedRadius: 12, pressedRadius: 8, pillRadius: 20 },
  md: { h: 'h-14', height: 56, text: 'text-title-medium', icon: 24, gap: 'gap-2', px: 'px-6', checkedRadius: 16, pressedRadius: 12, pillRadius: 28 },
  lg: { h: 'h-24', height: 96, text: 'text-headline-small', icon: 32, gap: 'gap-3', px: 'px-12', checkedRadius: 28, pressedRadius: 16, pillRadius: 48 },
  xl: { h: 'h-[136px]', height: 136, text: 'text-headline-large', icon: 40, gap: 'gap-4', px: 'px-16', checkedRadius: 28, pressedRadius: 16, pillRadius: 68 },
}

const s = computed(() => sizeMap[props.size] ?? sizeMap.sm)
const sizeClasses = computed(() => `${s.value.h} ${s.value.text} ${s.value.gap} ${s.value.px}`)

const base =
  'relative inline-flex items-center justify-center font-medium ' +
  'whitespace-nowrap overflow-hidden transition-[box-shadow,background-color,color] duration-150 select-none cursor-pointer ' +
  'disabled:cursor-not-allowed disabled:shadow-none disabled:text-on-surface/38 ' +
  "before:content-[''] before:pointer-events-none before:absolute before:inset-0 " +
  'before:bg-current before:opacity-0 before:transition-opacity before:duration-150 ' +
  'enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1]'

const containerClasses = computed(() => toggleColorClasses(props.variant, !!props.checked))
const disabledContainerClasses = computed(() => toggleDisabledClasses(props.variant, !!props.checked))

const rootEl = ref<HTMLElement | null>(null)
const pressed = ref(false)

function onPointerDown() {
  if (props.disabled) return
  pressed.value = true
}
function onPointerUp() { pressed.value = false }


function toggle() {
  if (props.disabled) return
  emit('update:checked', !props.checked)
}

// Real per-frame spring, not a CSS transition — matches this library's established convention
// (MShape, MProgressBar, MTabs, etc.) for anything the real M3 source drives with an actual
// spring. ToggleButton.kt isn't gated behind @ExperimentalMaterial3ExpressiveApi (it's a stable,
// non-experimental composable despite belonging to the Expressive redesign), so its shape-morph
// spec is MotionSchemeKeyTokens.FastSpatial resolved from the *Standard* scheme: dampingRatio
// 0.9, stiffness 1400. damping = 2 × dampingRatio × √stiffness ≈ 67.5.
const STIFFNESS = 1400
const DAMPING = 2 * 0.9 * Math.sqrt(STIFFNESS)

const targetRadius = computed(() => {
  if (pressed.value) return s.value.pressedRadius
  return props.checked ? s.value.checkedRadius : s.value.pillRadius
})

let currentRadius = targetRadius.value
let velocity = 0
let rafId = 0

function applyRadius() {
  if (rootEl.value) rootEl.value.style.borderRadius = `${currentRadius}px`
}

function animate() {
  if (shouldReduceMotion()) {
    cancelAnimationFrame(rafId)
    rafId = 0
    currentRadius = targetRadius.value
    velocity = 0
    applyRadius()
    return
  }
  if (rafId) return
  let last = performance.now()
  const step = (now: number) => {
    const dt = Math.min((now - last) / 1000, 1 / 30)
    last = now
    const target = targetRadius.value
    const force = STIFFNESS * (target - currentRadius)
    const friction = DAMPING * velocity
    velocity += (force - friction) * dt
    currentRadius += velocity * dt
    if (Math.abs(target - currentRadius) < 0.1 && Math.abs(velocity) < 0.1) {
      currentRadius = target
      velocity = 0
      applyRadius()
      rafId = 0
      return
    }
    applyRadius()
    rafId = requestAnimationFrame(step)
  }
  rafId = requestAnimationFrame(step)
}

watch(targetRadius, animate)
onMounted(applyRadius)
onUnmounted(() => cancelAnimationFrame(rafId))

// Dev mode: an icon-only toggle with no name is announced as just "toggle button"
if (DEV) {
  const attrs = useAttrs()
  const slots = useSlots()
  onMounted(() => checkAccessibleName('MToggleButton', slots.default, attrs, 'aria-label'))
}
</script>

<template>
  <button
    ref="rootEl"
    type="button"
    role="button"
    :aria-pressed="checked"
    :disabled="disabled"
    :class="[base, MIN_INTERACTIVE_BLOCK, sizeClasses, containerClasses, disabledContainerClasses]"
    :style="minInteractiveVars(null, s.height)"
    v-ripple="{ disabled, color: rippleColor }"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointerleave="onPointerUp"
    @pointercancel="onPointerUp"
    @click="toggle"
  >
    <MIcon v-if="icon" :name="icon" :size="s.icon" />
    <slot />
  </button>
</template>

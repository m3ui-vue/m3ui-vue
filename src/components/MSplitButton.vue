<script setup lang="ts">
/**
 * A button split into a main action and a dropdown toggle — click the main part for the primary action, the
 * arrow for alternatives. With `trailing-action` the trailing button is a plain action of its own instead
 * (Compose's `TrailingButton(onClick)`), with no menu.
 *
 * @slot menu Custom dropdown content. Used instead of items. Call close() to dismiss.
 * @slot leading The leading button's content instead of `icon` and `label` (Compose's `LeadingButton { ... }`)
 * @slot trailing The trailing button's content instead of the arrow: `{ open }`. Still centered optically
 * @event click Emitted when the main (left) button is clicked
 * @event trailing-click Emitted when the trailing button is clicked (with `trailing-action`, its only effect)
 */
import MPortal from './_MPortal.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { dropdownX, fitPopup, safeX, safeY, popupMaxWidth } from '../composables/_popupPosition'
import { isRtl } from '../composables/_rtl'
import { useLocale } from '../composables/useLocale'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { DEFAULT_EFFECTS, useSpring } from '../composables/_useSpring'

export interface SplitButtonItem {
  label: string
  icon?: string
  disabled?: boolean
  onClick?: () => void
}

const locale = useLocale()
defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** Main button label (or its content in the `#leading` slot) */
  label?: string
  /** Main button icon */
  icon?: string
  /** Visual style */
  variant?: 'filled' | 'tonal' | 'outlined' | 'elevated'
  /** Color scheme */
  color?: 'primary' | 'secondary' | 'tertiary'
  /** Button size */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  /** Disables both parts */
  disabled?: boolean
  /** Dropdown menu items; see `SplitButtonItem` */
  items?: SplitButtonItem[]
  /** Any CSS color for the press ripple; defaults to the button's content color */
  rippleColor?: string
  /**
   * The trailing button is a plain action (Compose's `TrailingButton(onClick)`): it emits `trailing-click` and
   * opens no menu, so it's never checked. Give it a `trailing-label`
   */
  trailingAction?: boolean
  /** The trailing button's icon: the dropdown arrow by default (it turns over while the menu is open) */
  trailingIcon?: string
  /** The trailing button's accessible name; the locale's "Menu" by default */
  trailingLabel?: string
}>(), {
  variant: 'tonal',
  color: 'primary',
  size: 'sm',
  disabled: false,
})

const emit = defineEmits<{ click: [MouseEvent]; 'trailing-click': [MouseEvent] }>()

const open = ref(false)
const containerEl = ref<HTMLElement>()
const menuEl = ref<HTMLElement>()
const menuStyle = ref<Record<string, string>>({})

const colorStyles = computed(() => {
  const map: Record<string, Record<string, { bg: string; text: string }>> = {
    filled: {
      primary: { bg: 'bg-primary', text: 'text-on-primary' },
      secondary: { bg: 'bg-secondary', text: 'text-on-secondary' },
      tertiary: { bg: 'bg-tertiary', text: 'text-on-tertiary' },
    },
    tonal: {
      primary: { bg: 'bg-primary-container', text: 'text-on-primary-container' },
      secondary: { bg: 'bg-secondary-container', text: 'text-on-secondary-container' },
      tertiary: { bg: 'bg-tertiary-container', text: 'text-on-tertiary-container' },
    },
    outlined: {
      primary: { bg: 'bg-transparent', text: 'text-primary' },
      secondary: { bg: 'bg-transparent', text: 'text-secondary' },
      tertiary: { bg: 'bg-transparent', text: 'text-tertiary' },
    },
    elevated: {
      primary: { bg: 'bg-surface-container-low', text: 'text-primary' },
      secondary: { bg: 'bg-surface-container-low', text: 'text-secondary' },
      tertiary: { bg: 'bg-surface-container-low', text: 'text-tertiary' },
    },
  }
  return map[props.variant]?.[props.color] ?? map.tonal!.primary!
})

const containerClasses = computed(() => {
  return 'inline-flex items-center gap-0.5'
})

// Dimensions matched to SplitButton{XSmall,Small,Medium,Large,XLarge}Tokens.kt: ContainerHeight,
// TrailingIconSize, LeadingButtonLeadingSpace/TrailingSpace (`ps`/`pe`: 12/10, 16/12, 24/24, 48/48, 64/64),
// the trailing button's width (TrailingButtonLeadingSpace + TrailingIconSize + TrailingSpace: 13+22+13 = 48 on
// xs/sm, which is also TrailingButtonMinWidth, then 56/96/136), InnerCornerCornerSize (`ri`: 4/4/4/8/12) and
// InnerHoveredCornerCornerSize = InnerPressedCornerCornerSize (`rp`: 8/12/12/20/20). Text style and icon
// spacing are ButtonDefaults.textStyleFor / iconSpacingFor, the same as MButton's tiers. `r` is always
// height/2 to keep the outer shape a true pill (ContainerShape = CornerFull) regardless of tier, and is also
// the open trailing button's circle (TrailingInnerSelectedCornerCornerSizePercent = 50).
const sizeConfig = computed(() => {
  const map = {
    xs: { h: 'h-8', w: 'min-w-12', px: 'ps-3 pe-2.5', gap: 'gap-1', text: 'text-label-large', icon: 20, arrow: 22, r: 16, ri: 4, rp: 8 },
    sm: { h: 'h-10', w: 'min-w-12', px: 'ps-4 pe-3', gap: 'gap-2', text: 'text-label-large', icon: 20, arrow: 22, r: 20, ri: 4, rp: 12 },
    md: { h: 'h-14', w: 'min-w-14', px: 'px-6', gap: 'gap-2', text: 'text-title-medium', icon: 24, arrow: 26, r: 28, ri: 4, rp: 12 },
    lg: { h: 'h-24', w: 'min-w-24', px: 'px-12', gap: 'gap-3', text: 'text-headline-small', icon: 32, arrow: 38, r: 48, ri: 8, rp: 20 },
    xl: { h: 'h-[136px]', w: 'min-w-[136px]', px: 'px-16', gap: 'gap-4', text: 'text-headline-large', icon: 40, arrow: 50, r: 68, ri: 12, rp: 20 },
  }
  return map[props.size] ?? map.sm
})

// State layer like MButton's (and Compose's Surface indication): the content color at 8% on hover, 10% on focus
// and press, in a pseudo-element that rounds with the button.
const stateLayer =
  "before:content-[''] before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] " +
  'before:bg-current before:opacity-0 before:transition-opacity before:duration-150 ' +
  'enabled:hover:before:opacity-[0.08] enabled:focus-visible:before:opacity-[0.1] enabled:active:before:opacity-[0.1]'

// M3 disabled tokens: content at 38% on-surface opacity, container at 10% (same split already
// established for MButton) — replaces a blanket 38% opacity that was applied to the whole button.
// Elevation per SplitButtonDefaults' Leading/TrailingButton defaults: buttonElevation and
// filledTonalButtonElevation (0, 1 on hover), elevatedButtonElevation (1, 2 on hover), outlined none; the
// outlined border is ButtonDefaults.outlinedButtonBorder (OutlineVariant).
const buttonStateClasses = computed(() => {
  if (props.disabled) {
    return [
      'text-on-surface/38',
      props.variant === 'outlined' ? 'border border-outline-variant/10' : 'bg-on-surface/10',
    ]
  }
  return [
    colorStyles.value.bg,
    colorStyles.value.text,
    stateLayer,
    props.variant === 'outlined' ? 'border border-outline-variant' : '',
    props.variant === 'filled' || props.variant === 'tonal' ? 'hover:shadow-elevation-1 active:shadow-none' : '',
    props.variant === 'elevated' ? 'shadow-elevation-1 hover:shadow-elevation-2' : '',
  ]
})

// Inner-corner morph (SplitButton.kt's shapeByInteraction, DefaultEffects spring): a pressed half's inner corners
// open to InnerPressedCornerCornerSize. Compose wires only the press; hover uses InnerHoveredCornerCornerSize from
// the same tokens (same values), for mouse and pen only. The open (checked) trailing button becomes a circle, but a
// press still wins over it, as in shapeByInteraction. Radii are written imperatively with logical corner
// properties (never through :style), so the inner corners face each other in RTL too.
const leadingEl = ref<HTMLElement>()
const trailingEl = ref<HTMLElement>()
const leadingPressed = ref(false)
const leadingHovered = ref(false)
const trailingPressed = ref(false)
const trailingHovered = ref(false)

function setCorners(el: HTMLElement, side: 'start' | 'end', outer: number, inner: number) {
  const o = side === 'start' ? 'start' : 'end'
  const i = side === 'start' ? 'end' : 'start'
  el.style.setProperty(`border-start-${o}-radius`, `${outer}px`)
  el.style.setProperty(`border-end-${o}-radius`, `${outer}px`)
  el.style.setProperty(`border-start-${i}-radius`, `${inner}px`)
  el.style.setProperty(`border-end-${i}-radius`, `${inner}px`)
}

const leadingTarget = () => {
  const s = sizeConfig.value
  return [leadingPressed.value || leadingHovered.value ? s.rp : s.ri]
}
useSpring(
  leadingTarget,
  (v) => { if (leadingEl.value) setCorners(leadingEl.value, 'start', sizeConfig.value.r, v[0]!) },
  DEFAULT_EFFECTS,
)

// The trailing button keeps its CSS border-radius transition (250ms ease) for the open/close morph; the press and
// hover morph runs on the spring. Never both at once: a change that comes from opening or closing (or lands while
// that transition still runs) jumps the spring to its target under `data-morph`, the attribute that turns the CSS
// transition on, so the transition carries it from wherever the spring had got to; the spring's own frames run
// without it, so the transition never re-eases them.
const MORPH_MS = 250
let cssMorph = false
let morphTimer: ReturnType<typeof setTimeout> | undefined
let lastOpen = false
const trailingTarget = () => {
  const s = sizeConfig.value
  return [trailingPressed.value ? s.rp : open.value ? s.r : trailingHovered.value ? s.rp : s.ri]
}
// Optical centering (TrailingButton's Modifier.horizontalCenterOptically, AnimatedShape.kt's offset()): the content
// moves by 0.11 × (average start corner − average end corner), each corner capped at half the height, rounded to
// whole px and placed relative to the direction. The trailing button's start corners are the inner ones, so the
// arrow moves toward the flatter inner side, less as they open, and sits in the middle of the open circle. Written
// with the `translate` property (the arrow's own transform turns it over), every frame with the corners.
const trailingContentEl = ref<HTMLElement>()
const CENTER_OPTICALLY = 0.11
function opticalOffset(inner: number, outer: number, height: number) {
  const cap = (v: number) => Math.min(Math.max(v, 0), height / 2)
  return Math.round(CENTER_OPTICALLY * (cap(inner) - cap(outer)))
}
const trailingSpring = useSpring(
  trailingTarget,
  (v) => {
    const el = trailingEl.value
    if (!el) return
    if (cssMorph) el.dataset.morph = ''
    else delete el.dataset.morph
    const { r } = sizeConfig.value
    setCorners(el, 'end', r, v[0]!)
    const off = opticalOffset(v[0]!, r, r * 2)
    trailingContentEl.value?.style.setProperty('translate', `calc(${off}px * var(--m3-dir, 1)) 0`)
  },
  DEFAULT_EFFECTS,
)
watch(() => trailingTarget().join(','), () => {
  if (open.value === lastOpen && !cssMorph) return
  lastOpen = open.value
  cssMorph = true
  clearTimeout(morphTimer)
  morphTimer = setTimeout(() => { cssMorph = false }, MORPH_MS)
  trailingSpring.snap()
})

// pointer-events-none on disabled means no pointerleave: reset here
watch(() => props.disabled, (d) => {
  if (d) leadingPressed.value = leadingHovered.value = trailingPressed.value = trailingHovered.value = false
})
function pressLeading(on: boolean) { leadingPressed.value = on && !props.disabled }
function pressTrailing(on: boolean) { trailingPressed.value = on && !props.disabled }
// Hover only from a pointer that hovers: a finger's pointerenter would leave the corners open after the tap
function hover(e: PointerEvent, which: 'leading' | 'trailing', on: boolean) {
  ;(which === 'leading' ? leadingHovered : trailingHovered).value = on && e.pointerType !== 'touch' && !props.disabled
}
// A key press is a press too (Compose's PressInteraction from Enter / Space)
function keyPress(e: KeyboardEvent, press: (on: boolean) => void, on: boolean) {
  if (e.key === ' ' || e.key === 'Enter') press(on)
}

// At least as wide as the button, at the window's left edge until placeMenu() can measure it (once it's in the
// DOM, before it paints) and keep it on screen (see _popupPosition.ts): under the button, aligned with its start
// edge, else its end edge or the window edge; above it when it doesn't fit below
let anchorRect: DOMRect | null = null
function computeMenuPos() {
  if (!containerEl.value) return
  const rect = containerEl.value.getBoundingClientRect()
  anchorRect = rect
  menuStyle.value = {
    position: 'fixed',
    zIndex: '500',
    left: '0px',
    top: `${rect.bottom + 4}px`,
    minWidth: `${rect.width}px`,
    maxWidth: popupMaxWidth(),
  }
}

function placeMenu(el: Element) {
  if (!anchorRect) return
  const menu = el as HTMLElement
  const w = menu.offsetWidth
  const h = menu.offsetHeight
  const left = dropdownX(anchorRect, w, safeX(), 'start', undefined, isRtl())
  const top = fitPopup([anchorRect.bottom + 4, anchorRect.top - 4 - h], h, safeY())
  menuStyle.value = { ...menuStyle.value, left: `${left}px`, top: `${top}px` }
  menu.style.left = `${left}px`
  menu.style.top = `${top}px`
}

function onTrailingClick(e: MouseEvent) {
  if (props.disabled) return
  emit('trailing-click', e)
  if (!props.trailingAction) toggleMenu()
}

function toggleMenu() {
  if (props.disabled) return
  if (!open.value) computeMenuPos()
  open.value = !open.value
}


function selectItem(item: SplitButtonItem) {
  if (item.disabled) return
  item.onClick?.()
  open.value = false
}

// Escape, or a back button, closes the menu; focus inside it goes back to the toggle
useEscapeStack(open, () => {
  const inside = menuEl.value?.contains(document.activeElement)
  open.value = false
  if (inside) containerEl.value?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
})

function onOutside(e: MouseEvent) {
  const t = e.target as Node
  if (containerEl.value?.contains(t)) return
  if (menuEl.value?.contains(t)) return
  open.value = false
}

function onScroll(e: Event) {
  if (!open.value) return
  if (menuEl.value?.contains(e.target as Node)) return
  open.value = false
}

onMounted(() => {
  document.addEventListener('mousedown', onOutside)
  window.addEventListener('scroll', onScroll, true)
})
onUnmounted(() => {
  document.removeEventListener('mousedown', onOutside)
  window.removeEventListener('scroll', onScroll, true)
  clearTimeout(morphTimer)
})
</script>

<template>
  <div ref="containerEl" v-bind="$attrs" :class="containerClasses">
    <!-- Main action -->
    <button
      ref="leadingEl"
      type="button"
      class="relative flex cursor-pointer items-center overflow-hidden font-medium transition-[box-shadow,background-color,color] duration-150"
      :class="[
        sizeConfig.h, sizeConfig.px, sizeConfig.gap, sizeConfig.text,
        buttonStateClasses,
        disabled ? 'pointer-events-none' : '',
      ]"
      :disabled="disabled"
      v-ripple="rippleColor"
      @click="emit('click', $event)"
      @pointerdown="pressLeading(true)"
      @pointerup="pressLeading(false)"
      @pointercancel="pressLeading(false)"
      @pointerenter="hover($event, 'leading', true)"
      @pointerleave="hover($event, 'leading', false); pressLeading(false)"
      @keydown="keyPress($event, pressLeading, true)"
      @keyup="keyPress($event, pressLeading, false)"
      @blur="pressLeading(false)"
    >
      <slot name="leading">
        <MIcon v-if="icon" :name="icon" :size="sizeConfig.icon" />
        {{ label }}
      </slot>
    </button>

    <!-- Toggle -->
    <button
      ref="trailingEl"
      :aria-label="trailingLabel ?? locale.menu"
      :aria-haspopup="trailingAction ? undefined : 'menu'"
      :aria-expanded="trailingAction ? undefined : open"
      type="button"
      class="toggle-btn relative flex cursor-pointer items-center justify-center overflow-hidden"
      :class="[
        sizeConfig.h, sizeConfig.w,
        buttonStateClasses,
        disabled ? 'pointer-events-none' : '',
      ]"
      :disabled="disabled"
      v-ripple="rippleColor"
      @click="onTrailingClick"
      @pointerdown="pressTrailing(true)"
      @pointerup="pressTrailing(false)"
      @pointercancel="pressTrailing(false)"
      @pointerenter="hover($event, 'trailing', true)"
      @pointerleave="hover($event, 'trailing', false); pressTrailing(false)"
      @keydown="keyPress($event, pressTrailing, true)"
      @keyup="keyPress($event, pressTrailing, false)"
      @blur="pressTrailing(false)"
    >
      <!-- Checked (open) overlay: SplitButtonDefaults.TrailingButton draws the content color at
           StateLayerTokens.PressedOpacity (10%) over the whole shape while checked -->
      <span
        v-if="open && !disabled"
        data-checked-layer
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 rounded-[inherit] bg-current opacity-10"
      />
      <span ref="trailingContentEl" data-optical class="trailing-content relative flex items-center justify-center">
        <slot name="trailing" :open="open">
          <MIcon
            :name="trailingIcon ?? 'arrow_drop_down'"
            :size="sizeConfig.arrow"
            class="transition-transform duration-200"
            :class="open ? 'rotate-180' : ''"
          />
        </slot>
      </span>
    </button>
  </div>

  <!-- Dropdown menu -->
  <MPortal>
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150"
      enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
      leave-active-class="transition-[opacity,transform] duration-100"
      leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
      @enter="placeMenu"
    >
      <div
        v-if="open && items?.length"
        ref="menuEl"
        class="overflow-hidden rounded-xl bg-surface-container py-2 shadow-elevation-2"
        :style="menuStyle"
      >
        <button
          v-for="(item, i) in items"
          :key="i"
          type="button"
          class="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-start text-body-medium transition-colors"
          :class="item.disabled ? 'cursor-not-allowed opacity-[0.38] text-on-surface' : 'text-on-surface hover:bg-on-surface/8'"
          :disabled="item.disabled"
          @click="selectItem(item)"
        >
          <MIcon v-if="item.icon" :name="item.icon" :size="18" class="shrink-0 text-on-surface-variant" />
          {{ item.label }}
        </button>
      </div>
    </Transition>

    <!-- Custom content -->
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150"
      enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
      leave-active-class="transition-[opacity,transform] duration-100"
      leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
      @enter="placeMenu"
    >
      <div
        v-if="open && !items?.length && $slots.menu"
        ref="menuEl"
        :style="menuStyle"
      >
        <slot name="menu" :close="() => open = false" />
      </div>
    </Transition>
  </MPortal>
</template>

<style scoped>
/* The open/close morph keeps its CSS transition, on only while `data-morph` is set (see the script): the
   press/hover morph's spring writes the radius every frame and must not be re-eased by it */
.toggle-btn {
  transition: background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
}
.toggle-btn[data-morph] {
  transition: border-radius 250ms ease, background-color 150ms ease, color 150ms ease, box-shadow 150ms ease;
}
/* The optical offset follows the corners: eased with them through the open/close morph, frame by frame otherwise */
.toggle-btn[data-morph] .trailing-content {
  transition: translate 250ms ease;
}
</style>

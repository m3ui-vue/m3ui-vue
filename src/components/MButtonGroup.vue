<script lang="ts">
export interface ButtonGroupOption<T = unknown> {
  value: T
  label?: string
  icon?: string
  /** Accessible name of an icon-only option (no `label`) */
  ariaLabel?: string
  /** Icon while selected (default: `icon`, filled) */
  checkedIcon?: string
  disabled?: boolean
  /**
   * What the item is, as ButtonGroupScope's builders. `'select'` (default): part of the group's selection
   * (v-model). `'clickable'` (`clickableItem`): a plain action button, never selected; `onClick` / the `item-click`
   * event. `'toggleable'` (`toggleableItem`): a toggle with its own `checked` state; `onCheckedChange` / the
   * `item-checked-change` event. `'custom'` (`customItem`): drawn by the `#custom-item` slot, and in the overflow
   * menu by `#custom-menu-item`. `value` still keys every kind
   */
  kind?: 'select' | 'clickable' | 'toggleable' | 'custom'
  /** `clickable` items: the action (also emitted as `item-click`) */
  onClick?: () => void
  /** `toggleable` items: whether it is checked */
  checked?: boolean
  /** `toggleable` items: called with the new checked state (also emitted as `item-checked-change`) */
  onCheckedChange?: (checked: boolean) => void
  /**
   * Compose's `weight`: once any item has one, the group fills its container's width and the weighted items share
   * what the others leave, in proportion. Horizontal only
   */
  weight?: number
  /**
   * `custom` items: grow when pressed and let their neighbors compress them (Compose's `Modifier.animateWidth`; the
   * slot's root should then fill the item, e.g. `class="w-full"`). Off by default, as a custom item without it
   */
  animateWidth?: boolean
}
</script>

<script setup lang="ts" generic="T, M extends T | T[] | null = T | null">
/**
 * A set of buttons that share selection state — standard (separated) or connected (joined into one pill),
 * single or multi select, any value type.
 *
 * Like Compose's ButtonGroupScope, an option can also be an action (`kind: 'clickable'`), a toggle with its own
 * state (`'toggleable'`) or custom content (`'custom'`), so one group can mix actions and toggles.
 *
 * @event update:modelValue Emitted on selection change — powers v-model
 * @event item-click A `clickable` option was clicked: `(option)`
 * @event item-checked-change A `toggleable` option asks for a new state: `(option, checked)`
 * @slot custom-item A `custom` option's content in the group: `{ option, index, pressed }`
 * @slot custom-menu-item A `custom` option's row in the overflow menu: `{ option, index, close }`
 */
import { MIN_INTERACTIVE_BLOCK, TOUCH_TARGET, minInteractiveVars } from '../composables/_touchTarget'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { vRipple } from '../directives/vRipple'
import { logicalKey } from '../composables/_rtl'
import { overflowFit } from '../composables/_overflowFit'
import { useLocale } from '../composables/useLocale'
import { vTooltip } from '../directives/vTooltip'
import MIconButton from './MIconButton.vue'
import MMenu from './MMenu.vue'
import MMenuItem from './MMenuItem.vue'
import { useWindowSizeClass } from '../composables/useWindowSizeClass'
import { toggleColorClasses, toggleDisabledClasses, type ButtonStyleVariant } from '../composables/_toggleColors'

const props = withDefaults(defineProps<{
  /**
   * Selected value (null when none), or values with `multiSelect` (v-model) — any type, typed after the options'
   * values
   */
  modelValue: M
  /** The options to choose from; see `ButtonGroupOption`. */
  options: ButtonGroupOption<T>[]
  /** Standard (separated) or connected (joined) */
  variant?: 'standard' | 'connected'
  /**
   * Lays the buttons out in a row or a column (Compose's VerticalButtonGroupSample: 2dp apart when connected, the
   * outer corners of the top and bottom ones full). In a column the buttons share the widest one's width
   */
  orientation?: 'horizontal' | 'vertical'
  /** Button size */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  /** Allow multiple selections */
  multiSelect?: boolean
  /** At least one must be selected */
  selectionRequired?: boolean
  /**
   * The buttons' style, as MToggleButton's (Compose's ToggleButton, ElevatedToggleButton, FilledTonalToggleButton,
   * OutlinedToggleButton). Default `'filled'`. `'text'` is not M3 (there is no text toggle button): no container
   * and a Primary label like a text button, a SecondaryContainer fill when selected
   */
  buttonVariant?: ButtonStyleVariant
  /** Selected button color, for the filled style */
  color?: 'primary' | 'secondary' | 'tertiary'
  /** Any CSS color for the press ripple; defaults to the button's content color */
  rippleColor?: string
  /**
   * A ✓ in place of the icon of a selected button, as the older segmented buttons did. Off by default: like
   * Compose's ToggleButtons, a selected button shows its `checkedIcon`, or its icon filled
   */
  checkmark?: boolean
  /**
   * Options that don't fit the group's width go into a ⋮ menu (Compose's `overflowIndicator` with
   * `ButtonGroupDefaults.OverflowIndicator`: a filled icon button), by label and icon, where choosing one selects or
   * toggles it. The first options stay. The group then takes its container's width at most. Horizontal only
   */
  overflow?: boolean
  /** Accessible name and tooltip of the ⋮ button — defaults to the locale's `moreOptions` */
  overflowLabel?: string
  /**
   * Overflow menu rows of select and toggleable options show their state (a ✓ for multi select and toggles, the
   * selected highlight for single select), as before 2.0.0. Off by default: Compose's toggleableItem MenuContent is a
   * plain DropdownMenuItem with the label and icon that flips the item and dismisses the menu, with no state shown.
   * Not M3
   */
  overflowItemState?: boolean
  /**
   * How much a pressed button grows, as a fraction of its width, taken from its neighbors (Compose's
   * `expandedRatio`, `ButtonGroupDefaults.ExpandedRatio` = 0.15). `0` turns it off; each neighbor still gives at
   * most its content padding. Standard horizontal groups only
   */
  expandedRatio?: number
  /**
   * Full width: the group takes its container's whole width and the buttons without a `weight` share it equally
   * (every item at Compose's `Modifier.weight(1f)`, so a weighted item keeps its own share). `true` always;
   * `'compact'` only while the group's container is narrower than M3's compact width class (600px), e.g. full width
   * on a phone and at its natural width beside other content on a wide screen; a number, while the container is
   * narrower than that many px. In a column the buttons stretch to the full width. Like weights, a filled row never
   * overflows: its buttons shrink to their share. Default `false`
   */
  fill?: boolean | 'compact' | number
}>(), {
  fill: false,
  expandedRatio: 0.15,
  variant: 'standard',
  size: 'sm',
  multiSelect: false,
  selectionRequired: false,
  color: 'primary',
  buttonVariant: 'filled',
  orientation: 'horizontal',
})

const emit = defineEmits<{
  'update:modelValue': [M]
  /** A `clickable` item was clicked (in the group or the overflow menu) */
  'item-click': [ButtonGroupOption<T>]
  /** A `toggleable` item asks for a new checked state */
  'item-checked-change': [ButtonGroupOption<T>, boolean]
}>()

defineSlots<{
  /** A `custom` item's content in the group (Compose's `buttonGroupContent`) */
  'custom-item'?: (props: { option: ButtonGroupOption<T>; index: number; pressed: boolean }) => unknown
  /** A `custom` item's row in the overflow menu (Compose's `menuContent`); `close()` closes the menu */
  'custom-menu-item'?: (props: { option: ButtonGroupOption<T>; index: number; close: () => void }) => unknown
}>()

const kindOf = (o: ButtonGroupOption<T>) => o.kind ?? 'select'
// The checked look of an item: its place in the selection, its own `checked`, never for action/custom items
function checkedOf(o: ButtonGroupOption<T>) {
  const k = kindOf(o)
  return k === 'select' ? isSelected(o.value) : k === 'toggleable' ? !!o.checked : false
}

function activate(opt: ButtonGroupOption<T>) {
  if (opt.disabled) return
  const k = kindOf(opt)
  if (k === 'clickable') {
    opt.onClick?.()
    emit('item-click', opt)
  } else if (k === 'toggleable') {
    const next = !opt.checked
    opt.onCheckedChange?.(next)
    emit('item-checked-change', opt, next)
  } else if (k === 'select') {
    toggle(opt)
  }
}

function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a == null || b == null) return false
  return JSON.stringify(a) === JSON.stringify(b)
}

function isSelected(value: unknown) {
  if (props.modelValue == null) return false
  if (Array.isArray(props.modelValue)) return props.modelValue.some(v => eq(v, value))
  return eq(props.modelValue, value)
}

function toggle(opt: ButtonGroupOption<T>) {
  if (opt.disabled) return
  if (props.multiSelect) {
    const arr: T[] = Array.isArray(props.modelValue) ? [...props.modelValue] : props.modelValue != null ? [props.modelValue as T] : []
    const idx = arr.findIndex(v => eq(v, opt.value))
    if (idx >= 0) {
      if (props.selectionRequired && arr.length <= 1) return
      arr.splice(idx, 1)
    } else {
      arr.push(opt.value)
    }
    emit('update:modelValue', arr as M)
  } else {
    if (isSelected(opt.value) && !props.selectionRequired) {
      emit('update:modelValue', null as M)
    } else {
      emit('update:modelValue', opt.value as M)
    }
  }
}

// pad: ButtonDefaults content padding per tier, also the most a neighbor can be compressed by (animateWidth's
// default compressionLimit). checked/pressed: ToggleButtonDefaults.shapesFor() radii, as in MToggleButton (the
// standard group's items are ToggleButtons). The button group spec only has the small tier; lg/xl are library
// sizes and reuse the medium radii.
const sizeMap = {
  xs: { h: 'h-8', px: 'px-3', text: 'text-label-medium', icon: 16, check: 14, height: 32, pad: 12, checked: 12, pressed: 8 },
  sm: { h: 'h-10', px: 'px-4', text: 'text-label-large', icon: 18, check: 16, height: 40, pad: 16, checked: 12, pressed: 8 },
  md: { h: 'h-14', px: 'px-6', text: 'text-title-medium', icon: 20, check: 18, height: 56, pad: 24, checked: 16, pressed: 12 },
  lg: { h: 'h-16', px: 'px-7', text: 'text-title-large', icon: 22, check: 20, height: 64, pad: 28, checked: 16, pressed: 12 },
  xl: { h: 'h-20', px: 'px-8', text: 'text-headline-small', icon: 24, check: 22, height: 80, pad: 32, checked: 16, pressed: 12 },
}

const s = computed(() => sizeMap[props.size] ?? sizeMap.sm)

// MToggleButton's colors per style; the filled style's selected color can be secondary or tertiary (not M3)
const FILLED_SELECTED = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-secondary text-on-secondary',
  tertiary: 'bg-tertiary text-on-tertiary',
}
function colorsFor(opt: ButtonGroupOption<T>) {
  // clickableItem draws Button() with its default colors (ButtonDefaults.buttonColors(): FilledButtonTokens), whatever
  // style the group's toggle buttons take
  if (kindOf(opt) === 'clickable') return `bg-primary text-on-primary ${toggleDisabledClasses('filled', false)}`
  const selected = checkedOf(opt)
  const look = props.buttonVariant === 'filled' && selected
    ? FILLED_SELECTED[props.color] ?? FILLED_SELECTED.primary
    : toggleColorClasses(props.buttonVariant, selected)
  return `${look} ${toggleDisabledClasses(props.buttonVariant, selected)}`
}

const buttons: (HTMLElement | null)[] = []
const vertical = computed(() => props.orientation === 'vertical')

// ── Overflow: as MAppBarRow, every button is laid out (hidden ones out of the flow) and measured, and
// overflowFit (Compose's OverflowMeasurePolicy) says how many fit beside the ⋮ button
const t = useLocale()
const rootEl = ref<HTMLElement | null>(null)
const indicatorEl = ref<HTMLElement | null>(null)
const visibleCount = ref(props.options.length)
const fullSize = ref<number | null>(null)
const overflowOn = computed(() => props.overflow && !vertical.value)
const shown = computed(() => (overflowOn.value ? visibleCount.value : props.options.length))
const overflowing = computed(() => shown.value < props.options.length)
const hiddenOptions = computed(() => props.options.slice(shown.value).map((opt, k) => ({ opt, i: shown.value + k })))

function fit() {
  const root = rootEl.value
  if (!overflowOn.value || !root) return
  const gap = parseFloat(getComputedStyle(root).columnGap) || 0
  // ButtonGroupMeasurePolicy: unweighted items at their intrinsic width; weighted ones at their share of what the
  // unweighted ones (each with the gap after it) leave of the room, which is what decides the overflow (a laid-out
  // weighted button is as wide as flex made it, so its offsetWidth can't be used)
  const room = root.clientWidth
  const intrinsic = props.options.map((o, i) => (isWeighted(o) ? 0 : buttons[i] && !widthsActive ? buttons[i]!.offsetWidth : natural[i] ?? 0))
  const weights = props.options.map((o) => weightOf(o))
  const totalWeight = weights.reduce((a, b) => a + b, 0)
  const fixed = intrinsic.reduce((a, w, i) => a + (weights[i] ? 0 : w + gap), 0)
  const nWeighted = weights.filter((w) => w > 0).length
  const unit = totalWeight > 0 ? Math.max(0, room - fixed - gap * (nWeighted - 1)) / totalWeight : 0
  // Each button with the gap after it; the room gets one gap back (n buttons have n - 1 gaps between them)
  const sizes = intrinsic.map((w, i) => (weights[i] ? Math.round(unit * weights[i]!) : w) + gap)
  fullSize.value = sizes.reduce((a, b) => a + b, 0) - gap
  const indicator = indicatorEl.value ? indicatorEl.value.offsetWidth + gap : 0
  // Everything fits (desiredWidth <= mainAxisMax): no indicator; else its room is reserved and items go in order
  visibleCount.value = fullSize.value <= room ? sizes.length : overflowFit(sizes, room + gap, indicator)
}

let observer: ResizeObserver | null = null
function observe() {
  observer?.disconnect()
  if (!observer || !overflowOn.value) return
  if (rootEl.value) observer.observe(rootEl.value)
  buttons.slice(0, props.options.length).forEach((el) => el && observer!.observe(el))
}
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(() => fit())
  observe()
  fit()
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.options.length, props.options.map((o) => String(o.value)).join('|'), overflowOn.value, props.size], async () => {
  if (!overflowOn.value) fullSize.value = null
  await nextTick()
  observe()
  fit()
})
// Modifier.weight: with any weighted item the group takes its container's whole width (ButtonGroupMeasurePolicy
// targets mainAxisMax) and the weighted items split what's left after the others, in proportion. A row only.
// `fill`: every item without a weight at weight 1. Responsive values watch the group's container (its parent), not
// the window, so a group in a narrow column fills there too
const fillBreakpoint = computed(() => (props.fill === 'compact' ? 600 : typeof props.fill === 'number' ? props.fill : 0))
const container = useWindowSizeClass(() => (fillBreakpoint.value ? rootEl.value?.parentElement : null))
const filling = computed(() => props.fill === true || (fillBreakpoint.value > 0 && container.width.value < fillBreakpoint.value))
const weightOf = (o: ButtonGroupOption<T>) => (vertical.value ? 0 : (o.weight ?? 0) > 0 ? o.weight! : filling.value ? 1 : 0)
const isWeighted = (o: ButtonGroupOption<T>) => weightOf(o) > 0
const weighted = computed(() => props.options.some(isWeighted))
const weightVars = (o: ButtonGroupOption<T>) => (isWeighted(o) ? { '--m3-btn-group-weight': String(weightOf(o)) } : undefined)
const rootStyle = computed(() => (overflowOn.value && !weighted.value && fullSize.value != null ? { width: `${fullSize.value}px`, maxWidth: '100%' } : undefined))
const isHidden = (i: number) => i >= shown.value

// ── Single select is a radio group (Compose's samples give each ToggleButton Role.RadioButton): one tab stop, on
// the selected button (else the first enabled one), and the arrows move to the next enabled button and select it,
// as WAI-ARIA's radio group pattern. Multi select stays a row of toggle buttons (aria-pressed), each a tab stop.
// So does a group that mixes in action / toggle / custom items: a radio group can only hold radios.
const radio = computed(() => !props.multiSelect && props.options.every((o) => kindOf(o) === 'select'))
const tabStop = computed(() => {
  const sel = props.options.findIndex((o, i) => !o.disabled && !isHidden(i) && isSelected(o.value))
  return sel >= 0 ? sel : props.options.findIndex((o, i) => !o.disabled && !isHidden(i))
})

function onKeydown(e: KeyboardEvent) {
  if (!radio.value) return
  const key = logicalKey(e, e.currentTarget as Element)
  const n = shown.value
  const from = buttons.findIndex((b) => b === document.activeElement)
  if (from < 0) return
  let step = 0
  if (key === 'ArrowRight' || key === 'ArrowDown') step = 1
  else if (key === 'ArrowLeft' || key === 'ArrowUp') step = -1
  else return
  e.preventDefault()
  for (let k = 1; k <= n; k++) {
    const i = (from + step * k + n * k) % n
    const opt = props.options[i]!
    if (opt.disabled || isHidden(i)) continue
    buttons[i]?.focus()
    if (!isSelected(opt.value)) emit('update:modelValue', opt.value as M)
    return
  }
}
const pressedIndex = ref(-1)
// The item whose width is grown: the pressed one, kept after its release until its grow passes 0.75
// (EnlargeOnPressNode: `waitUntil { pressedAnimatable.value > 0.75f }` before animating back to 0)
const grownIndex = ref(-1)
let widthProgress: readonly number[] = []
const SHRINK_AFTER = 0.75

function press(i: number) {
  if (props.options[i]?.disabled) return
  measureWidths()
  pressedIndex.value = i
  grownIndex.value = i
}
function release() {
  pressedIndex.value = -1
  const g = grownIndex.value
  if (g >= 0 && (!grows(g) || (widthProgress[g] ?? 0) > SHRINK_AFTER)) grownIndex.value = -1
}
function onPointerDown(e: PointerEvent, i: number) {
  if (e.button !== 0) return
  press(i)
}
function onPointerUp() {
  if (pressedIndex.value >= 0) release()
}
// Compose's clickable turns Enter / Space key down into a PressInteraction.Press and key up into its Release, so
// a key press morphs and grows the button as a pointer press does
const isPressKey = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'
function onItemKeydown(e: KeyboardEvent, i: number) {
  if (!isPressKey(e) || e.repeat || pressedIndex.value === i) return
  press(i)
}
function onItemKeyup(e: KeyboardEvent) {
  if (isPressKey(e) && pressedIndex.value >= 0) release()
}

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────
// Both variants morph like ToggleButton's shapeByInteraction(): pressed > checked > resting, on
// MotionSchemeKeyTokens.FastSpatial.
// Standard: ToggleButtonDefaults shapes, a pill that squares off when checked and more when pressed.
// Connected (ButtonGroupDefaults.connected*ButtonShapes, ConnectedButtonGroupSmallTokens): outer corners
// full, inner corners InnerCornerCornerSize (8dp) → PressedInnerCornerCornerSize (4dp) while pressed, and a
// checked button becomes a full pill (connectedButtonCheckedShape = CornerFull).
const CONNECTED_INNER = 8
const CONNECTED_PRESSED_INNER = 4

function radiiFor(i: number): number[] {
  const full = s.value.height / 2
  const pressed = pressedIndex.value === i
  const checked = checkedOf(props.options[i]!)
  if (props.variant === 'standard') {
    const r = pressed ? s.value.pressed : checked ? s.value.checked : full
    return [r, r, r, r]
  }
  if (!pressed && checked) return [full, full, full, full]
  if (vertical.value) {
    // The sample's shapes: connectedMiddleButtonShapes with full top (first) / bottom (last) corners, pressed =
    // ToggleButtonDefaults.pressedShape, checked = a pill
    if (pressed) return [s.value.pressed, s.value.pressed, s.value.pressed, s.value.pressed]
    const top = i === 0 ? full : CONNECTED_INNER
    const bottom = i === props.options.length - 1 ? full : CONNECTED_INNER
    return [top, top, bottom, bottom]
  }
  const inner = pressed ? CONNECTED_PRESSED_INNER : CONNECTED_INNER
  const start = i === 0 ? full : inner
  const end = i === shown.value - 1 ? full : inner
  return [start, end, end, start]
}

useSpring(
  () => props.options.flatMap((_, i) => radiiFor(i)),
  (v) => {
    buttons.forEach((el, i) => {
      // A custom item draws its own shape
      if (el && props.options[i] && kindOf(props.options[i]!) !== 'custom') el.style.borderRadius = `${v[i * 4]}px ${v[i * 4 + 1]}px ${v[i * 4 + 2]}px ${v[i * 4 + 3]}px`
    })
  },
  FAST_SPATIAL,
)

// ── Width: the pressed button grows, its neighbors give way (standard only) ──────────────────
// ButtonGroup's layout with ButtonGroupScope.animateWidth: the pressed item grows by expandedRatio
// (ButtonGroupDefaults.ExpandedRatio = 0.15) of its width, taken from its neighbors and capped by how much
// each can be compressed (its content padding). A middle item splits the growth between both sides.
// The connected samples don't use animateWidth, so the connected variant keeps its widths.
// The growth is capped by each neighbor's compressionLimit: a button's end content padding (the same with or
// without an icon: ButtonTrailingSpace), 0 for a custom item without animateWidth (Compose's default
// ButtonGroupParentData.compressionLimit = 0.dp), which neither grows nor gives way.
const animates = (i: number) => {
  const o = props.options[i]
  return !!o && (kindOf(o) !== 'custom' || !!o.animateWidth)
}
// Only a standard row with more than one button shown animates widths
const grows = (i: number) => props.variant === 'standard' && !vertical.value && shown.value > 1 && animates(i)
const limit = (i: number) => (animates(i) ? s.value.pad : 0)
let natural: number[] = []
let widthsActive = false

function measureWidths() {
  if (widthsActive) return
  natural = props.options.map((_, i) => buttons[i]?.offsetWidth ?? 0)
}

function widthsFor(progress: readonly number[]): number[] {
  const w = [...natural]
  const ratio = Math.max(0, props.expandedRatio)
  const last = shown.value - 1
  for (let i = 0; i <= last; i++) {
    const p = progress[i] ?? 0
    if (p === 0) continue
    let growth: number
    if (i > 0 && i < last) {
      const g = Math.round(p * Math.min((ratio * w[i]!) / 2, limit(i - 1), limit(i + 1)))
      const left = Math.min(g, w[i - 1]!)
      const right = Math.min(g, w[i + 1]!)
      w[i - 1]! -= left
      w[i + 1]! -= right
      growth = left + right
    } else if (i === 0) {
      const g = Math.round(p * Math.min(ratio * w[i]!, limit(i + 1)))
      growth = Math.min(g, w[i + 1]!)
      w[i + 1]! -= growth
    } else {
      const g = Math.round(p * Math.min(ratio * w[i]!, limit(i - 1)))
      growth = Math.min(g, w[i - 1]!)
      w[i - 1]! -= growth
    }
    w[i]! += growth
  }
  return w
}

useSpring(
  () => props.options.map((_, i) => (grownIndex.value === i && grows(i) ? 1 : 0)),
  (progress) => {
    widthProgress = progress
    // A released item shrinks back once its grow has passed 0.75
    const g = grownIndex.value
    if (g >= 0 && pressedIndex.value !== g && (progress[g] ?? 0) > SHRINK_AFTER) grownIndex.value = -1
    widthsActive = progress.some((p) => p !== 0)
    const w = widthsActive && natural.length === props.options.length ? widthsFor(progress) : null
    buttons.forEach((el, i) => {
      if (!el) return
      el.style.width = w ? `${w[i]}px` : ''
      // A weighted item's flex basis would override the width while it animates
      el.style.flex = w ? 'none' : ''
    })
  },
  FAST_SPATIAL,
)
</script>

<template>
  <div
    ref="rootEl"
    :class="[
      weighted || filling ? 'flex w-full' : 'inline-flex',
      variant === 'standard' ? 'gap-3' : 'gap-0.5', vertical ? 'flex-col' : '', overflowOn ? 'relative min-w-0 max-w-full' : '',
    ]"
    :style="rootStyle"
    :role="radio ? 'radiogroup' : 'group'"
    @keydown="onKeydown"
  >
    <template v-for="(opt, i) in options" :key="String(opt.value)">
      <!-- customItem: the slot draws the item; we only lay it out, hide it when it overflows and watch its press -->
      <div
        v-if="kindOf(opt) === 'custom'"
        :ref="(el) => { buttons[i] = el as HTMLElement | null }"
        class="m3-btn-group-custom relative inline-flex shrink-0"
        :class="[isHidden(i) ? 'm3-btn-group-hidden' : '', isWeighted(opt) ? 'm3-btn-group-weighted' : '']"
        :style="weightVars(opt)"
        :inert="isHidden(i) || undefined"
        :aria-hidden="isHidden(i) || undefined"
        @pointerdown="onPointerDown($event, i)"
        @pointerup="onPointerUp"
        @pointerleave="onPointerUp"
        @pointercancel="onPointerUp"
        @keydown="onItemKeydown($event, i)"
        @keyup="onItemKeyup"
        @focusout="onPointerUp"
      >
        <slot name="custom-item" :option="opt" :index="i" :pressed="pressedIndex === i" />
      </div>
      <button
        v-else
        type="button"
        :ref="(el) => { buttons[i] = el as HTMLElement | null }"
        class="btn-group-item relative inline-flex shrink-0 items-center justify-center gap-2 font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200"
        :class="[
          // Compose's group items are Buttons / ToggleButtons (Surface(onClick)), with minimumInteractiveComponentSize:
          // 48px of height in the layout for the xs / sm sizes
          TOUCH_TARGET, MIN_INTERACTIVE_BLOCK, s.h, s.px, s.text,
          opt.disabled ? '' : 'cursor-pointer',
          isHidden(i) ? 'm3-btn-group-hidden' : '',
          isWeighted(opt) ? 'm3-btn-group-weighted' : '',
          colorsFor(opt),
        ]"
        :style="[minInteractiveVars(null, s.height), weightVars(opt)]"
        :disabled="opt.disabled"
        :inert="isHidden(i) || undefined"
        :aria-hidden="isHidden(i) || undefined"
        :role="radio ? 'radio' : undefined"
        :aria-checked="radio ? checkedOf(opt) : undefined"
        :aria-pressed="radio || kindOf(opt) === 'clickable' ? undefined : checkedOf(opt)"
        :tabindex="radio ? (i === tabStop ? 0 : -1) : undefined"
        :aria-label="opt.label ? undefined : opt.ariaLabel"
        v-ripple="{ disabled: opt.disabled, color: rippleColor }"
        @pointerdown="onPointerDown($event, i)"
        @pointerup="onPointerUp"
        @pointerleave="onPointerUp"
        @pointercancel="onPointerUp"
        @keydown="onItemKeydown($event, i)"
        @keyup="onItemKeyup"
        @focusout="onPointerUp"
        @click="activate(opt)"
      >
        <MIcon v-if="checkmark && checkedOf(opt)" name="check" :size="s.check" />
        <MIcon
          v-else-if="opt.icon || (opt.checkedIcon && checkedOf(opt))"
          :name="(checkedOf(opt) && opt.checkedIcon) || opt.icon!"
          :filled="checkedOf(opt)"
          :size="s.icon"
        />
        <span v-if="opt.label">{{ opt.label }}</span>
      </button>
    </template>

    <!-- ButtonGroupDefaults.OverflowIndicator: a filled icon button with a "More options" tooltip -->
    <div
      v-if="overflowOn"
      ref="indicatorEl"
      class="flex shrink-0"
      :class="{ 'm3-btn-group-hidden': !overflowing }"
      :inert="!overflowing || undefined"
      :aria-hidden="!overflowing || undefined"
    >
      <MMenu>
        <template #trigger>
          <MIconButton v-tooltip="overflowLabel ?? t.moreOptions" variant="filled" :size="size" icon="more_vert" :label="overflowLabel ?? t.moreOptions" />
        </template>
        <template #default="{ close }">
          <!-- Each item's MenuContent: a DropdownMenuItem with its label and icon that runs its action and dismisses -->
          <template v-for="{ opt, i } in hiddenOptions" :key="String(opt.value)">
            <slot v-if="kindOf(opt) === 'custom'" name="custom-menu-item" :option="opt" :index="i" :close="close" />
            <MMenuItem
              v-else-if="kindOf(opt) === 'clickable' || !overflowItemState"
              :icon="opt.icon"
              :disabled="opt.disabled"
              :data-index="i"
              @click="activate(opt)"
            >
              {{ opt.label ?? opt.ariaLabel }}
            </MMenuItem>
            <MMenuItem
              v-else-if="multiSelect || kindOf(opt) === 'toggleable'"
              :icon="opt.icon"
              :checked="checkedOf(opt)"
              :disabled="opt.disabled"
              :keep-open="false"
              :data-index="i"
              @update:checked="activate(opt)"
            >
              {{ opt.label ?? opt.ariaLabel }}
            </MMenuItem>
            <MMenuItem
              v-else
              :icon="opt.icon"
              :selected="checkedOf(opt)"
              :disabled="opt.disabled"
              :data-index="i"
              @click="activate(opt)"
            >
              {{ opt.label ?? opt.ariaLabel }}
            </MMenuItem>
          </template>
        </template>
      </MMenu>
    </div>
  </div>
</template>

<style>
/* Out of the flow but still laid out, so it can be measured (as MAppBarRow's) */
.m3-btn-group-hidden {
  position: absolute;
  top: 0;
  inset-inline-start: 0;
  visibility: hidden;
  pointer-events: none;
}
/* Modifier.weight: a share of the room the other items leave (unlayered, so it beats the items' shrink-0) */
.m3-btn-group-weighted {
  flex: var(--m3-btn-group-weight) 1 0px;
  min-width: 0;
}
/* A custom item's slot fills the item, so it follows the item's width while it grows or gives way */
.m3-btn-group-custom > * {
  flex: 1 1 auto;
}
</style>


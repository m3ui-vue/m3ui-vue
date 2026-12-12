<script setup lang="ts">
/**
 * A flexible surface for grouping related content — three variants following the M3 elevation system, with
 * optional header image, structured title/subtitle, and action buttons.
 *
 * @slot media Custom media content (alternative to the image prop)
 * @slot header Custom header content (overrides title/subtitle props)
 * @slot default Main content area (raw, no wrapper)
 * @slot actions Bottom action buttons (flex row, right-aligned)
 */
import { vRipple } from '../directives/vRipple'
import { computed, ref } from 'vue'
import { colorOf, containerColorStyle } from '../composables/_colorRole'



const props = withDefaults(
  defineProps<{
    /** Card surface style */
    variant?: 'elevated' | 'filled' | 'outlined'
    /**
     * Makes the card an interactive element — hover/press elevation (varies by variant per M3), a focus
     * ring/border on keyboard focus, and reachable/activatable via Tab + Enter/Space, not just mouse.
     * Controls inside it (buttons, links, fields, `data-card-action`) keep their own clicks
     */
    clickable?: boolean
    /**
     * Shortcut that forces the elevated variant regardless of variant — true is equivalent to
     * variant='elevated'
     */
    elevated?: boolean
    /**
     * Disabled visual state (own per-variant color, not just a dimmed one, and content at 38%) and, when
     * combined with clickable, blocks interaction entirely
     */
    disabled?: boolean
    /**
     * Dragged state (M3 DraggedContainerElevation: elevated Level 4, filled/outlined Level 3, plus the 16%
     * dragged state layer). Set it while your drag code moves the card, e.g. from MDragDropList's `dragging`
     */
    dragged?: boolean
    /** src URL for a full-bleed header image */
    image?: string
    /** Alt text for the header image */
    imageAlt?: string
    /** Tailwind height class for the image */
    imageHeight?: string
    /** Card title text */
    title?: string
    /** Supporting text below the title */
    subtitle?: string
    /**
     * Corner shape, as Compose's `shape` parameter: a step of the M3 shape scale (`'medium'`, 12px, is the spec's
     * CardTokens.ContainerShape and the default; `'large'` 16, `'large-increased'` 20, `'extra-large'` 28,
     * `'extra-large-increased'` 32, `'extra-extra-large'` 48 for expressive layouts; `'none'`, `'extra-small'` 4,
     * `'small'` 8, `'full'`) or any CSS border-radius (`'24px'`)
     */
    shape?: CardShape | (string & {})
    /**
     * Container color, as Compose's `CardDefaults.cardColors(containerColor)`: an M3 role (`surface-container`,
     * `primary-container`…) or any CSS color. A disabled card keeps its spec color
     */
    containerColor?: string
    /**
     * Content color (text, and `--m3-content-color` for icon buttons inside): a role or any CSS color. Defaults to
     * the role meant for `containerColor` (Compose's `contentColorFor`), e.g. on-primary-container on
     * primary-container
     */
    contentColor?: string
  }>(),
  { variant: 'elevated', clickable: false, elevated: false, disabled: false, dragged: false },
)

const emit = defineEmits<{
  /**
   * A click on the card. On a `clickable` card, clicks on a control inside it (a button, link, field, or
   * anything marked `data-card-action`) don't count: that control handles its own, as in Compose
   */
  click: [event: MouseEvent]
}>()

const resolvedVariant = computed(() => (props.elevated ? 'elevated' : props.variant))

/*
 * Container colors, verified against androidx Card.kt (CardDefaults.*CardColors) and
 * {Filled,Elevated,Outlined}CardTokens. Compose composites the disabled ones over an opaque color
 * (`.copy(alpha = 0.38f).compositeOver(...)`), so a disabled card is opaque, not see-through:
 *  - elevated: Surface at 38% over Surface = plain `surface`
 *  - filled:   SurfaceVariant at 38% over SurfaceContainerHighest
 *  - outlined: background stays Surface; border is Outline at 12% over SurfaceContainerLow
 * Content color is OnSurface, and OnSurface at 38% (DisabledAlpha) when disabled.
 * Color/border are one class set picked per state, never two competing `bg-*`/`border-*` utilities
 * (they'd resolve by Tailwind's compiled order, not by their order in the class list).
 */
const FILLED_DISABLED_BG = 'color-mix(in srgb, var(--color-surface-variant) 38%, var(--color-surface-container-highest))'

const containerClasses = computed(() => {
  const map = props.disabled
    ? {
        elevated: 'bg-surface',
        filled: 'bg-[color-mix(in_srgb,var(--color-surface-variant)_38%,var(--color-surface-container-highest))]',
        outlined: 'bg-surface border border-[color-mix(in_srgb,var(--color-outline)_12%,var(--color-surface-container-low))]',
      }
    : {
        elevated: 'bg-surface-container-low',
        filled: 'bg-surface-container-highest',
        outlined: 'bg-surface border border-outline-variant',
      }
  return map[resolvedVariant.value]
})

// Expose the card's background as --field-bg so outlined text-field labels
// inside the card automatically match without needing the fieldBg prop.
const fieldBg = computed(() => {
  if (props.containerColor && !props.disabled) return colorOf(props.containerColor)
  if (props.disabled) return resolvedVariant.value === 'filled' ? FILLED_DISABLED_BG : 'var(--color-surface)'
  return {
    elevated: 'var(--color-surface-container-low)',
    filled: 'var(--color-surface-container-highest)',
    outlined: 'var(--color-surface)',
  }[resolvedVariant.value]
})

/*
 * Elevation per state (CardDefaults.cardElevation / elevatedCardElevation / outlinedCardElevation):
 *
 *            rest  hover  focus  pressed  dragged  disabled
 *  elevated   1     2      1      1        4        1
 *  filled     0     1      0      0        3        0
 *  outlined   0     0      0      0        3        0
 *
 * Outlined: OutlinedCardTokens says hover Level1, but `outlinedCardElevation()` defaults hovered, pressed and
 * focused to `defaultElevation` (Level0), so the composable never lifts it. A disabled elevated card keeps
 * Level1. Pressed is tracked in JS, not with CSS :active (which every ancestor of a pressed nested button
 * matches), and a pressed or dragged card drops the `hover:` class, which would outrank the plain one.
 */
const ELEVATION: Record<'elevated' | 'filled' | 'outlined', { rest: string; hover: string; pressed: string; dragged: string; disabled: string }> = {
  elevated: { rest: 'shadow-elevation-1', hover: 'hover:shadow-elevation-2', pressed: 'shadow-elevation-1', dragged: 'shadow-elevation-4', disabled: 'shadow-elevation-1' },
  filled: { rest: 'shadow-none', hover: 'hover:shadow-elevation-1', pressed: 'shadow-none', dragged: 'shadow-elevation-3', disabled: 'shadow-none' },
  outlined: { rest: 'shadow-none', hover: '', pressed: 'shadow-none', dragged: 'shadow-elevation-3', disabled: 'shadow-none' },
}

/*
 * Focus indicator: Compose's Card draws none (a web plus); these follow the tokens. Elevated/filled get a
 * `secondary` ring (FocusIndicatorColor); outlined darkens its own border to `on-surface` (FocusOutlineColor).
 */
const FOCUS: Record<'elevated' | 'filled' | 'outlined', string> = {
  elevated: 'focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2',
  filled: 'focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2',
  outlined: 'focus-visible:outline-none focus-visible:border-on-surface',
}

// State layer (StateLayerTokens: 8% hover, 10% focus and press, 16% dragged), same before:-pseudo pattern as
// MButton/MFab. Needed because the card has a real background to preserve underneath.
const STATE_LAYER =
  'relative ' +
  "before:content-[''] before:pointer-events-none before:absolute before:inset-0 " +
  'before:bg-on-surface before:opacity-0 before:transition-opacity before:duration-150'

const isInteractive = computed(() => props.clickable && !props.disabled)
const isDragged = computed(() => props.dragged && !props.disabled)
const pressed = ref(false)

const stateClasses = computed(() => {
  const v = resolvedVariant.value
  const e = ELEVATION[v]
  if (props.disabled) return e.disabled
  if (isDragged.value) return [e.dragged, STATE_LAYER, 'before:opacity-[0.16]', props.clickable ? FOCUS[v] : '']
  if (!isInteractive.value) return e.rest
  if (pressed.value) return [e.pressed, STATE_LAYER, 'before:opacity-[0.1]', FOCUS[v]]
  return [e.rest, e.hover, STATE_LAYER, 'hover:before:opacity-[0.08] focus-visible:before:opacity-[0.1]', FOCUS[v]]
})

// Controls inside the card (MButton, MIconButton, MSwitch, links, fields…) handle their own press and click
const NESTED_CONTROL =
  'button, a[href], input, select, textarea, label, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="radio"], [contenteditable], [data-card-action]'
function onNestedControl(e: Event) {
  const root = e.currentTarget as HTMLElement
  const control = (e.target as Element | null)?.closest?.(NESTED_CONTROL)
  return !!control && control !== root && root.contains(control)
}

const shapeClass = computed(() => (props.shape && props.shape in CARD_SHAPES ? CARD_SHAPES[props.shape as CardShape] : props.shape ? '' : CARD_SHAPES.medium))
const rootStyle = computed(() => ({
  '--field-bg': fieldBg.value,
  ...(props.shape && !(props.shape in CARD_SHAPES) ? { borderRadius: props.shape } : {}),
  // Compose's disabledContainerColor/disabledContentColor default to the spec's, whatever the enabled colors
  ...(props.disabled ? {} : containerColorStyle(props.containerColor, props.contentColor)),
}))

function onPointerDown(e: PointerEvent) {
  if (!isInteractive.value || e.button !== 0 || onNestedControl(e)) return
  pressed.value = true
  const release = () => {
    pressed.value = false
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
}

function onClick(e: MouseEvent) {
  if (props.clickable && (props.disabled || onNestedControl(e))) return
  emit('click', e)
}

// A plain div has no native keyboard behavior: role="button" + tabindex make it reachable, and Enter/Space
// trigger a native click on the root. Only for keys pressed on the card itself: Enter on a button inside the
// card used to fire the card's click and cancel the button's own.
function onKeydown(event: KeyboardEvent) {
  if (!isInteractive.value || event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    ;(event.currentTarget as HTMLElement).click()
  }
}
</script>

<script lang="ts">
// M3 shape scale names (ShapeKeyTokens) → theme.css's --radius-* steps
const CARD_SHAPES = {
  none: 'rounded-none',
  'extra-small': 'rounded-xs',
  small: 'rounded-sm',
  medium: 'rounded-md',
  large: 'rounded-lg',
  'large-increased': 'rounded-lg-increased',
  'extra-large': 'rounded-xl',
  'extra-large-increased': 'rounded-xl-increased',
  'extra-extra-large': 'rounded-xxl',
  full: 'rounded-full',
} as const
export type CardShape = keyof typeof CARD_SHAPES
</script>

<template>
  <div
    v-ripple="isInteractive ? { disabled } : false"
    class="overflow-hidden transition-shadow duration-150 [--m3-content-color:currentColor]"
    :class="[
      shapeClass,
      containerClasses,
      stateClasses,
      disabled ? 'text-on-surface/38' : 'text-on-surface',
      isInteractive ? 'cursor-pointer' : '',
      disabled ? 'cursor-not-allowed pointer-events-none' : '',
    ]"
    :style="rootStyle"
    :role="clickable ? 'button' : undefined"
    :tabindex="isInteractive ? 0 : undefined"
    :aria-disabled="clickable && disabled ? 'true' : undefined"
    :data-dragged="isDragged ? '' : undefined"
    @pointerdown="onPointerDown"
    @click="onClick"
    @keydown="onKeydown"
  >
    <!-- Optional header image -->
    <div v-if="image || $slots.media" :class="['w-full overflow-hidden', imageHeight ?? 'h-48']">
      <img
        v-if="image"
        :src="image"
        :alt="imageAlt ?? ''"
        class="h-full w-full object-cover"
      />
      <slot v-else name="media" />
    </div>

    <div v-if="$slots.header" class="px-4 pt-4 pb-2">
      <slot name="header" />
    </div>
    <div v-else-if="title" class="px-4 pt-4 pb-2">
      <h3 class="text-title-large font-medium">{{ title }}</h3>
      <p v-if="subtitle" class="mt-1 text-body-medium" :class="disabled ? '' : 'text-on-surface-variant'">{{ subtitle }}</p>
    </div>

    <slot />

    <div v-if="$slots.actions" class="flex justify-end gap-2 px-4 pt-2 pb-4">
      <slot name="actions" />
    </div>
  </div>
</template>

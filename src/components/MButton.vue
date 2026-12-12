<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * The standard M3 button — five variants, five expressive size tiers, and either color.
 *
 * @slot default The button's label.
 */
import { inkFor, parseHex } from '../composables/_colorUtils'
import { computed, ref } from 'vue'
import { DEFAULT_EFFECTS, useSpring } from '../composables/_useSpring'
import MSpinner from './MSpinner.vue'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { MIN_INTERACTIVE_BLOCK, minInteractiveVars } from '../composables/_touchTarget'

const NAMED_COLORS = ['primary', 'secondary', 'tertiary', 'error'] as const
type NamedColor = (typeof NAMED_COLORS)[number]

// Classes per named color and variant. Written out in full so Tailwind's scanner sees every one. `primary` is the
// spec's default look (its tonal button is secondary-container, ButtonDefaults.filledTonalButtonColors()); the other
// roles are a plus over Compose, whose buttons take colors only through ButtonColors: each paints the variant with
// its own role (filled → the role, tonal → the role's container, elevated/outlined/text → the role as content).
const HOVER_LIFT = 'not-disabled:hover:shadow-elevation-1 not-disabled:active:shadow-none'
const ELEVATED = 'bg-surface-container-low shadow-elevation-1 not-disabled:hover:shadow-elevation-2'
const VARIANT_COLORS: Record<NamedColor, Record<'filled' | 'tonal' | 'elevated' | 'outlined' | 'text', string>> = {
  primary: {
    filled: `bg-primary text-on-primary ${HOVER_LIFT}`,
    tonal: `bg-secondary-container text-on-secondary-container ${HOVER_LIFT}`,
    elevated: `${ELEVATED} text-primary`,
    // OutlinedButtonTokens.OutlineColor = ColorSchemeKeyTokens.OutlineVariant, not Outline
    outlined: 'border border-outline-variant text-primary',
    text: 'text-primary',
  },
  secondary: {
    filled: `bg-secondary text-on-secondary ${HOVER_LIFT}`,
    tonal: `bg-secondary-container text-on-secondary-container ${HOVER_LIFT}`,
    elevated: `${ELEVATED} text-secondary`,
    outlined: 'border border-outline-variant text-secondary',
    text: 'text-secondary',
  },
  tertiary: {
    filled: `bg-tertiary text-on-tertiary ${HOVER_LIFT}`,
    tonal: `bg-tertiary-container text-on-tertiary-container ${HOVER_LIFT}`,
    elevated: `${ELEVATED} text-tertiary`,
    outlined: 'border border-outline-variant text-tertiary',
    text: 'text-tertiary',
  },
  error: {
    filled: `bg-error text-on-error ${HOVER_LIFT}`,
    tonal: `bg-error-container text-on-error-container ${HOVER_LIFT}`,
    elevated: `${ELEVATED} text-error`,
    outlined: 'border border-error text-error',
    text: 'text-error',
  },
}

const props = withDefaults(
  defineProps<{
    /** Visual style of the button */
    variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated'
    /**
     * A color role ('primary' | 'secondary' | 'tertiary' | 'error') OR any CSS color string
     * ('red', '#e91e63', 'oklch(0.6 0.2 0)', …). A role paints every variant with its own tokens: filled → the role
     * and its on-color, tonal → its container (`tertiary` → tertiary-container; `primary` keeps the spec's
     * secondary-container), elevated/outlined/text → the role as the label color. Roles other than primary are a
     * plus: Compose's buttons take colors only through `ButtonColors`.
     * When a CSS color is passed, --color-primary is overridden for this button; its text is black or white by
     * contrast for a hex color, white for any other form (set `contentColor` to choose).
     */
    color?: NamedColor | (string & {})
    /** HTML button type */
    type?: 'button' | 'submit' | 'reset'
    /** Disables interaction */
    disabled?: boolean
    /** Shows a spinner and disables the button */
    loading?: boolean
    /** Material Symbol icon name shown next to the label */
    icon?: string
    /** Draw the icon filled (Material Symbols' FILL axis), e.g. a starred star or a play icon */
    iconFilled?: boolean
    /** Which side of the label the icon renders on */
    // Which side of the label `icon` renders on. Real M3 buttons support both via
    // `ButtonDefaults.contentPaddingFor(hasStartIcon/hasEndIcon)` — padding ends up identical
    // either way at every tier, so this only changes render order, not spacing.
    iconPos?: 'leading' | 'trailing'
    /**
     * M3's 5-tier expressive button sizing (xs: 32px, sm: 40px, md: 56px, lg: 96px, xl: 136px) — lg/xl are
     * meant for hero-style prominent buttons, not everyday UI
     */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    /**
     * Button shape — rounded (pill, always) or squared (corner radius scales with size: 12px xs/sm, 16px md,
     * 28px lg/xl)
     */
    shape?: 'rounded' | 'squared'
    /**
     * M3 Expressive's press morph (Compose's `shapes = ButtonDefaults.shapes()` overload): the corners close to the
     * tier's PressedContainerShape while pressed (8px xs/sm, 12px md, 16px lg/xl) and open back, on the DefaultEffects
     * spring (no bounce)
     */
    morph?: boolean
    /** Vue Router destination — renders as RouterLink instead of button */
    to?: string | Record<string, any>
    /**
     * A URL: renders an `<a href>` with the same look, state layer and ripple, for external links (`to` is for
     * vue-router). Disabled or loading, it's a disabled button with no href. A web plus: Compose's buttons have
     * no links
     */
    href?: string
    /** With `href`: the link's target (`_blank` for a new tab) */
    target?: string
    /** With `href`: the link's rel. Defaults to `noopener noreferrer` when `target` is `_blank` */
    rel?: string
    /** Any CSS color for the press ripple; defaults to the button's content color */
    rippleColor?: string
    /**
     * Label and icon color, over what the variant and `color` give: an M3 role (`on-surface` for a neutral text
     * button, `on-primary-container`…) or any CSS color (`#000` on a white filled button). Disabled buttons keep
     * their own
     */
    contentColor?: string
  }>(),
  {
    variant: 'filled',
    color: 'primary',
    type: 'button',
    disabled: false,
    loading: false,
    iconPos: 'leading',
    size: 'sm',
    shape: 'rounded',
    morph: () => globalDefault('MButton', 'morph', false),
  },
)

// A disabled (or loading) link renders as a disabled button: no href, no navigation
const tag = computed(() => (props.disabled || props.loading ? 'button' : props.href ? 'a' : props.to ? 'RouterLink' : 'button'))
const linkRel = computed(() => props.rel ?? (props.target === '_blank' ? 'noopener noreferrer' : undefined))

const isCustomColor = computed(
  () => !!props.color && !(NAMED_COLORS as readonly string[]).includes(props.color),
)

const customStyle = computed(() => {
  if (!isCustomColor.value) return undefined
  return {
    '--color-primary': props.color,
    // Black or white by contrast when the color is a hex literal; white otherwise (set contentColor to override)
    '--color-on-primary': parseHex(props.color!) ? inkFor(props.color!) : '#ffffff',
    // color-mix, not a hex alpha suffix: works with any CSS color (rgb(), a name, var(--x)…)
    '--color-primary-container': `color-mix(in srgb, ${props.color} 20%, transparent)`,
    '--color-on-primary-container': props.color,
    // The tonal variant draws with the secondary container: point it at the same tint, or a custom color never
    // reached tonal buttons at all
    '--color-secondary-container': `color-mix(in srgb, ${props.color} 20%, transparent)`,
    '--color-on-secondary-container': props.color,
  }
})

const isError = computed(() => props.color === 'error')

// Color-role names (`on-surface`, `secondary-container`…) read the theme's token; anything else is a CSS color
const ROLE = /^(on-)?(primary|secondary|tertiary|error|surface|surface-variant|inverse-surface|inverse-primary)(-container|-variant)?$/
const style = computed(() => {
  const c = props.contentColor
  const mi = minInteractiveVars(null, s.value.height)
  if (!c || props.disabled || props.loading) return { ...mi, ...customStyle.value }
  return { ...mi, ...customStyle.value, color: ROLE.test(c) ? `var(--color-${c})` : c }
})

// M3's minimum interactive size (Button.kt's Surface(onClick) applies Modifier.minimumInteractiveComponentSize(),
// 48dp): the 32px and 40px sizes take 48px of height in the layout, the button centered in it (MIN_INTERACTIVE_BLOCK,
// a margin from theme.css; a margin utility on the button or `--m3-min-interactive-size: 0px` on a container turns
// it off). Only the height: a button's width follows its label and is wider than 48px anyway. On a touch screen
// (pointer: coarse) an invisible box of at least 48px centered on the button also takes the tap. Needs the button
// not to clip (no overflow-hidden): the state layer rounds itself instead, and the ripple clips in its own layer.
const base =
  'relative inline-flex items-center justify-center font-medium ' +
  'whitespace-nowrap transition-[box-shadow,background-color,color] duration-150 select-none cursor-pointer ' +
  "pointer-coarse:after:content-[''] pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:size-full pointer-coarse:after:min-h-12 pointer-coarse:after:min-w-12 " +
  'disabled:cursor-not-allowed disabled:shadow-none disabled:text-on-surface/38 ' +
  "before:content-[''] before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] " +
  'before:bg-current before:opacity-0 before:transition-opacity before:duration-150 ' +
  'not-disabled:hover:before:opacity-[0.08] not-disabled:focus-visible:before:opacity-[0.1] not-disabled:active:before:opacity-[0.1]'

// M3 disabled tokens: container at 10% on-surface opacity (DisabledContainerOpacity, same
// across Filled/Tonal/Elevated), content/label always at 38% on-surface (handled in `base`
// above, applies to every variant including text/elevated which have no container). The
// outlined border uses the SAME color role as its enabled border (OutlineVariant, not
// on-surface) just dimmed to that 10% too — see `variantClasses`' outlined case below for
// why the enabled color is also outline-variant, not outline.
const disabledContainerClasses = computed(() => {
  switch (props.variant) {
    case 'filled':
    case 'tonal':
    case 'elevated':
      return 'disabled:bg-on-surface/10'
    case 'outlined':
      return isError.value ? 'disabled:border-error/10' : 'disabled:border-outline-variant/10'
    default:
      return ''
  }
})

/*
 * M3's newer 5-tier "expressive" button sizing (Button{XSmall,Small,Medium,Large,
 * XLarge}Tokens.kt + Button.kt's size-variant overloads — @ExperimentalMaterial3ExpressiveApi
 * in Compose, but this `size` prop is deliberately implementing exactly that system, same
 * as MFabMenu/MLoadingIndicator already do for other Expressive-only components). Content
 * padding is IDENTICAL whether or not an icon is present at every tier in the default
 * (non "precision pointer") mode — e.g. `IconMediumLeadingPadding = MediumLeadingPadding`
 * verbatim in the real source — so there's deliberately no separate icon-vs-no-icon padding
 * split here, unlike the old version of this file which had one (and got the values wrong
 * in both directions). `gap` between icon and label also varies by tier (IconLabelSpace),
 * not a flat value for every size.
 */
const sizeMap = {
  xs: { h: 'h-8', text: 'text-label-large', icon: 20, spinner: 16, gap: 'gap-1', px: 'px-3', pxText: 'px-2', squareRadius: 'rounded-md', height: 32, square: 12, pressed: 8 },
  sm: { h: 'h-10', text: 'text-label-large', icon: 20, spinner: 16, gap: 'gap-2', px: 'px-4', pxText: 'px-3', squareRadius: 'rounded-md', height: 40, square: 12, pressed: 8 },
  md: { h: 'h-14', text: 'text-title-medium', icon: 24, spinner: 18, gap: 'gap-2', px: 'px-6', pxText: 'px-3', squareRadius: 'rounded-lg', height: 56, square: 16, pressed: 12 },
  lg: { h: 'h-24', text: 'text-headline-small', icon: 32, spinner: 26, gap: 'gap-3', px: 'px-12', pxText: 'px-4', squareRadius: 'rounded-xl', height: 96, square: 28, pressed: 16 },
  xl: { h: 'h-[136px]', text: 'text-headline-large', icon: 40, spinner: 34, gap: 'gap-4', px: 'px-16', pxText: 'px-4', squareRadius: 'rounded-xl', height: 136, square: 28, pressed: 16 },
}

const s = computed(() => sizeMap[props.size] ?? sizeMap.sm)
const sizeClasses = computed(() => `${s.value.h} ${s.value.text} ${s.value.gap}`)
const iconSize = computed(() => s.value.icon)
const spinnerSize = computed(() => s.value.spinner)

const px = computed(() => props.variant === 'text' ? s.value.pxText : s.value.px)

// Squared shape radius scales with size, matching each tier's own ContainerShapeSquare
// token (ButtonXSmallTokens/ButtonSmallTokens use CornerMedium=12px, ButtonMediumTokens
// CornerLarge=16px, ButtonLargeTokens/ButtonXLargeTokens CornerExtraLarge=28px) — the
// pill (ContainerShapeRound) is CornerFull at every tier, so that half doesn't vary.
const shapeClass = computed(() => props.shape === 'squared' ? s.value.squareRadius : 'rounded-full')

// Press morph (Button.kt's shapeByInteraction with ButtonDefaults.shapesFor(height): pressed → the tier's
// PressedContainerShape, else the resting round/square shape), on DefaultEffects, which the source picks "to prevent
// any bounce". Only with `morph`, like Compose's `shapes` overload; written imperatively, never through :style.
const rootEl = ref<unknown>(null)
const pressed = ref(false)
useSpring(
  () => {
    if (!props.morph) return []
    const t = s.value
    return [pressed.value ? t.pressed : props.shape === 'squared' ? t.square : t.height / 2]
  },
  (v) => {
    // A RouterLink root is a component instance
    const r = rootEl.value as { $el?: unknown } | null
    const el = r instanceof HTMLElement ? r : r?.$el
    if (el instanceof HTMLElement) el.style.borderRadius = v.length ? `${v[0]}px` : ''
  },
  DEFAULT_EFFECTS,
)
function press(on: boolean) {
  pressed.value = on && props.morph && !props.disabled && !props.loading
}
function onKey(e: KeyboardEvent, on: boolean) {
  // A key press is a press too (Compose's PressInteraction from Enter / Space)
  if (e.key === ' ' || e.key === 'Enter') press(on)
}

const variantClasses = computed(() => {
  // A CSS color overrides the primary roles inline (customStyle), so it draws with primary's classes
  const named = (isCustomColor.value ? 'primary' : props.color) as NamedColor
  return VARIANT_COLORS[named]?.[props.variant] ?? ''
})
</script>

<template>
  <component
    :is="tag"
    ref="rootEl"
    :to="tag === 'RouterLink' ? to : undefined"
    :href="tag === 'a' ? href : undefined"
    :target="tag === 'a' ? target : undefined"
    :rel="tag === 'a' ? linkRel : undefined"
    :type="tag === 'button' ? type : undefined"
    :disabled="tag === 'a' ? undefined : disabled || loading"
    :class="[base, MIN_INTERACTIVE_BLOCK, shapeClass, sizeClasses, px, variantClasses, disabledContainerClasses]"
    :style="style"
    v-ripple="{ disabled: disabled || loading, color: rippleColor }"
    @pointerdown="press(true)"
    @pointerup="press(false)"
    @pointerleave="press(false)"
    @pointercancel="press(false)"
    @keydown="onKey($event, true)"
    @keyup="onKey($event, false)"
    @blur="press(false)"
  >
    <template v-if="iconPos === 'leading'">
      <MSpinner v-if="loading" :size="spinnerSize" />
      <MIcon v-else-if="icon" :name="icon" :size="iconSize" :filled="iconFilled" />
    </template>
    <slot />
    <template v-if="iconPos === 'trailing'">
      <MSpinner v-if="loading" :size="spinnerSize" />
      <MIcon v-else-if="icon" :name="icon" :size="iconSize" :filled="iconFilled" />
    </template>
  </component>
</template>

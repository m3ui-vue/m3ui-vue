<script setup lang="ts">
/**
 * A Floating Action Button for the primary action of a screen. Supports extended (icon+label), a toggle FAB that
 * morphs into a close button (`toggle`), show/hide (`visible`), a speed-dial of small items, or a fully custom
 * expanding panel via the `#content` slot.
 *
 * @slot content A panel anchored to the FAB that opens when you press it, instead of the `items` speed dial.
 *   `close()` closes it, `open` says whether it's open (it stays mounted while closed with `keepContent`), `space`
 *   is the room in px between the FAB and the window edge in the panel's direction.
 * @event click Emitted when the FAB itself is clicked (not a speed-dial item)
 * @event update:checked The toggle FAB's (or the speed dial's/panel's) open state changed
 */
import MPortal from './_MPortal.vue'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, useAttrs, useSlots, watch } from 'vue'
import { DEV, checkAccessibleName } from '../composables/_devWarn'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { schemeSpring, useSpring, type SpringSpec } from '../composables/_useSpring'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useFollowAnchor } from '../composables/_useFollowAnchor'
import { playSamples, prefersReducedMotion, springTrack } from '../composables/_springAnimation'
import { isRtl } from '../composables/_rtl'
import { MIN_INTERACTIVE, minInteractiveVars } from '../composables/_touchTarget'

export interface SpeedDialItem {
  icon: string
  label?: string
  to?: string | Record<string, any>
  onClick?: () => void
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Material Symbol icon name */
    icon: string
    /** Extended FAB label text */
    label?: string
    /**
     * Extended FAB only: false collapses it to a plain FAB (the label fades out and the width shrinks to a
     * square), e.g. while the content scrolls. Compose's `expanded`
     */
    expanded?: boolean
    /** Extended FAB only: the icon before the label (default, Compose's only layout) or after it */
    iconPos?: 'leading' | 'trailing'
    /** Color scheme; defaults to primary, or secondary inside an MBottomAppBar */
    color?: 'primary' | 'secondary' | 'tertiary' | 'surface'
    /**
     * FAB size. With a `label`, small/medium/large are M3 Expressive's extended FABs (56/80/96px, 24/28/36px icons,
     * title-medium, title-large and headline-small labels); regular is the baseline extended FAB
     */
    size?: 'small' | 'regular' | 'medium' | 'large'
    /**
     * Shows or hides the FAB: it scales to 20% toward `visibleAlignment` and fades (FastSpatial/FastEffects), then
     * leaves the layout. Compose's `Modifier.animateFloatingActionButton`, e.g. to hide it while a list scrolls
     */
    visible?: boolean
    /** The point the FAB scales toward when hidden and from when shown (start/end follow the text direction) */
    visibleAlignment?: 'center' | 'top' | 'bottom' | 'start' | 'end' | 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end'
    /** Lowered elevation (level 1, 2 on hover) for less emphasis: `FloatingActionButtonDefaults.loweredElevation()` */
    lowered?: boolean
    /**
     * Toggle FAB (M3's ToggleFloatingActionButton): `checked` (v-model) morphs it into a 56dp circle in the role's
     * strong color with a 20dp `checkedIcon`, the button that closes a FAB menu
     */
    toggle?: boolean
    /** The toggle FAB's state, or the speed dial's/panel's open state (`v-model:checked`) */
    checked?: boolean
    /** The toggle FAB's icon while checked; it swaps in halfway through the morph */
    checkedIcon?: string
    /** Accessible name; an icon-only FAB needs one (an extended FAB's label already is) */
    ariaLabel?: string
    /** Disables interaction */
    disabled?: boolean
    /** Speed-dial child items (see `SpeedDialItem`) */
    items?: SpeedDialItem[]
    /** Speed-dial expand direction */
    direction?: 'up' | 'down' | 'left' | 'right' | 'radial'
    /** Vue Router destination — renders as RouterLink instead of button */
    to?: string | Record<string, any>
    /** Keep speed-dial open after clicking an item or clicking outside */
    persistent?: boolean
    /** For the `up`/`down` #content panel only: which edge it anchors to when
     *  it's wider than the FAB itself, following the text direction. 'start'
     *  (default) lines up the start edges (left, right in RTL); 'end' the end
     *  edges, which keeps a wide panel from running off-screen when the FAB
     *  sits in the bottom-end corner, a common placement. */
    align?: 'start' | 'end'
    /** Dims the rest of the screen behind the #content panel while open (has
     *  no effect on the `items` speed dial). A plain sibling with its own
     *  fade transition, independent of the panel's enter/leave transform, so
     *  it doesn't visually shrink/lag along with it. */
    scrim?: boolean
    /** How the #content panel itself animates open/closed. 'scale' (default)
     *  is the original fade+scale. 'fade' drops the scale — use this when the
     *  slot content already animates its own entrance (e.g. a staggered
     *  per-item reveal), so the panel doesn't *also* scale as a group on top
     *  of that; it still gives Vue a real transition to wait for on close, so
     *  the content's own leave animation has time to play instead of just
     *  vanishing. 'none' skips any panel-level transition entirely. */
    contentTransition?: 'scale' | 'fade' | 'none'
    /**
     * Keeps the #content panel mounted after it first opens (hidden and inert while closed), so the slot can play
     * its own close animation from the `open` slot prop
     */
    keepContent?: boolean
    /**
     * Closes the speed dial/panel when anything scrolls (default). False keeps it open and follows the FAB, closing
     * only once the FAB is scrolled out of sight
     */
    closeOnScroll?: boolean
    /** Any CSS color for the press ripple; defaults to the FAB's content color */
    rippleColor?: string
    /**
     * Motion scheme of the FAB's springs: 'expressive', 'standard', or 'app' (createM3UI's `motionScheme`). Unset,
     * the toggle FAB's morph uses Expressive (ToggleFloatingActionButton is an Expressive component, and bounces
     * there) and everything else follows the app
     */
    motionScheme?: 'expressive' | 'standard' | 'app'
  }>(),
  {
    color: undefined,
    size: 'regular',
    expanded: true,
    iconPos: 'leading',
    visible: true,
    visibleAlignment: 'bottom-end',
    lowered: false,
    toggle: false,
    checked: undefined,
    checkedIcon: 'close',
    disabled: false,
    direction: 'up',
    persistent: false,
    align: 'start',
    scrim: false,
    contentTransition: 'scale',
    keepContent: false,
    closeOnScroll: true,
  },
)

const fabTag = computed(() => props.to ? 'RouterLink' : 'button')

const emit = defineEmits<{ click: [MouseEvent]; 'update:checked': [boolean] }>()

const slots = useSlots()
const open = ref(props.checked ?? false)
watch(() => props.checked, (v) => { if (v !== undefined) open.value = v })
watch(open, (v) => { if (v !== props.checked) emit('update:checked', v) })
const fabEl = ref<HTMLElement>()
const contentEl = ref<HTMLElement>()

const hasItems = computed(() => !!props.items?.length)
const hasContent = computed(() => !!slots.content)
const isExpandable = computed(() => hasItems.value || hasContent.value)
// Once opened, a keepContent panel stays mounted
const contentKept = ref(false)
watch(open, (v) => { if (v && props.keepContent) contentKept.value = true })

// Inside an MBottomAppBar: secondary and flat (bottomAppBarFabColor, bottomAppBarFabElevation)
const inBottomAppBar = inject('m-bottom-app-bar', false)
// In MToolbar's #fab slot: the toolbar sizes it (56 → 80px as it collapses), with the floating toolbar FAB's color
// and elevation (FloatingToolbarDefaults.StandardFloatingActionButton / VibrantFloatingActionButton)
const inToolbar = inject<{ color: 'primary' | 'tertiary' } | null>('m-toolbar-fab', null)
const color = computed(() => props.color ?? inToolbar?.color ?? (inBottomAppBar ? 'secondary' : 'primary'))

const colorMap: Record<string, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  surface: 'bg-surface-container-high text-primary',
}

// FabPrimaryContainerTokens: level 3, 4 on hover; FloatingActionButtonDefaults.loweredElevation(): 1, 2 on hover.
// The toggle FAB has a constant level 3 (FabShadowElevation in FloatingActionButtonMenu.kt)
const elevationClasses = computed(() => {
  if (inBottomAppBar) return ''
  if (props.toggle) return 'shadow-elevation-3'
  if (inToolbar) return 'shadow-elevation-2 hover:shadow-elevation-3 active:shadow-elevation-2'
  if (props.lowered) return 'shadow-elevation-1 hover:shadow-elevation-2 active:shadow-elevation-1'
  return 'shadow-elevation-3 hover:shadow-elevation-4 active:shadow-elevation-3'
})

// Extended FABs (androidx FloatingActionButton.kt). Baseline (`regular`): 16dp start, 12dp icon-to-label,
// 20dp end, 80dp minimum width, labelLarge (ExtendedFabSmallTokens.LabelText). Small/Medium/Large
// (ExtendedFab{Small,Medium,Large}Tokens): leading = trailing space (16/26/28dp), minimum width = height
// (56/80/96dp), IconLabelSpace 8/12/16dp, icon 24/28/36dp, CornerLarge/CornerLargeIncreased/CornerExtraLarge;
// labels titleMedium (SmallExtendedFabTextStyle, not the token's outdated labelLarge)/titleLarge/headlineSmall.
// A trailing icon (`iconPos`, not in Compose's icon + text overload) mirrors the paddings and the gap.
const EXTENDED = {
  // lead: the padding on the icon's side; radius: the container's corner
  regular: { px: 56, icon: 24, lead: 16, radius: 16, gap: ['ps-3', 'pe-3'], box: ['h-14 min-w-20 rounded-2xl ps-4 pe-5', 'h-14 min-w-20 rounded-2xl ps-5 pe-4'], text: 'text-label-large font-medium' },
  small: { px: 56, icon: 24, lead: 16, radius: 16, gap: ['ps-2', 'pe-2'], box: ['h-14 min-w-14 rounded-2xl px-4', 'h-14 min-w-14 rounded-2xl px-4'], text: 'text-title-medium font-medium' },
  medium: { px: 80, icon: 28, lead: 26, radius: 20, gap: ['ps-3', 'pe-3'], box: ['h-20 min-w-20 rounded-lg-increased px-[26px]', 'h-20 min-w-20 rounded-lg-increased px-[26px]'], text: 'text-title-large' },
  large: { px: 96, icon: 36, lead: 28, radius: 28, gap: ['ps-4', 'pe-4'], box: ['h-24 min-w-24 rounded-xl px-7', 'h-24 min-w-24 rounded-xl px-7'], text: 'text-headline-small' },
} as const
type Extended = (typeof EXTENDED)[keyof typeof EXTENDED]
// In a toolbar the FAB is always the square one: its label only names it
const extended = computed(() => (props.label && !inToolbar ? EXTENDED[props.size] : null))
const trailing = computed(() => !!extended.value && props.iconPos === 'trailing')
const side = computed(() => (trailing.value ? 1 : 0))
// The padding on the icon's side, which the collapse centers the icon with
const leadProp = computed(() => (trailing.value ? 'paddingInlineEnd' : 'paddingInlineStart') as 'paddingInlineEnd' | 'paddingInlineStart')

const fabSizeClasses = computed(() => {
  if (extended.value) return extended.value.box[side.value]
  if (inToolbar) return 'h-full w-full rounded-2xl'
  switch (props.size) {
    case 'small': return 'h-10 w-10 rounded-md'
    case 'medium': return 'h-20 w-20 rounded-lg-increased'
    case 'large': return 'h-24 w-24 rounded-[28px]'
    default: return 'h-14 w-14 rounded-2xl'
  }
})

const fabIconSize = computed(() => {
  if (extended.value) return extended.value.icon
  switch (props.size) {
    case 'small': return 24
    case 'medium': return 28
    // FabLargeTokens.IconSize (FloatingActionButtonDefaults.LargeIconSize)
    case 'large': return 36
    default: return 24
  }
})

const fabPx = computed(() => {
  if (extended.value) return extended.value.px
  switch (props.size) {
    case 'small': return 40
    case 'medium': return 80
    case 'large': return 96
    default: return 56
  }
})

// Toggle FAB (ToggleFloatingActionButton, FloatingActionButtonMenu.kt): checkedProgress on FastSpatial lerps the
// size from the FAB's (56/80/96) to FabMenuBaselineTokens.CloseButtonContainerHeight (56), the corner from 16/20/28
// to half of that (a circle), the container from PrimaryContainer to Primary, the icon from OnPrimaryContainer to
// OnPrimary and from 24/28/36 to CloseButtonIconSize (20); the icon swaps past 0.5 (the samples' Add → Close). The
// button sits in a box of its unchecked size, at its top end (contentAlignment = Alignment.TopEnd).
// Our extensions: the small FAB (40, corner 12), the secondary/tertiary/surface roles and an extended trigger, which
// collapses to its square first (the `expanded` animation) and morphs from there.
const TOGGLE_TO = 56
const TOGGLE_ICON = 20
const TOGGLE_CORNER: Record<string, number> = { small: 12, regular: 16, medium: 20, large: 28 }
const TOGGLE_COLORS: Record<string, [string, string, string, string]> = {
  primary: ['primary-container', 'primary', 'on-primary-container', 'on-primary'],
  secondary: ['secondary-container', 'secondary', 'on-secondary-container', 'on-secondary'],
  tertiary: ['tertiary-container', 'tertiary', 'on-tertiary-container', 'on-tertiary'],
  surface: ['surface-container-high', 'primary', 'primary', 'on-primary'],
}
const isToggle = computed(() => props.toggle && !inToolbar)
const toggleFrom = computed(() => ({
  size: fabPx.value,
  corner: extended.value ? extended.value.radius : TOGGLE_CORNER[props.size] ?? 16,
}))
// The box keeps the unchecked size, so the page around it doesn't move while it morphs
const toggleBox = computed(() => {
  if (!isToggle.value) return undefined
  const px = `${toggleFrom.value.size}px`
  return { height: px, ...(!extended.value && { width: px }), alignItems: 'flex-start', justifyContent: 'flex-end' }
})
const showChecked = ref(isToggle.value && open.value)
const mix = (a: string, b: string, t: number) => `color-mix(in oklab, var(--color-${a}), var(--color-${b}) ${(t * 100).toFixed(2)}%)`

// What the extended FAB shows: the label folds away while collapsed, or while a toggle FAB is checked
const isExpanded = computed(() => props.expanded && !(isToggle.value && open.value))

// Collapsing an extended FAB: the width lerps from the square (the minimum width) to the full width, unclamped like
// Compose's `lerp` (an Expressive spring overshoots the full width and undershoots the square), the label fades, and
// it leaves the layout once fully collapsed. Small/Medium/Large (the private ExtendedFloatingActionButton): width on
// FastSpatial, label on FastEffects, both ways. Baseline (`regular`, AnimatedVisibility with
// extendedFabExpandAnimation/extendedFabCollapseAnimation): expanding grows on FastSpatial and fades in on
// DefaultEffects, collapsing shrinks on DefaultSpatial and fades out on FastEffects. (Compose's baseline also snaps
// its 16/20dp paddings to 0 on the first frame; here they ride the width lerp instead.)
// Collapsed, the icon sits centered like a plain FAB's. Compose keeps the start padding instead, which only centers it
// where padding + icon + padding fills the square: the large size's 28 + 36 + 28 leaves it 2dp off center (a
// deliberate departure), so the start padding lerps to the centered one with the width.
const centeredLead = (square: number, e: Extended) => (square - e.icon) / 2
const fabButton = ref<HTMLElement | { $el: HTMLElement }>()
const iconWrap = ref<HTMLElement>()
// An extended FAB that starts collapsed renders collapsed (server-side rendering: before the springs below run).
// Constant objects: Vue applies a binding again only when its value changes, so these never undo the springs'
// writes on a later render
const startCollapsed = !!extended.value && !isExpanded.value
const initialButtonStyle = startCollapsed
  ? {
      width: `${extended.value!.px}px`,
      minWidth: '0',
      ...(centeredLead(extended.value!.px, extended.value!) !== extended.value!.lead && { [leadProp.value]: `${centeredLead(extended.value!.px, extended.value!)}px` }),
    }
  : undefined
const initialLabelStyle = startCollapsed ? { display: 'none', opacity: '0' } : undefined
const labelEl = ref<HTMLElement>()
const buttonEl = () => (fabButton.value instanceof HTMLElement ? fabButton.value : fabButton.value?.$el)

// The springs' current values, written to the button together by writeButton()
let expandP = isExpanded.value ? 1 : 0
let toggleP = isToggle.value && open.value ? 1 : 0

function writeButton() {
  const el = buttonEl()
  if (!el) return
  const e = extended.value
  const morphing = isToggle.value && (toggleP !== 0 || open.value)
  const { size: from, corner } = toggleFrom.value
  const square = morphing ? from + (TOGGLE_TO - from) * toggleP : from

  el.style.height = ''
  el.style.borderRadius = ''
  el.style.backgroundColor = ''
  el.style.color = ''
  el.style.removeProperty('--m3-fab-container')
  el.style.removeProperty('--m3-fab-content')
  if (iconWrap.value) iconWrap.value.style.transform = ''
  if (morphing) {
    // Compose's Color lerp clamps the fraction and mixes in Oklab
    const t = Math.min(1, Math.max(0, toggleP))
    const [c0, c1, i0, i1] = TOGGLE_COLORS[color.value] ?? TOGGLE_COLORS.primary!
    el.style.height = `${square}px`
    el.style.borderRadius = `${corner + (TOGGLE_TO / 2 - corner) * toggleP}px`
    el.style.setProperty('--m3-fab-container', mix(c0, c1, t))
    el.style.setProperty('--m3-fab-content', mix(i0, i1, t))
    el.style.backgroundColor = 'var(--m3-fab-container)'
    el.style.color = 'var(--m3-fab-content)'
    const icon = fabIconSize.value
    if (iconWrap.value) iconWrap.value.style.transform = `scale(${(icon + (TOGGLE_ICON - icon) * toggleP) / icon})`
  }

  el.style.width = ''
  el.style.minWidth = ''
  // Logical, like the server-rendered collapsed style (which this also clears): the icon's side in RTL too
  el.style.paddingInlineStart = ''
  el.style.paddingInlineEnd = ''
  if (!e) {
    if (morphing) {
      el.style.width = `${square}px`
      el.style.minWidth = '0'
    }
    return
  }
  // Out of the layout only once fully collapsed (Compose's `fullyCollapsed`: the spring settled at 0), so an
  // undershoot below the square still measures the label
  if (labelEl.value) labelEl.value.style.display = expandP === 0 && !isExpanded.value ? 'none' : ''
  if (expandP === 1 && isExpanded.value && !morphing) return
  const full = el.offsetWidth
  const t = Math.min(1, Math.max(0, expandP))
  el.style.minWidth = '0'
  el.style.width = `${square + (full - square) * expandP}px`
  const centered = centeredLead(square, e)
  if (centered !== e.lead) el.style[leadProp.value] = `${centered + (e.lead - centered) * t}px`
}

// The springs of the FAB's motion scheme (the app's unless `motionScheme` says otherwise)
const scheme = () => props.motionScheme ?? 'app'
const FAST_SPATIAL = schemeSpring('fastSpatial', scheme)
const DEFAULT_SPATIAL = schemeSpring('defaultSpatial', scheme)
const FAST_EFFECTS = schemeSpring('fastEffects', scheme)
const DEFAULT_EFFECTS = schemeSpring('defaultEffects', scheme)
// The toggle morph is Expressive unless a scheme is picked
const TOGGLE_SPATIAL = schemeSpring('fastSpatial', () => props.motionScheme ?? 'expressive')

// The spec for the current direction and size, read when each frame runs (useSpring reads it every frame)
const pick = (spec: () => SpringSpec): SpringSpec => ({
  get dampingRatio() { return spec().dampingRatio },
  get stiffness() { return spec().stiffness },
})
const baselineCollapse = () => props.size === 'regular' && !isExpanded.value
const baselineExpand = () => props.size === 'regular' && isExpanded.value
const widthSpec = pick(() => (baselineCollapse() ? DEFAULT_SPATIAL : FAST_SPATIAL))
const alphaSpec = pick(() => (baselineExpand() ? DEFAULT_EFFECTS : FAST_EFFECTS))

useSpring(
  () => (extended.value ? [isExpanded.value ? 1 : 0] : []),
  ([p]) => {
    if (p === undefined || !extended.value) return
    expandP = p
    writeButton()
  },
  widthSpec,
)
useSpring(
  () => (extended.value ? [isExpanded.value ? 1 : 0] : []),
  ([alpha]) => { if (labelEl.value && alpha !== undefined) labelEl.value.style.opacity = String(Math.min(1, Math.max(0, alpha))) },
  alphaSpec,
)
useSpring(
  () => (isToggle.value ? [open.value ? 1 : 0] : []),
  ([p]) => {
    if (p === undefined) return
    toggleP = p
    if ((p > 0.5) !== showChecked.value) showChecked.value = p > 0.5
    writeButton()
  },
  TOGGLE_SPATIAL,
)

// Show/hide (FabVisibleNode in FloatingActionButton.kt): scale lerp(0.2, 1, progress) about the alignment point on
// FastSpatial, alpha on FastEffects, both as compositor animations; once the alpha reaches 0 the FAB takes no space
// (Compose measures it 0×0), here display: none on the root
const HIDDEN_SCALE = 0.2
const gone = ref(!props.visible)
const scaleTrack = springTrack(props.visible ? 1 : 0, () => FAST_SPATIAL, 0.001)
const alphaTrack = springTrack(props.visible ? 1 : 0, () => FAST_EFFECTS, 0.001)
const scaleOf = (v: number) => `scale(${HIDDEN_SCALE + (1 - HIDDEN_SCALE) * v})`
const alphaOf = (v: number) => String(Math.min(1, Math.max(0, v)))

function pivot(el: Element): string {
  const a = props.visibleAlignment
  const y = a.startsWith('top') ? 'top' : a.startsWith('bottom') ? 'bottom' : 'center'
  const h = a.endsWith('start') ? 'start' : a.endsWith('end') ? 'end' : 'center'
  const x = h === 'center' ? 'center' : (h === 'end') !== isRtl(el) ? 'right' : 'left'
  return `${x} ${y}`
}

watch(() => props.visible, (show) => {
  const el = buttonEl()
  if (show) gone.value = false
  else open.value = false
  if (!el || prefersReducedMotion()) {
    scaleTrack.snap(show ? 1 : 0)
    alphaTrack.snap(show ? 1 : 0)
    if (el) { el.style.transform = ''; el.style.opacity = '' }
    if (!show) gone.value = true
    return
  }
  el.style.transformOrigin = pivot(el)
  const scale = scaleTrack.to(show ? 1 : 0)
  const alpha = alphaTrack.to(show ? 1 : 0)
  // The end state inline, the animations over it
  el.style.transform = show ? '' : scaleOf(0)
  el.style.opacity = show ? '' : '0'
  scaleTrack.playing(playSamples(el, scale, (v) => ({ transform: scaleOf(v) })))
  const fade = playSamples(el, alpha, (v) => ({ opacity: alphaOf(v) }))
  alphaTrack.playing(fade)
  if (show) return
  if (!fade) gone.value = true
  else fade.finished.then(() => { if (!props.visible) gone.value = true }, () => {})
})

const ITEM_PX = 40
const ITEM_GAP = 8
// Bumped when the FAB moves while open (closeOnScroll false), to re-place the speed dial
const placed = ref(0)

function getRect(): DOMRect | null {
  return fabEl.value?.getBoundingClientRect() ?? null
}

function itemStyle(index: number): Record<string, string> {
  void placed.value
  const rect = getRect()
  if (!rect) return { position: 'fixed', opacity: '0', pointerEvents: 'none' }

  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const count = props.items?.length ?? 0

  const delay = open.value
    ? `${index * 35}ms`
    : `${(count - 1 - index) * 35}ms`
  const transition = `transform 220ms cubic-bezier(0.2,0,0,1) ${delay}, opacity 180ms ease ${delay}`

  if (props.direction === 'radial') {
    const angle = (2 * Math.PI * index) / count - Math.PI / 2
    const r = 80
    const dx = (Math.cos(angle) * r).toFixed(1)
    const dy = (Math.sin(angle) * r).toFixed(1)
    return {
      position: 'fixed',
      top: `${cy - ITEM_PX / 2}px`,
      left: `${cx - ITEM_PX / 2}px`,
      transform: open.value ? `translate(${dx}px, ${dy}px) scale(1)` : 'translate(0,0) scale(0)',
      opacity: open.value ? '1' : '0',
      transition,
      pointerEvents: open.value ? 'auto' : 'none',
      zIndex: '1000',
    }
  }

  const step = ITEM_PX + ITEM_GAP
  const offset = fabPx.value / 2 + ITEM_GAP + ITEM_PX / 2 + index * step

  const posMap: Record<string, { top: string; left: string }> = {
    up:    { top: `${cy - offset - ITEM_PX / 2}px`, left: `${cx - ITEM_PX / 2}px` },
    down:  { top: `${cy + offset - ITEM_PX / 2}px`, left: `${cx - ITEM_PX / 2}px` },
    left:  { top: `${cy - ITEM_PX / 2}px`, left: `${cx - offset - ITEM_PX / 2}px` },
    right: { top: `${cy - ITEM_PX / 2}px`, left: `${cx + offset - ITEM_PX / 2}px` },
  }

  const translateFrom: Record<string, string> = {
    up:    'translateY(12px) scale(0.75)',
    down:  'translateY(-12px) scale(0.75)',
    left:  'translateX(12px) scale(0.75)',
    right: 'translateX(-12px) scale(0.75)',
  }

  const pos = posMap[props.direction] ?? posMap.up

  return {
    position: 'fixed',
    ...pos,
    transform: open.value ? 'translate(0,0) scale(1)' : (translateFrom[props.direction] ?? 'scale(0.75)'),
    opacity: open.value ? '1' : '0',
    transition,
    pointerEvents: open.value ? 'auto' : 'none',
    zIndex: '1000',
  }
}

const showLabel = computed(() => props.direction === 'up' || props.direction === 'down')

function onScroll(e: Event) {
  if (!open.value || !props.closeOnScroll) return
  // Scrolling inside the panel itself (a long menu) isn't scrolling away
  if (e.target instanceof Node && contentEl.value?.contains(e.target)) return
  open.value = false
}


const contentStyle = ref<Record<string, string>>({})
// Room for the panel between the FAB and the window edge it opens toward
const space = ref(0)
// Between the panel and the window edge
const EDGE = 16

// The FAB's direction, read when the panel is placed: `align` start/end are its edges in that direction, and the
// teleported panel gets it as `dir` (out of the FAB's ancestors, it would lose a `dir` set on one of them)
const contentDir = ref<'rtl' | 'ltr'>()

function computeContentPos() {
  const rect = fabEl.value?.getBoundingClientRect()
  if (!rect) return
  const gap = 8
  const base: Record<string, string> = { position: 'fixed', zIndex: '1000' }
  const rtl = isRtl(fabEl.value!)
  contentDir.value = rtl ? 'rtl' : 'ltr'
  // The panel's edge flush with the FAB's: end is its right edge, its left one in RTL
  const anchorX = () => {
    if ((props.align === 'end') !== rtl) base.right = `${window.innerWidth - rect.right}px`
    else base.left = `${rect.left}px`
  }
  switch (props.direction) {
    case 'up':
      base.bottom = `${window.innerHeight - rect.top + gap}px`
      anchorX()
      base.minWidth = `${rect.width}px`
      space.value = rect.top - gap - EDGE
      break
    case 'down':
      base.top = `${rect.bottom + gap}px`
      anchorX()
      base.minWidth = `${rect.width}px`
      space.value = window.innerHeight - rect.bottom - gap - EDGE
      break
    case 'left':
      base.top = `${rect.top}px`
      base.right = `${window.innerWidth - rect.left + gap}px`
      space.value = rect.left - gap - EDGE
      break
    case 'right':
      base.top = `${rect.top}px`
      base.left = `${rect.right + gap}px`
      space.value = window.innerWidth - rect.right - gap - EDGE
      break
  }
  contentStyle.value = base
}

// Kept open while the page scrolls (closeOnScroll false): the panel and the speed dial follow the FAB
useFollowAnchor({
  open: () => open.value && !props.closeOnScroll,
  anchor: fabEl,
  popup: contentEl,
  place: () => { computeContentPos(); placed.value++ },
  close: () => { open.value = false },
})

const contentTransformOrigin = computed(() => {
  const side = props.align === 'end' ? (contentDir.value === 'rtl' ? 'left' : 'right') : 'center'
  switch (props.direction) {
    case 'up': return `bottom ${side}`
    case 'down': return `top ${side}`
    case 'left': return 'center right'
    case 'right': return 'center left'
    default: return `bottom ${side}`
  }
})

function handleFabClick(e: MouseEvent) {
  if (isExpandable.value) {
    if (!open.value) computeContentPos()
    open.value = !open.value
  } else if (isToggle.value) {
    open.value = !open.value
    emit('click', e)
  } else {
    emit('click', e)
  }
}

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const focusables = () => [...(contentEl.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
const focusFab = () => buttonEl()?.focus()

// The panel is teleported, so Tab wouldn't reach it from the FAB: Tab or Down (FloatingActionButtonMenu's onKeyEvent)
// moves into it, Shift+Tab from its first control comes back
function onFabKeydown(e: KeyboardEvent) {
  if (!open.value || !hasContent.value) return
  if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'ArrowDown') {
    const first = focusables()[0]
    if (!first) return
    e.preventDefault()
    first.focus()
  }
}
function onContentKeydown(e: KeyboardEvent) {
  if (e.key === 'Tab' && e.shiftKey && e.target === focusables()[0]) {
    e.preventDefault()
    focusFab()
  }
}

function handleItemClick(item: SpeedDialItem) {
  if (!props.persistent) open.value = false
  item.onClick?.()
}

// Escape, or a back button, closes the menu or panel (persistent only keeps it open on clicks)
useEscapeStack(open, () => { open.value = false })
// Focus inside a panel that closes goes back to the FAB
watch(open, async (v) => {
  if (v || !contentEl.value?.contains(document.activeElement)) return
  await nextTick()
  focusFab()
})

function onDocClick(e: MouseEvent) {
  if (!open.value || props.persistent) return
  const t = e.target as Node
  if (fabEl.value?.contains(t)) return
  if (contentEl.value?.contains(t)) return
  open.value = false
}

defineExpose({
  /** Focuses the FAB's button */
  focus: focusFab,
})

let observer: IntersectionObserver | null = null

onMounted(() => {
  document.addEventListener('click', onDocClick, true)
  window.addEventListener('scroll', onScroll, true)
  if (fabEl.value && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting && open.value) open.value = false
    }, { threshold: 0 })
    observer.observe(fabEl.value)
  }
  if (!props.visible) {
    const el = buttonEl()
    if (el) { el.style.transform = scaleOf(0); el.style.opacity = '0' }
  }
})
onUnmounted(() => {
  document.removeEventListener('click', onDocClick, true)
  window.removeEventListener('scroll', onScroll, true)
  observer?.disconnect()
})
// SmallFloatingActionButton is a 40dp FloatingActionButton, a Surface(onClick), so minimumInteractiveComponentSize
// gives it 48x48 in the layout, centered (MIN_INTERACTIVE, a margin from theme.css). The others are 56dp and up
const smallMinInteractive = computed(() => props.size === 'small' && !extended.value && !inToolbar)

// Dev mode: an icon-only FAB with no name is announced as just "button"
if (DEV) {
  const attrs = useAttrs()
  onMounted(() => checkAccessibleName('MFab', props.label || props.ariaLabel, attrs, 'ariaLabel'))
}
</script>

<template>
  <div
    ref="fabEl"
    v-bind="$attrs"
    class="relative inline-flex items-center justify-center"
    :class="[inToolbar && !extended && 'h-full w-full', gone && '!hidden', smallMinInteractive && MIN_INTERACTIVE]"
    :style="[toggleBox, smallMinInteractive ? minInteractiveVars(40, 40) : undefined]"
    :inert="!visible || undefined"
  >
    <component
      :is="fabTag"
      ref="fabButton"
      :to="to || undefined"
      :type="to ? undefined : 'button'"
      class="relative inline-flex shrink-0 cursor-pointer items-center overflow-hidden transition-shadow duration-150 disabled:cursor-not-allowed disabled:opacity-[0.38] before:content-[''] before:pointer-events-none before:absolute before:inset-0 before:bg-current before:opacity-0 before:transition-opacity before:duration-150 hover:before:opacity-[0.08] focus-visible:before:opacity-[0.1] active:before:opacity-[0.1]"
      :class="[colorMap[color], fabSizeClasses, !extended ? 'justify-center' : trailing ? 'justify-end' : 'justify-start', elevationClasses]"
      :disabled="disabled"
      :aria-label="ariaLabel ?? (label && (!extended || !isExpanded) ? label : undefined)"
      :aria-expanded="isExpandable ? open : undefined"
      :aria-pressed="isToggle && !isExpandable ? open : undefined"
      :style="initialButtonStyle"
      v-ripple="{ disabled, color: rippleColor }"
      @click="handleFabClick"
      @keydown="onFabKeydown"
    >
      <span ref="iconWrap" class="inline-flex shrink-0" :class="trailing && 'order-1'">
        <MIcon
          :name="showChecked ? checkedIcon : icon"
          :size="fabIconSize"
          :class="!isToggle && ['transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]', isExpandable && open && 'rotate-45']"
        />
      </span>
      <!-- The icon-to-label space belongs to the label, so it goes when the label does -->
      <span
        v-if="extended"
        ref="labelEl"
        class="shrink-0 whitespace-nowrap"
        :class="[extended.text, extended.gap[side]]"
        :style="initialLabelStyle"
      >{{ label }}</span>
    </component>
  </div>

  <MPortal>
    <template v-if="hasItems">
      <div
        v-for="(item, i) in items"
        :key="i"
        :style="itemStyle(i)"
        class="flex items-center gap-3"
        :class="showLabel ? 'flex-row-reverse' : ''"
      >
        <span
          v-if="item.label && showLabel"
          class="whitespace-nowrap rounded-md bg-surface-container-high px-3 py-1.5 text-label-medium text-on-surface shadow-elevation-1"
        >
          {{ item.label }}
        </span>

        <component
          :is="item.to ? 'RouterLink' : 'button'"
          :to="item.to || undefined"
          :type="item.to ? undefined : 'button'"
          class="relative flex cursor-pointer items-center justify-center overflow-hidden rounded-lg shadow-elevation-3 transition-shadow duration-150 hover:shadow-elevation-4 active:shadow-elevation-3 before:content-[''] before:pointer-events-none before:absolute before:inset-0 before:bg-current before:opacity-0 before:transition-opacity before:duration-150 hover:before:opacity-[0.08] focus-visible:before:opacity-[0.1] active:before:opacity-[0.1]"
          :class="colorMap[color]"
          :style="{ width: `${ITEM_PX}px`, height: `${ITEM_PX}px` }"
          v-ripple="rippleColor"
          @pointerdown="handleItemClick(item)"
        >
          <MIcon :name="item.icon" :size="20" />
        </component>
      </div>
    </template>

    <!-- Scrim — a plain sibling of the content panel below, never nested
         inside it, so its own opacity fade never inherits the panel's
         enter/leave transform (which would otherwise make it look like it
         shrinks/lags instead of just covering the screen). -->
    <Transition name="m3-fab-scrim">
      <div v-if="scrim && hasContent && open" class="fixed inset-0 bg-scrim/32" style="z-index: 999" />
    </Transition>

    <!-- Custom content panel -->
    <Transition
      :name="contentTransition === 'none' ? undefined : `m3-fab-content-${contentTransition}`"
    >
      <div
        v-if="hasContent && (open || contentKept)"
        ref="contentEl"
        :class="!open && 'pointer-events-none'"
        :style="{ ...contentStyle, transformOrigin: contentTransformOrigin }"
        :dir="contentDir"
        :inert="!open || undefined"
        @keydown="onContentKeydown"
      >
        <slot name="content" :close="() => open = false" :open="open" :space="space" />
      </div>
    </Transition>
  </MPortal>
</template>

<style scoped>
.m3-fab-content-scale-enter-active {
  transition: opacity 200ms ease, transform 200ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-fab-content-scale-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}
.m3-fab-content-scale-enter-from {
  opacity: 0;
  transform: scale(0.85);
}
.m3-fab-content-scale-leave-to {
  opacity: 0;
  transform: scale(0.9);
}
.m3-fab-content-fade-enter-active,
.m3-fab-content-fade-leave-active {
  transition: opacity 220ms ease;
}
.m3-fab-content-fade-enter-from,
.m3-fab-content-fade-leave-to {
  opacity: 0;
}
.m3-fab-scrim-enter-active,
.m3-fab-scrim-leave-active {
  transition: opacity 200ms ease;
}
.m3-fab-scrim-enter-from,
.m3-fab-scrim-leave-to {
  opacity: 0;
}
</style>

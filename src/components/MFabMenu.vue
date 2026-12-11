<script setup lang="ts">
/**
 * The M3 FAB menu (FloatingActionButtonMenu): a toggle FAB that morphs into a close button, and a column of
 * icon + label pills in declaration order from top to bottom (with `direction="up"`, the default, the last item is the
 * one next to the FAB, as in Compose), revealed one after another from the one nearest the FAB. Built on `MFab`
 * (`toggle` for the morph, its `#content` panel for placement, Escape and focus). Not modal by default, like Compose: the page stays
 * usable and scrollable while it's open; `modal` adds a scrim and closes it on a click outside.
 *
 * @event update:modelValue The menu opened or closed
 */
import { computed, ref, watch } from 'vue'
import MFab from './MFab.vue'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { useLocale } from '../composables/useLocale'
import { schemeSpring, useSpring } from '../composables/_useSpring'

export interface FabMenuItem {
  icon: string
  label: string
  to?: string | Record<string, any>
  onClick?: () => void
  disabled?: boolean
  /** Overrides the menu's own `color` for just this row. */
  color?: 'primary' | 'secondary' | 'tertiary' | 'surface'
}

const props = withDefaults(
  defineProps<{
    /** Whether the menu is open (`v-model`); it can also be left to the menu itself */
    modelValue?: boolean
    /** Trigger FAB's Material Symbol icon; it swaps to `checkedIcon` halfway through the morph */
    icon: string
    /** The trigger's icon while the menu is open */
    checkedIcon?: string
    /**
     * Shows the trigger as an extended FAB (icon + text) instead of icon-only; it folds into the close button
     * while open (not in Compose, whose menu button is always the square toggle FAB)
     */
    label?: string
    /** Accessible name of the trigger; defaults to the label, or the locale's "Toggle menu" */
    ariaLabel?: string
    /**
     * The menu's items, laid out top to bottom in this order (like Compose's menu column): opening up, the last one
     * sits next to the FAB; opening down, the first. See `FabMenuItem`; an item's own color overrides the menu's
     * color for just that row.
     */
    items: FabMenuItem[]
    /** Color scheme applied to both the trigger FAB and every menu item row */
    color?: 'primary' | 'secondary' | 'tertiary' | 'surface'
    /** Trigger FAB size (56/80/96px; `small`, 40px, is not in M3). It morphs to the 56px close button either way */
    size?: 'small' | 'regular' | 'medium' | 'large'
    /** Menu item row size — independent from the trigger FAB's own `size`. `large` is M3's (56dp rows) */
    itemSize?: 'small' | 'regular' | 'large'
    /** Which side of the FAB the menu list opens toward (M3: up) */
    direction?: 'up' | 'down'
    /**
     * Which edge the (usually wider-than-the-FAB) menu list anchors to — 'end' keeps it from running off-screen
     * when the FAB sits in a bottom-right corner
     */
    align?: 'start' | 'end'
    /**
     * Modal menu: a scrim behind it, a click outside closes it, and scrolling the page does too. The default, like
     * Compose, is a non-modal menu that stays open and follows the FAB until it's closed
     */
    modal?: boolean
    /** Dims the rest of the screen while the menu is open; defaults to `modal` */
    scrim?: boolean
    /** Keep the menu open after clicking an item or clicking outside */
    persistent?: boolean
    /** Disables the trigger FAB */
    disabled?: boolean
    /**
     * Motion scheme of the menu's springs (the reveal and the toggle FAB's morph). 'expressive' (default), as the
     * component is Expressive-only in Compose: each item's width overshoots and bounces back as it opens. 'app'
     * follows createM3UI's `motionScheme`; 'standard' is the calmer scheme
     */
    motionScheme?: 'expressive' | 'standard' | 'app'
  }>(),
  {
    modelValue: undefined,
    checkedIcon: 'close',
    color: 'primary',
    size: 'regular',
    itemSize: 'large',
    direction: 'up',
    align: 'end',
    modal: false,
    scrim: undefined,
    persistent: false,
    disabled: false,
    motionScheme: 'expressive',
  },
)

const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const locale = useLocale()

const open = ref(props.modelValue ?? false)
watch(() => props.modelValue, (v) => { if (v !== undefined) open.value = v })
function setOpen(v: boolean) {
  open.value = v
  if (v !== props.modelValue) emit('update:modelValue', v)
}

// Same role/container pairing MFab itself uses for its trigger, applied here
// to each menu item row — matches the real M3 FloatingActionButtonMenuItem,
// whose default container color is the color role's *Container, not a
// neutral surface tone.
const colorMap: Record<string, string> = {
  primary: 'bg-primary-container text-on-primary-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  tertiary: 'bg-tertiary-container text-on-tertiary-container',
  surface: 'bg-surface-container-high text-primary',
}

// 'large' is FabMenuBaselineTokens: 56dp minimum height and width, 24dp leading/trailing space, 8dp icon-label
// space, 24dp icon, titleMedium, CornerFull, elevation Level0. small/regular are ours.
const sizeClasses: Record<string, string> = {
  small: 'gap-2 px-3 py-2 text-label-medium',
  regular: 'gap-3 px-4 py-2.5 text-label-large',
  large: 'min-h-14 min-w-14 justify-center gap-2 px-6 text-title-medium',
}
const iconSize: Record<string, number> = { small: 18, regular: 20, large: 24 }

// FloatingActionButtonMenu is @ExperimentalMaterial3ExpressiveApi, used under MaterialExpressiveTheme, whose
// MotionScheme.expressive() gives FastSpatial dampingRatio 0.6 / stiffness 800: the width spring overshoots ~10%
// past the item's width and settles back, the bounce of each item at the end of its reveal
const scheme = () => props.motionScheme
const FAST_SPATIAL = schemeSpring('fastSpatial', scheme)
const FAST_EFFECTS = schemeSpring('fastEffects', scheme)
const SLOW_EFFECTS = schemeSpring('slowEffects', scheme)

// The reveal (FloatingActionButtonMenu.kt). A visible count springs from 0 to the number of items on SlowEffects
// (with a visibility threshold of 1, so the last item doesn't wait for the tail), and back to 0 on close; items
// show from the one nearest the FAB as the count passes them, and hide from the farthest (Compose shows index
// >= itemCount - visibleCount: the column is top to bottom with the FAB below it). Each item then springs
// its own width progress on FastSpatial (the pill's real width, past 100% while it overshoots: the rounded edge
// moves, the content stays anchored to the aligned side) and its alpha on FastEffects. Items mount on the first open and stay.
const count = computed(() => props.items.length)
const visibleCount = ref(open.value ? count.value : 0)
useSpring(
  () => [open.value ? count.value : 0],
  ([v]) => {
    if (v === undefined) return
    const target = open.value ? count.value : 0
    // Int.VectorConverter truncates; the spring ends once within the threshold
    const c = Math.abs(target - v) < 1 ? target : Math.trunc(v)
    if (c !== visibleCount.value) visibleCount.value = c
  },
  SLOW_EFFECTS,
)
// How far an item is from the FAB, in items: up, the last one is next to it; down (not in Compose), the first
const rank = (i: number) => (props.direction === 'up' ? count.value - 1 - i : i)
const targets = () => props.items.map((_, i) => (rank(i) < visibleCount.value ? 1 : 0))

const itemEls = ref<HTMLElement[]>([])
const itemEl = (i: number): HTMLElement | undefined => {
  const el = itemEls.value[i] as HTMLElement | { $el: HTMLElement } | undefined
  return el instanceof HTMLElement ? el : el?.$el
}

useSpring(
  targets,
  (ps) => {
    // Every read, then every write
    const natural = ps.map((_, i) => (itemEl(i)?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0)
    ps.forEach((p, i) => {
      const el = itemEl(i)
      if (el) el.style.width = p === 1 ? '' : `${Math.round(natural[i]! * Math.max(p, 0))}px`
    })
  },
  FAST_SPATIAL,
)
useSpring(
  targets,
  (alphas) => {
    alphas.forEach((a, i) => {
      const el = itemEl(i)
      if (!el) return
      el.style.opacity = a === 1 ? '' : String(Math.min(1, Math.max(0, a)))
      // At 0 it's gone: not drawn, not focusable, not read
      el.style.visibility = a === 0 ? 'hidden' : ''
    })
  },
  FAST_EFFECTS,
)
// Before the springs first write (items mount on the first open). A constant object, so a later render never
// puts it back over the springs' writes
const HIDDEN = { width: '0px', opacity: '0', visibility: 'hidden' } as const
const initialItemStyle = open.value ? undefined : HIDDEN

function handleItemClick(item: FabMenuItem, close: () => void) {
  if (item.disabled) return
  if (!props.persistent) close()
  item.onClick?.()
}

// Arrow keys move focus the way they point (the items are in DOM order top to bottom); past the item next to the
// FAB, to the FAB
function onItemKeydown(e: KeyboardEvent, i: number) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
  e.preventDefault()
  const next = i + (e.key === 'ArrowDown' ? 1 : -1)
  if (next < 0 || next >= count.value) {
    if ((next < 0) === (props.direction === 'down')) fab.value?.focus()
    return
  }
  itemEl(next)?.focus()
}
const fab = ref<{ focus: () => void }>()
</script>

<template>
  <MFab
    toggle
    :checked="open"
    :icon="icon"
    :checked-icon="checkedIcon"
    :label="label"
    :aria-label="ariaLabel ?? (label ? undefined : locale.fabMenuToggle)"
    :color="color"
    :size="size"
    :direction="direction"
    :align="align"
    :scrim="scrim ?? modal"
    :persistent="!modal || persistent"
    :close-on-scroll="modal"
    :disabled="disabled"
    :motion-scheme="motionScheme"
    ref="fab"
    content-transition="none"
    keep-content
    @update:checked="setOpen"
  >
    <template #content="{ close, space }">
      <div
        class="flex flex-col gap-1 overflow-y-auto"
        :class="align === 'end' ? 'items-end' : 'items-start'"
        :style="{ maxHeight: `${Math.max(space, 56)}px` }"
      >
        <component
          :is="item.to ? 'RouterLink' : 'button'"
          v-for="(item, i) in items"
          :key="i"
          ref="itemEls"
          :to="item.to || undefined"
          :type="item.to ? undefined : 'button'"
          class="relative flex min-w-0 shrink-0 cursor-pointer overflow-hidden rounded-full font-medium before:pointer-events-none before:absolute before:inset-0 before:bg-current before:opacity-0 before:transition-opacity before:duration-150 before:content-[''] hover:before:opacity-[0.08] focus-visible:before:opacity-[0.1] active:before:opacity-[0.1] disabled:cursor-not-allowed disabled:opacity-[0.38]"
          :class="[colorMap[item.color ?? color], align === 'end' ? 'justify-end' : 'justify-start']"
          :style="initialItemStyle"
          :disabled="item.disabled"
          v-ripple
          @click="handleItemClick(item, close)"
          @keydown="onItemKeydown($event, i)"
        >
          <span class="flex shrink-0 items-center whitespace-nowrap" :class="sizeClasses[itemSize]">
            <MIcon :name="item.icon" :size="iconSize[itemSize]" class="shrink-0" />
            {{ item.label }}
          </span>
        </component>
        <!-- Compose's "Close menu" accessibility action on the last item: a button only screen readers and the
             keyboard reach -->
        <button type="button" class="sr-only" @click="close()">{{ locale.fabMenuClose }}</button>
      </div>
    </template>
  </MFab>
</template>

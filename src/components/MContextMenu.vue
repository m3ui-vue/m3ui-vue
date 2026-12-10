<script setup lang="ts">
/**
 * A right-click context menu composed with MMenuItem — same item/divider/submenu building blocks as MMenu, but
 * positioned at the cursor instead of anchored to a trigger element.
 *
 * @slot trigger The element(s) that respond to right-click. MContextMenu intercepts contextmenu events
 *   automatically and positions the panel at the cursor, clamped to stay on-screen.
 * @slot default Menu items — use MMenuItem, MMenuDivider, or any element.
 */
import MPortal from './_MPortal.vue'
import { computed, inject, nextTick, onMounted, onUnmounted, provide, ref, useSlots, watch, type VNode } from 'vue'
import MIcon from './MIcon.vue'
import MMenuGroupBox from './_MMenuGroupBox.vue'
import { splitMenuGroups, RenderNodes } from '../composables/_menuGroups'
import { useMenuMotion } from '../composables/_useMenuMotion'
import { createMenuKeys, menuItems } from '../composables/_menuKeys'
import { renderMenuItems, type MenuItemData } from '../composables/_menuItemData'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useMenuNav } from '../composables/_useMenuNav'
import { POPUP_MARGIN, fitPopup, safeX, safeY } from '../composables/_popupPosition'
import { isRtl } from '../composables/_rtl'
import { vLongPress } from '../directives/vLongPress'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /**
     * How items with a `#children` slot behave.
     * `'flyout'` opens a hover-positioned side panel (desktop).
     * `'push'` replaces the panel's own content with the submenu and a
     * back header — no positioning math, works with touch. Useful for mobile.
     */
    submenuMode?: 'flyout' | 'push'
    /**
     * 'standard' is M3's baseline menu (4dp corners). 'expressive' is M3's rounder 'vertical menu' styling
     * (16dp corners) — combine with `<MMenuDivider gap />` to split the panel into independently-rounded groups
     * with a visible gap, instead of a plain divider line.
     */
    // `'standard'` is M3's baseline menu — square-ish 4dp corners
    // (`MenuTokens.ContainerShape`/`CornerExtraSmall`).
    // `'expressive'` is M3's rounder "vertical menu" styling — 16dp corners
    // (`SegmentedMenuTokens.ContainerShape`/`CornerLarge`). Combine with
    // `<MMenuDivider gap />` to split the panel into independently-rounded
    // groups with a visible gap between them, instead of a plain line.
    variant?: 'standard' | 'expressive'
    /**
     * Color scheme. `'standard'` is surface based; `'vibrant'` (Compose's `MenuDefaults.itemVibrantColors`,
     * `VibrantMenuTokens`) is tertiary based: tertiary-container panel, and selected/checked items in solid
     * tertiary. Vibrant menus stand out more, so use them sparingly
     */
    color?: 'standard' | 'vibrant'
    /** How fast the panel opens and closes, as a multiple of M3's spring (the same curve, played faster or slower). Default 1 */
    speed?: number
    /**
     * Whether it's open (v-model): false closes it; true opens it at the trigger area's start corner when nothing
     * opened it at a point. Leave it unbound and right-clicks alone open it
     */
    modelValue?: boolean
    /**
     * The entries as data instead of slot content: items, submenus (`children`), dividers (`divider: true`, or
     * `'gap'` for an expressive group split). Choosing one calls its `onSelect` and emits `select`
     */
    items?: MenuItemData[]
    /**
     * 2dp between consecutive selectable / checkable items, so several on ones don't touch. Not M3 (Compose stacks
     * them flush); off by default
     */
    choiceGap?: boolean
    /** Tallest the panel gets before it scrolls, in px. Default: the window's height (less its margins) */
    maxHeight?: number
    /**
     * Opens on a touch long press too (500ms, `v-long-press`): iOS Safari never sends `contextmenu`. Default true;
     * false leaves long presses to the page
     */
    longPress?: boolean
    /** Doesn't open while true: the page's own context menu shows instead */
    disabled?: boolean
  }>(),
  { submenuMode: 'flyout', variant: 'standard', color: 'standard', speed: 1, modelValue: undefined, longPress: true, disabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  /** An entry of `items` was chosen */
  select: [item: MenuItemData]
  /** It opened */
  open: []
  /** It closed */
  close: []
}>()

const slots = useSlots()

// See MMenu.vue for the same mechanism: splits the default slot's content
// into groups at each `<MMenuDivider gap />`, for the 'expressive' variant's
// independently-rounded group boxes.
// The items: `items` rendered as MMenuItems, or the slot
const itemNodes = () => renderMenuItems(props.items ?? [], (item) => emit('select', item))
const groups = computed(() => {
  if (props.variant !== 'expressive') return null
  if (props.items) return splitMenuGroups(itemNodes())
  return splitMenuGroups((slots.default?.() ?? []) as VNode[])
})
const isGrouped = computed(() => !!groups.value && groups.value.length > 1)

const visible = ref(false)
const areaEl = ref<HTMLElement>()
watch(visible, (v) => {
  if (v !== props.modelValue) emit('update:modelValue', v)
  if (v) emit('open')
  else emit('close')
})
// v-model from outside: opening without a point uses the area's start corner
function openFromModel() {
  if (visible.value) return
  const r = areaEl.value?.getBoundingClientRect()
  if (!r) return
  showAt(isRtl(areaEl.value) ? r.right : r.left, r.top)
}
watch(() => props.modelValue, (v) => {
  if (v === true) openFromModel()
  else if (v === false && visible.value) hide()
})
onMounted(() => { if (props.modelValue) openFromModel() })
const adjustedPos = ref({ x: 0, y: 0 })
const origin = ref('left top')
const panelEl = ref<HTMLElement | null>(null)

// See MMenu.vue for why this is needed: a menu nested inside another
// MMenu/MContextMenu's slot Teleports to <body> independently, so the
// ancestor's outside-click check needs a shared registry of open panel
// elements (across the logical component tree, not the DOM tree) instead of
// checking only its own panel.
const panelRegistry = inject<Set<HTMLElement>>('m-menu-panel-registry', new Set())
provide('m-menu-panel-registry', panelRegistry)

watch(panelEl, (el, oldEl) => {
  if (oldEl) panelRegistry.delete(oldEl)
  if (el) panelRegistry.add(el)
})

onUnmounted(() => {
  if (panelEl.value) panelRegistry.delete(panelEl.value)
})

// See MMenu.vue for why this is separate from panelRegistry: keeps at most
// one of this menu's *direct* siblings-under-the-same-parent open at a time.
const siblingGroup = inject<{ current: (() => void) | null } | null>('m-menu-sibling-group', null)
provide('m-menu-sibling-group', { current: null })

const { navStack, currentNav, navBox, navSlideEnter, navSlideLeave, pushNav, popNav, onNavPointerDown } = useMenuNav(() => menuItems(panelEl.value)[0]?.focus())

// Open/close: Compose's DropdownMenu springs, played as a Web Animation (shared with the other menu)
const motion = useMenuMotion(() => props.speed)
function panelEnter(el: Element, done: () => void) {
  motion.enter(el, done)
}
function panelLeave(el: Element, done: () => void) {
  motion.leave(el, done)
}

async function showAt(x: number, y: number) {
  origin.value = 'left top'
  openedAt = performance.now()
  if (!visible.value) {
    const a = document.activeElement as HTMLElement | null
    returnFocus = a && a !== document.body && !a.closest('[role=menu]') ? a : null
  }
  if (siblingGroup && siblingGroup.current && siblingGroup.current !== hide) {
    siblingGroup.current()
  }
  if (siblingGroup) siblingGroup.current = hide
  adjustedPos.value = { x, y }
  navStack.value = []
  visible.value = true
  await nextTick()
  if (!panelEl.value) return
  const el = panelEl.value
  // Opens right of and below the point, else flipped left or up, else clamped on screen (see _popupPosition.ts).
  // Measured at the window's left edge: near the right edge the browser would narrow it to the room left there.
  el.style.left = '0px'
  const w = el.offsetWidth
  const h = el.offsetHeight
  const left = fitPopup([x, x - w], w, safeX())
  const top = fitPopup([y, y - h], h, safeY())
  adjustedPos.value = { x: left, y: top }
  el.style.left = `${left}px`
  // The animation grows from the point
  const ox = left === x ? 'left' : left === x - w ? 'right' : `${Math.min(w, Math.max(0, x - left))}px`
  const oy = top === y ? 'top' : top === y - h ? 'bottom' : `${Math.min(h, Math.max(0, y - top))}px`
  origin.value = `${ox} ${oy}`
  // From the keyboard (the Menu key, Shift+F10) the first item takes the focus, with its ring; from a pointer the
  // panel does, so the arrow keys still work but no item looks focused (Chrome showed the ring on the first item
  // the first time, as programmatic focus with nothing focused before counts as keyboard focus)
  if (performance.now() - menuKeyAt < 500) menuItems(panelEl.value)[0]?.focus()
  else el.focus({ preventScroll: true })
}

// When the keyboard last asked for a context menu
let menuKeyAt = -Infinity

const keys = createMenuKeys()
function onPanelKeydown(e: KeyboardEvent) {
  // Tab leaves the menu: it closes and the focus goes back where it was before it opened (APG)
  if (e.key === 'Tab') return hide()
  if (keys.onKey(e, panelEl.value, navStack.value.length ? popNav : undefined)) e.stopPropagation()
}

// Where the focus was when it opened, to give it back on close
let returnFocus: HTMLElement | null = null

function show(e: MouseEvent) {
  if (props.disabled) return
  e.preventDefault()
  // Android sends contextmenu during a long press as well: the menu that press already opened stays put
  if (visible.value && performance.now() - openedAt < 800) return
  showAt(e.clientX, e.clientY)
}

// A touch long press (iOS has no contextmenu event)
let openedAt = -Infinity
const longPressOptions = computed(() => ({
  mouse: false,
  disabled: props.disabled || !props.longPress,
  handler: (e: PointerEvent) => {
    if (visible.value && performance.now() - openedAt < 800) return
    showAt(e.clientX, e.clientY)
  },
}))

function hide() {
  if (siblingGroup?.current === hide) siblingGroup.current = null
  const a = document.activeElement
  if (visible.value && a && (panelEl.value?.contains(a) || a.closest('.m3-submenu'))) returnFocus?.focus({ preventScroll: true })
  visible.value = false
}

provide('m-menu-close', hide)
provide('m-menu-color', computed(() => props.color))
provide('m-menu-variant', computed(() => props.variant))
// Flyout submenus open and close at the menu's speed
provide('m-menu-speed', () => props.speed)
provide('m-menu-choice-gap', () => props.choiceGap)
// MenuTokens (baseline) puts the panel on surface-container; the expressive StandardMenuTokens on surface-container-low
const panelBg = computed(() => (props.color === 'vibrant' ? 'bg-tertiary-container' : props.variant === 'expressive' ? 'bg-surface-container-low' : 'bg-surface-container'))
provide('m-menu-nav', { mode: props.submenuMode, push: pushNav })
defineExpose({ show, showAt, hide })

function onDocMouseDown(e: MouseEvent) {
  if (!visible.value) return
  const t = e.target as Node
  for (const panel of panelRegistry) {
    if (panel.contains(t)) return
  }
  if ((t as Element).closest?.('.m3-submenu')) return
  hide()
}

// Escape goes through the library's stack, so a menu open in a dialog or an overlay closes alone (a pushed
// submenu steps back first)
useEscapeStack(() => visible.value, () => (navStack.value.length ? popNav() : hide()))

// An item (or a flyout submenu) has the focus: its panel handles the keys
const inMenuItem = () => { const a = document.activeElement; return !!a && !!(a.closest('[role^=menuitem]') || a.closest('.m3-submenu') || a.closest('[data-m3-menu-group-content]')) }

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) menuKeyAt = performance.now()
  if (!visible.value || inMenuItem()) return
  const items = menuItems(panelEl.value)
  if (e.key === 'ArrowDown') { e.preventDefault(); items[0]?.focus() }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[items.length - 1]?.focus() }
}

// Scrolling inside its own panel or a nested menu's panel shouldn't close it
function onScroll(e: Event) {
  if (!visible.value) return
  const t = e.target as Node
  for (const panel of panelRegistry) {
    if (panel.contains(t)) return
  }
  if ((t as Element).closest?.('.m3-submenu')) return
  hide()
}

onMounted(() => {
  document.addEventListener('mousedown', onDocMouseDown)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', onScroll, true)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', onDocMouseDown)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('scroll', onScroll, true)
  motion.stop()
})
</script>

<template>
  <div ref="areaEl" v-long-press="longPressOptions" v-bind="$attrs" @contextmenu="show">
    <slot name="trigger" />
  </div>

  <MPortal>
    <Transition :css="false" @enter="panelEnter" @leave="panelLeave">
      <div
        v-if="visible"
        ref="panelEl"
        role="menu"
        tabindex="-1"
        @keydown="onPanelKeydown"
        class="fixed z-[500] min-w-48 outline-none"
        :class="[
          variant === 'expressive' ? 'rounded-lg' : 'rounded-xs',
          isGrouped ? '' : 'shadow-elevation-2',
        ]"
        :style="{ left: `${adjustedPos.x}px`, top: `${adjustedPos.y}px`, transformOrigin: origin, maxWidth: `calc(100vw - ${2 * POPUP_MARGIN}px)` }"
        @contextmenu.prevent
      >
        <!-- The overflow clip (for the rounded corners and to clip the push
             submenu's slide) lives on this inner wrapper, never together with
             shadow-elevation-2 on the same box — overflow-hidden clips an
             element's own box-shadow too, so the two have to be on separate
             elements or the shadow gets cut off -->
        <!-- Scrolls when taller than the window. overflow-y is a class, not :style: a :style object sets every key again
             on each patch, which undid the push transition's inline overflow-y: hidden (the scrollbar flashed) -->
        <div
          ref="navBox"
          class="relative overflow-x-hidden overflow-y-auto overscroll-contain"
          :style="{ maxHeight: maxHeight ? `min(${maxHeight}px, calc(100vh - ${2 * POPUP_MARGIN}px))` : `calc(100vh - ${2 * POPUP_MARGIN}px)`, touchAction: currentNav ? 'pan-y' : undefined }"
          @pointerdown="onNavPointerDown"
          :class="[
            variant === 'expressive' ? 'rounded-lg' : 'rounded-xs',
            isGrouped ? '' : panelBg,
            isGrouped && !currentNav ? '' : 'py-2',
          ]"
        >
          <Transition :css="false" @enter="navSlideEnter" @leave="navSlideLeave">
            <div v-if="currentNav" :key="navStack.length" :data-menu-level="navStack.length">
              <!-- Back: a header row in the menu's own item metrics, labelled like an M3 menu group, then a divider -->
              <button
                type="button"
                role="menuitem"
                class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start text-label-large font-medium outline-none transition-colors focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
                :class="color === 'vibrant' ? 'text-on-tertiary-container hover:bg-on-tertiary-container/8' : 'text-on-surface-variant hover:bg-on-surface/8'"
                @click="popNav"
              >
                <MIcon name="arrow_back" :size="24" class="shrink-0" />
                <span class="flex-1 truncate"><RenderNodes :nodes="() => currentNav?.header?.()" /></span>
              </button>
              <hr class="my-1 border-outline-variant" />
              <RenderNodes :nodes="() => currentNav?.content?.()" />
            </div>
            <div v-else key="root">
              <!-- Compose's grouped menu: the groups 2dp apart (MenuDefaults.GroupSpacing), with 4dp around them for their shadows -->
              <div v-if="isGrouped" class="flex flex-col gap-0.5 p-1">
                <MMenuGroupBox v-for="(group, i) in groups" :key="i" :index="i" :count="groups!.length" :bg="panelBg">
                  <RenderNodes :nodes="() => group" />
                </MMenuGroupBox>
              </div>
              <RenderNodes v-else-if="items" :nodes="itemNodes" />
              <slot v-else />
            </div>
          </Transition>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

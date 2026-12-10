<script setup lang="ts">
/**
 * A trigger-based dropdown menu, composed with `MMenuItem` and `MMenuDivider`. Items support unlimited-depth
 * nested submenus via the `#children` slot.
 *
 * @slot trigger The element that opens the menu when clicked; `open` tells whether it's open. Its first button or
 *   link gets `aria-haspopup`, `aria-expanded` and `aria-controls` by itself; `props` holds them too, to bind on
 *   another element
 * @slot default The menu's items (MMenuItem, MMenuDivider or your own markup); `close()` closes the menu.
 */
import MPortal from './_MPortal.vue'
import { computed, inject, nextTick, onMounted, onUnmounted, provide, ref, useSlots, watch, type VNode, useId } from 'vue'
import MIcon from './MIcon.vue'
import MMenuGroupBox from './_MMenuGroupBox.vue'
import { splitMenuGroups, RenderNodes } from '../composables/_menuGroups'
import { useMenuMotion } from '../composables/_useMenuMotion'
import { createMenuKeys, menuItems } from '../composables/_menuKeys'
import { renderMenuItems, type MenuItemData } from '../composables/_menuItemData'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useMenuNav } from '../composables/_useMenuNav'
import { POPUP_MARGIN, dropdownX, safeX, popupMaxWidth, safeY } from '../composables/_popupPosition'
import { isRtl } from '../composables/_rtl'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /**
     * Which edge of the trigger the dropdown aligns to. `start`/`end` follow the reading direction (`end` is the
     * right edge, or the left one in a right-to-left page)
     */
    align?: 'start' | 'end' | 'left' | 'right'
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
    /** Tallest the panel gets before it scrolls, in px (Compose's 400dp); it also stays inside the window */
    maxHeight?: number
    /**
     * How fast the panel opens and closes, as a multiple of M3's spring (the same curve, played faster or slower).
     * Default 1; desktop-style menus feel right around 1.5 (MMenuBar's default)
     */
    speed?: number
    /**
     * Whether it's open (v-model, Compose's `expanded`): set it to open or close the menu from outside. Leave it
     * unbound and the trigger alone opens it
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
    /** The trigger doesn't open it (and it closes if open); disable the trigger's own button too for its look */
    disabled?: boolean
  }>(),
  { align: 'end', submenuMode: 'flyout', variant: 'standard', color: 'standard', maxHeight: 400, speed: 1, modelValue: undefined, disabled: false },
)

const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  /** An entry of `items` was chosen */
  select: [item: MenuItemData]
  /** It opened */
  open: []
  /** It closed (an item, Escape, Tab, a click outside, or v-model) */
  close: []
}>()

const slots = useSlots()

// Splits the default slot's content into groups at each `<MMenuDivider gap />`
// — only used by the 'expressive' variant to render independently-rounded
// group boxes. A plain `<MMenuDivider />` (no `gap`) stays a normal in-line
// divider inside a single group, same as 'standard'.
// The items: `items` rendered as MMenuItems, or the slot
const itemNodes = () => renderMenuItems(props.items ?? [], (item) => emit('select', item))
const groups = computed(() => {
  if (props.variant !== 'expressive') return null
  if (props.items) return splitMenuGroups(itemNodes())
  return splitMenuGroups((slots.default?.({ close }) ?? []) as VNode[])
})
const isGrouped = computed(() => !!groups.value && groups.value.length > 1)

const { navStack, currentNav, navBox, navSlideEnter, navSlideLeave, pushNav, popNav, onNavPointerDown } = useMenuNav(() => focusFirstItem())

// Open/close: Compose's DropdownMenu springs, played as a Web Animation (shared with the other menu)
const motion = useMenuMotion(() => props.speed)
function panelEnter(el: Element, done: () => void) {
  placeY(el as HTMLElement)
  placeX(el as HTMLElement)
  motion.enter(el, done)
}
function panelLeave(el: Element, done: () => void) {
  motion.leave(el, done)
}

const open = ref(false)
// The menu's panel and the trigger that names it: a menu button (APG), announced as opening a menu, expanded or not
const menuId = `m3-menu-${useId()}`
const triggerProps = computed(() => ({ 'aria-haspopup': 'menu' as const, 'aria-expanded': open.value, 'aria-controls': open.value ? menuId : undefined }))
const triggerTarget = () => triggerEl.value?.querySelector<HTMLElement>('button, a[href], [role=button], [tabindex]') ?? null
function syncTrigger() {
  const t = triggerTarget()
  if (!t) return
  t.setAttribute('aria-haspopup', 'menu')
  t.setAttribute('aria-expanded', String(open.value))
  if (open.value) t.setAttribute('aria-controls', menuId)
  else t.removeAttribute('aria-controls')
  if (!t.id) t.id = `${menuId}-trigger`
}
const triggerEl = ref<HTMLElement | null>(null)
const dropdownEl = ref<HTMLElement | null>(null)
const dropStyle = ref<Record<string, string>>({})

// A menu can be nested inside another MMenu/MContextMenu's slot (e.g. a
// "Language" picker menu inside a "More options" overflow menu) — since both
// Teleport straight to <body>, the outer one's panel DOM never contains the
// inner one's, so the outer's outside-click check would otherwise see a click
// inside the nested menu as "outside" and close (unmount) itself on
// mousedown, before the inner button's own click can fire. Sharing one
// registry of open panel elements across the whole logical (not DOM) menu
// tree via provide/inject fixes that for arbitrary nesting depth.
const panelRegistry = inject<Set<HTMLElement>>('m-menu-panel-registry', new Set())
provide('m-menu-panel-registry', panelRegistry)

watch(dropdownEl, (el, oldEl) => {
  if (oldEl) panelRegistry.delete(oldEl)
  if (el) panelRegistry.add(el)
})

onUnmounted(() => {
  if (dropdownEl.value) panelRegistry.delete(dropdownEl.value)
})

// Separate from panelRegistry above: that one is shared all the way down the
// nesting chain so a click inside a descendant menu never closes an ancestor.
// This one is scoped to just this menu's *direct* children (e.g. "Language"
// and "Color palette", both nested inside the same "More options" menu) —
// without it, opening one no longer closes the other (since panelRegistry now
// treats a click on either as "inside" the shared ancestor), so two sibling
// pickers could stay open at once. Only one child of the same parent open at
// a time, like an accordion; doesn't affect unrelated top-level menus.
const siblingGroup = inject<{ current: (() => void) | null } | null>('m-menu-sibling-group', null)
provide('m-menu-sibling-group', { current: null })

// The vertical side and height from the trigger alone; the horizontal position needs the panel's width, so
// placeX() sets it once the panel is in the DOM (in its enter hook, before it paints). Until then it sits at the
// window's left edge, where nothing narrows it while it's measured.
let anchorRect: DOMRect | null = null
const openAbove = ref(false)
function computePos() {
  if (!triggerEl.value) return
  const rect = triggerEl.value.getBoundingClientRect()
  anchorRect = rect
  // Below for now, at full height so the enter hook can measure it; placeY() picks the side
  openAbove.value = false
  dropStyle.value = {
    maxHeight: `${props.maxHeight}px`,
    maxWidth: popupMaxWidth(),
    left: '0px',
    top: `${rect.bottom + GAP}px`,
  }
}

const GAP = 4
// The vertical side, once the panel can be measured (Compose's DropdownMenuPositionProvider: below if the whole
// menu fits there, else above if it fits there, else the roomier side, scrolling). Deciding from the trigger
// alone (it used to open above only with under 200px below) opened a taller menu below and made it scroll.
function placeY(el: HTMLElement) {
  if (!anchorRect || !navBox.value) return
  const height = Math.min(navBox.value.scrollHeight, props.maxHeight)
  const [top, bottom] = safeY()
  const below = bottom - anchorRect.bottom - GAP - POPUP_MARGIN
  const above = anchorRect.top - top - GAP - POPUP_MARGIN
  openAbove.value = height > below && (height <= above || above > below)
  const style: Record<string, string> = {
    ...dropStyle.value,
    maxHeight: `${Math.min(openAbove.value ? above : below, props.maxHeight)}px`,
  }
  delete style.top
  delete style.bottom
  if (openAbove.value) style.bottom = `${window.innerHeight - anchorRect.top + GAP}px` // from the window's own edge
  else style.top = `${anchorRect.bottom + GAP}px`
  dropStyle.value = style
  // Now, not on the next render: the enter animation starts this frame
  el.style.top = style.top ?? ''
  el.style.bottom = style.bottom ?? ''
  navBox.value.style.maxHeight = style.maxHeight!
}

// Keeps the panel on screen (Compose's DropdownMenuPositionProvider, see _popupPosition.ts): aligned with the
// trigger's `align` edge if it fits there, else its other edge, else against the window edge on its side. The
// animation grows from the trigger, wherever the panel ended up.
const originX = ref(props.align === 'right' || (props.align === 'end' && !isRtl()) || (props.align === 'start' && isRtl()) ? 'right' : 'left')
function placeX(el: HTMLElement) {
  if (!anchorRect) return
  const width = el.offsetWidth
  // left/right are physical: in RTL they ask for the opposite logical edge
  const rtl = isRtl()
  const logical = props.align === 'left' ? (rtl ? 'end' : 'start') : props.align === 'right' ? (rtl ? 'start' : 'end') : props.align
  const x = dropdownX(anchorRect, width, safeX(), logical, undefined, rtl)
  const pivot = Math.min(width, Math.max(0, (anchorRect.left + anchorRect.right) / 2 - x))
  const fromEdge = Math.abs(x - anchorRect.left) < 1 ? 'left' : Math.abs(x + width - anchorRect.right) < 1 ? 'right' : `${pivot}px`
  originX.value = fromEdge
  dropStyle.value = { ...dropStyle.value, left: `${x}px` }
  // Now, not on the next render: the enter animation starts this frame
  el.style.left = `${x}px`
  el.style.transformOrigin = `${fromEdge} ${openAbove.value ? 'bottom' : 'top'}`
}

function focusFirstItem() {
  nextTick(() => menuItems(dropdownEl.value)[0]?.focus())
}

const keys = createMenuKeys()
function onPanelKeydown(e: KeyboardEvent) {
  // Tab leaves the menu: it closes, the focus goes back to the trigger and Tab moves on from there (APG)
  if (e.key === 'Tab') return close()
  if (keys.onKey(e, dropdownEl.value, navStack.value.length ? popNav : undefined)) e.stopPropagation()
}

function toggle() {
  if (!open.value) {
    if (props.disabled) return
    if (siblingGroup && siblingGroup.current && siblingGroup.current !== close) {
      siblingGroup.current()
    }
    if (siblingGroup) siblingGroup.current = close
    computePos()
    navStack.value = []
  } else if (siblingGroup?.current === close) {
    siblingGroup.current = null
  }
  open.value = !open.value
  if (open.value) focusFirstItem()
}

// Whether the focus is in this menu: its panel or one of its flyout submenus
const focusInMenu = () => {
  const a = document.activeElement
  return !!a && (!!dropdownEl.value?.contains(a) || !!a.closest('.m3-submenu'))
}

function close() {
  if (siblingGroup?.current === close) siblingGroup.current = null
  // Closed from inside (an item, Escape, Tab): the focus goes back to the trigger instead of being lost
  if (open.value && focusInMenu()) triggerTarget()?.focus({ preventScroll: true })
  open.value = false
}

provide('m-menu-close', close)
provide('m-menu-color', computed(() => props.color))
provide('m-menu-variant', computed(() => props.variant))
// Flyout submenus open and close at the menu's speed
provide('m-menu-speed', () => props.speed)
provide('m-menu-choice-gap', () => props.choiceGap)
// MenuTokens (baseline) puts the panel on surface-container; the expressive StandardMenuTokens on surface-container-low
const panelBg = computed(() => (props.color === 'vibrant' ? 'bg-tertiary-container' : props.variant === 'expressive' ? 'bg-surface-container-low' : 'bg-surface-container'))
provide('m-menu-nav', { mode: props.submenuMode, push: pushNav })
defineExpose({
  /** Closes it */
  close,
  /** Opens it */
  show,
  /** Opens or closes it */
  toggle,
  /** Whether it's open (a ref) */
  open,
})

function onOutsideClick(e: MouseEvent) {
  const t = e.target as Node
  if (triggerEl.value?.contains(t)) return
  for (const panel of panelRegistry) {
    if (panel.contains(t)) return
  }
  if ((t as Element).closest?.('.m3-submenu')) return
  close()
}

// Scrolling inside any panel of this menu tree (own, or a nested menu's
// Teleported panel) isn't an "outside" scroll — same registry as onOutsideClick
function onScroll(e: Event) {
  if (!open.value) return
  const t = e.target as Node
  for (const panel of panelRegistry) {
    if (panel.contains(t)) return
  }
  if ((t as Element).closest?.('.m3-submenu')) return
  close()
}

// Escape goes through the library's stack, so a menu open in a dialog or an overlay closes alone (a pushed
// submenu steps back first)
useEscapeStack(() => open.value, () => (navStack.value.length ? popNav() : close()))

// An item (or a flyout submenu) has the focus: its panel handles the keys
const inMenuItem = () => { const a = document.activeElement; return !!a && !!(a.closest('[role^=menuitem]') || a.closest('.m3-submenu') || a.closest('[data-m3-menu-group-content]')) }

// With the focus still outside the menu (on its trigger), the arrows take it in; inside, the panel handles them
function onKeydown(e: KeyboardEvent) {
  if (!open.value || inMenuItem()) return
  const items = menuItems(dropdownEl.value)
  if (e.key === 'ArrowDown') { e.preventDefault(); items[0]?.focus() }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[items.length - 1]?.focus() }
}

watch(open, (v) => {
  nextTick(syncTrigger)
  if (v !== props.modelValue) emit('update:modelValue', v)
  if (v) emit('open')
  else emit('close')
})
watch(() => props.disabled, (d) => { if (d && open.value) close() })
// v-model from outside
function show() { if (!open.value) toggle() }
watch(() => props.modelValue, (v) => {
  if (v === true) show()
  else if (v === false && open.value) close()
})

onMounted(() => {
  syncTrigger()
  if (props.modelValue) show()
  document.addEventListener('mousedown', onOutsideClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('scroll', onScroll, true)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', onOutsideClick)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('scroll', onScroll, true)
  motion.stop()
})

const origin = computed(() => `${originX.value} ${openAbove.value ? 'bottom' : 'top'}`)
</script>

<template>
  <div ref="triggerEl" v-bind="$attrs" class="inline-block" @click="toggle">
    <slot name="trigger" :open="open" :props="triggerProps" />
  </div>

  <MPortal>
    <Transition :css="false" @enter="panelEnter" @leave="panelLeave">
      <div
        v-if="open"
        :id="menuId"
        ref="dropdownEl"
        role="menu"
        :aria-labelledby="triggerTarget()?.id || undefined"
        @keydown="onPanelKeydown"
        class="fixed z-500 min-w-48"
        :class="[
          variant === 'expressive' ? 'rounded-lg' : 'rounded-xs',
          isGrouped ? '' : 'shadow-elevation-2',
        ]"
        :style="{ ...dropStyle, transformOrigin: origin }"
      >
        <!-- overflow-hidden (for the rounded-corner clip and to clip the push
             submenu's slide) lives on this inner wrapper, never together with
             shadow-elevation-2 on the same box — overflow-hidden clips an
             element's own box-shadow too, so the two have to be on separate
             elements or the shadow gets cut off -->
        <div
          class="overflow-hidden"
          :class="[
            variant === 'expressive' ? 'rounded-lg' : 'rounded-xs',
            isGrouped ? '' : panelBg,
          ]"
        >
          <div
            ref="navBox"
            class="relative overflow-x-hidden overflow-y-auto overscroll-contain"
            :class="isGrouped && !currentNav ? '' : 'py-2'"
            :style="{ maxHeight: dropStyle.maxHeight, touchAction: currentNav ? 'pan-y' : undefined }"
            @pointerdown="onNavPointerDown"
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
                <slot v-else :close="close" />
              </div>
            </Transition>
          </div>
        </div>
      </div>
    </Transition>
  </MPortal>
</template>

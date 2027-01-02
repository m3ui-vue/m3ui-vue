<script setup lang="ts">
/**
 * An item of an MMenu or MContextMenu: icon, label and a shortcut hint. Put more items in its `#children` slot
 * to make it open a submenu. With `selected` it's one choice of several (Compose's SelectableDropdownMenuItem),
 * with `checked` an on/off setting (CheckableDropdownMenuItem): tertiary-container and rounder while on, with a
 * check that slides in.
 *
 * @slot default Item label text.
 * @slot icon Replaces the leading icon (an `MIcon` with a class, an image, an avatar…), `{ on }` while selected or
 *   checked. It gets the icon's box (24px, 20px on selectable items) and color
 * @slot trailing Content at the end, replacing `trailingIcon` / `shortcut` (a badge, a switch…), `{ on }`
 * @slot children Nested submenu items. In the parent MMenu's default 'flyout' mode, clicking or hovering (mouse
 *   only) the item opens a side panel — supports unlimited nesting depth. In 'push' mode, clicking the item
 *   instead swaps the whole menu panel to the submenu with a back header; hover does nothing.
 * @event click Emitted when a leaf item (no #children) is clicked. Not emitted for disabled items or for items
 *   with #children, since clicking those just opens/toggles the submenu instead.
 * @event update:checked Emitted on click when `checked` is set, with the new value — powers v-model:checked
 */
import MPortal from './_MPortal.vue'
import { vRipple } from '../directives/vRipple'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, useSlots, watch, type VNode, useId } from 'vue'
import { splitMenuGroups, RenderNodes } from '../composables/_menuGroups'
import { slotComputed } from '../composables/_slotComputed'
import MIcon from './MIcon.vue'
import MMenuGroupBox from './_MMenuGroupBox.vue'
import { isRtl } from '../composables/_rtl'
import { FAST_EFFECTS, FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { fitPopup, safeX, safeY, popupMaxWidth } from '../composables/_popupPosition'
import { useMenuMotion } from '../composables/_useMenuMotion'
import { useItemLink } from '../composables/_useItemLink'
import { createMenuKeys, menuItems } from '../composables/_menuKeys'
import { useEscapeStack } from '../composables/_useEscapeStack'

const props = withDefaults(defineProps<{
  /** Material Symbol icon name */
  icon?: string
  /** Keyboard shortcut hint displayed on the right (e.g. "Ctrl+C") — hidden when the item has #children */
  shortcut?: string
  /**
   * Where it leads: a vue-router location (a RouterLink) or, without vue-router, a URL (a plain link). Middle-click
   * and "open in a new tab" then work
   */
  to?: string | Record<string, any>
  /** A plain URL to open (an `<a href>`), with or without vue-router */
  href?: string
  /** The link's `target` with `href` (`_blank` also gets `rel="noopener noreferrer"`) */
  target?: string
  /** Material Symbol at the end (Compose's trailingIcon); the #trailing slot takes anything */
  trailingIcon?: string
  /** Disables the item */
  disabled?: boolean
  /** Danger/destructive styling (error color) */
  danger?: boolean
  /** Keep the menu open after this item is clicked. Defaults to true for `checked` items, false otherwise */
  keepOpen?: boolean
  /** Makes it one choice of several (radio-like): selected look while true. Leave unset for a plain item */
  selected?: boolean
  /** Makes it an on/off setting (v-model:checked, checkbox-like): checked look while true. Leave unset for a plain item */
  checked?: boolean
  /**
   * Icon shown while selected or checked. Defaults to a check that slides in when the item has no `icon`;
   * with an `icon`, that icon stays and turns filled
   */
  selectedIcon?: string
  /**
   * Its value in an MMenuGroup with `v-model`: the group then makes it one choice of several, or with `multiple`
   * an on/off setting, from that model
   */
  value?: unknown
  /** A second line under the label (Compose's supportingText) */
  supportingText?: string
}>(), {
  disabled: false,
  danger: false,
  keepOpen: undefined,
  selected: undefined,
  checked: undefined,
  value: undefined,
})

const emit = defineEmits<{ click: [], 'update:checked': [boolean] }>()

const slots = useSlots()
// An MMenuGroup with a v-model drives the items that have a value
const group = inject<{
  bound: () => boolean
  multiple: () => boolean
  isOn: (v: unknown) => boolean
  pick: (v: unknown) => void
} | null>('m-menu-group', null)
const inGroup = computed(() => !!group?.bound() && props.value !== undefined)
const checkable = computed(() => props.checked !== undefined || (inGroup.value && group!.multiple()))
const selectable = computed(() => checkable.value || props.selected !== undefined || inGroup.value)
const on = computed(() => (inGroup.value ? group!.isOn(props.value) : !!(props.checked ?? props.selected)))
// Without an `icon`, the selected icon (a check by default) only shows while on and slides the label aside
const slidingIcon = computed(() => selectable.value && !props.icon && !slots.icon)
const onIcon = computed(() => props.selectedIcon ?? (props.icon ? undefined : 'check'))

// Where this item sits in a run of consecutive selectable/checkable siblings, MenuDefaults.itemShape(index,
// count): the first rounds its top corners, the last its bottom ones, a lone one stays square-ish
const position = ref<'single' | 'first' | 'middle' | 'last'>('single')
function measurePosition() {
  const el = itemEl.value
  if (!el || !selectable.value) return
  const choice = (n: Element | null) => !!n?.hasAttribute('data-m3-menu-choice')
  const prev = choice(el.previousElementSibling)
  const next = choice(el.nextElementSibling)
  position.value = prev && next ? 'middle' : prev ? 'last' : next ? 'first' : 'single'
}

// Item shapes (SegmentedMenuTokens, MenuDefaults' leading/middle/trailing/standalone item shapes): ItemShape
// 4dp, CornerMedium 12dp on the group's outer corners, ItemSelectedShape 12dp all round; corners morph on
// FastSpatial. The sliding icon expands on FastSpatial and fades on FastEffects (AnimatedVisibility's
// expandHorizontally + fadeIn).
// Shaped items (selectable ones, and every item of an expressive menu) space their parts 8dp apart:
// MenuDefaults.itemHorizontalArrangement's MenuArrangement (12dp only under the precision-pointer flag, off by
// default); plain baseline items keep DropdownMenuItemContent's 12dp text padding
const ICON_SPACE = 28 // 20dp icon + 8dp to the label
function radii(): number[] {
  if (on.value) return [12, 12, 12, 12]
  const top = position.value === 'first' ? 12 : 4
  const bottom = position.value === 'last' ? 12 : 4
  return [top, top, bottom, bottom]
}
const { snap } = useSpring(
  () => (selectable.value ? [...radii(), slidingIcon.value && on.value ? ICON_SPACE : 0] : []),
  ([tl, tr, br, bl, width]) => {
    const el = controlEl.value instanceof HTMLElement ? controlEl.value : controlEl.value?.$el
    if (el && bl !== undefined) el.style.borderRadius = `${tl}px ${tr}px ${br}px ${bl}px`
    if (iconSlotEl.value && width !== undefined) iconSlotEl.value.style.width = `${width}px`
  },
  FAST_SPATIAL,
)
// A position change comes from the layout (items added, removed, the menu opening): jump, don't morph
watch(position, () => snap())

let siblingsObserver: MutationObserver | null = null
onMounted(() => {
  measurePosition()
  const parent = itemEl.value?.parentElement
  if (!parent) return
  siblingsObserver = new MutationObserver(measurePosition)
  siblingsObserver.observe(parent, { childList: true })
})
onUnmounted(() => siblingsObserver?.disconnect())
watch(selectable, () => nextTick(measurePosition))
useSpring(
  () => (slidingIcon.value ? [on.value ? 1 : 0] : []),
  ([opacity]) => { if (iconSlotEl.value && opacity !== undefined) iconSlotEl.value.style.opacity = String(opacity) },
  FAST_EFFECTS,
)

// A RouterLink with vue-router, else a plain link for a string `to` or an `href`; a button otherwise, and always
// for an item that opens a submenu
const itemLink = useItemLink()
const link = computed(() => {
  if (hasChildren.value) return { tag: 'button', attrs: { type: 'button', disabled: props.disabled || undefined } as Record<string, unknown> }
  if (props.href && !props.disabled) {
    return { tag: 'a', attrs: { href: props.href, target: props.target, rel: props.target === '_blank' ? 'noopener noreferrer' : undefined } as Record<string, unknown> }
  }
  return itemLink({ to: props.to, disabled: props.disabled }) as { tag: string, attrs: Record<string, unknown> }
})
const hasChildren = computed(() => !!slots.children)
const menuClose = inject<(() => void) | null>('m-menu-close', null)
// The parent menu's `color`: 'vibrant' (VibrantMenuTokens) puts the items on tertiary-container, selected ones on
// solid tertiary, and turns the leading icon tertiary while hovered or pressed
const menuColor = inject<{ value: 'standard' | 'vibrant' } | null>('m-menu-color', null)
const vibrant = computed(() => menuColor?.value === 'vibrant')
// A flyout submenu takes the parent menu's variant: expressive gives it 16dp corners and splits it into groups
// at each <MMenuDivider gap />, like the root panel
const menuVariant = inject<{ value: 'standard' | 'expressive' } | null>('m-menu-variant', null)
const expressive = computed(() => menuVariant?.value === 'expressive')
// MenuTokens (baseline) puts the panel on surface-container; the expressive StandardMenuTokens on surface-container-low
const panelBg = computed(() => (vibrant.value ? 'bg-tertiary-container' : expressive.value ? 'bg-surface-container-low' : 'bg-surface-container'))
const subGroups = slotComputed(() => (expressive.value ? splitMenuGroups((slots.children?.() ?? []) as VNode[]) : null))
const subGrouped = computed(() => !!subGroups.value && subGroups.value.length > 1)
const iconClass = computed(() => {
  if (selectable.value && onLook.value) return ''
  if (!selectable.value && props.danger) return 'text-error'
  if (!vibrant.value) return 'text-on-surface-variant'
  return props.disabled ? 'text-on-tertiary-container' : 'text-on-tertiary-container group-hover:text-tertiary group-active:text-tertiary'
})
// Plain items of a standard menu take the baseline list metrics (24dp icons); selectable ones, and every item of an
// expressive menu, SegmentedMenuTokens' 20dp
const shaped = computed(() => selectable.value || expressive.value)
const iconSize = computed(() => (shaped.value ? 20 : 24))
// Selected look: a disabled item drops it (SelectableMenuItemColors: disabled container is the menu's own, content
// on-surface at 38%), keeping only the selected shape
const onLook = computed(() => on.value && !props.disabled)
const mutedClass = computed(() => (vibrant.value ? 'text-on-tertiary-container' : 'text-on-surface-variant'))
const nav = inject<{
  mode: 'flyout' | 'push'
  push: (entry: { icon?: string, header?: () => any, content?: () => any }) => void
} | null>('m-menu-nav', null)

const itemEl = ref<HTMLElement>()
// The button, or a RouterLink instance when `to` is set
const controlEl = ref<HTMLElement | { $el: HTMLElement }>()
const iconSlotEl = ref<HTMLElement>()
const showSub = ref(false)
const controlId = `m3-menuitem-${useId()}`
// A flyout submenu is its own popup in Compose (MenuWithCascadingMenusSample), so it opens and closes as the menu
// does: scale on FastSpatial and alpha on FastEffects, from the side touching its item (calculateTransformOrigin)
const menuSpeed = inject<(() => number) | null>('m-menu-speed', null)
const choiceGap = inject<(() => boolean | undefined) | null>('m-menu-choice-gap', null)
const subMotion = useMenuMotion(() => menuSpeed?.() ?? 1)
onUnmounted(() => subMotion.stop())
const subStyle = ref<Record<string, string>>({})

// To the item's right, else its left (the other way round in RTL), else clamped on screen (see _popupPosition.ts); placeSub() settles it once
// the submenu is in the DOM and its size is known, before it paints
function positionSub() {
  if (!itemEl.value) return
  const rect = itemEl.value.getBoundingClientRect()
  subStyle.value = {
    position: 'fixed',
    top: `${rect.top}px`,
    left: `${rect.right}px`,
    maxWidth: popupMaxWidth(),
    zIndex: '501',
  }
}

function placeSub(el: Element) {
  if (!itemEl.value) return
  const sub = el as HTMLElement
  const rect = itemEl.value.getBoundingClientRect()
  // Measured at the window's left edge, where nothing narrows it
  sub.style.left = '0px'
  const w = sub.offsetWidth
  const h = sub.offsetHeight
  // Right to left, a submenu opens toward the left first
  const left = fitPopup(isRtl(itemEl.value) ? [rect.left - w, rect.right] : [rect.right, rect.left - w], w, safeX())
  const top = fitPopup([rect.top, rect.bottom - h], h, safeY())
  subStyle.value = { ...subStyle.value, left: `${left}px`, top: `${top}px` }
  sub.style.left = `${left}px`
  sub.style.top = `${top}px`
  sub.style.transformOrigin = transformOrigin(rect, { left, top, right: left + w, bottom: top + h }, w, h)
}

// Compose's calculateTransformOrigin: the pivot on the submenu's edge that touches the item, or the middle of
// where they overlap when the screen pushed it over the item
function transformOrigin(a: DOMRect, m: { left: number, top: number, right: number, bottom: number }, w: number, h: number) {
  const pivot = (aStart: number, aEnd: number, mStart: number, mEnd: number, size: number) => {
    if (mStart >= aEnd || size === 0) return 0
    if (mEnd <= aStart) return 1
    return ((Math.max(aStart, mStart) + Math.min(aEnd, mEnd)) / 2 - mStart) / size
  }
  return `${pivot(a.left, a.right, m.left, m.right, w) * 100}% ${pivot(a.top, a.bottom, m.top, m.bottom, h) * 100}%`
}

function subEnter(el: Element, done: () => void) {
  placeSub(el)
  subMotion.enter(el, done)
  // Opened from the keyboard: its first item takes the focus
  if (focusSubOnOpen) {
    focusSubOnOpen = false
    menuItems(el as HTMLElement)[0]?.focus()
  }
}

// The submenu's keys (APG): arrows, Home/End and typeahead inside it; the inline-start arrow and Escape leave it,
// back to its item; Tab closes the whole menu
let focusSubOnOpen = false
const subKeys = createMenuKeys()
const subEl = ref<HTMLElement>()
function closeSub() {
  showSub.value = false
  controlEl.value && (controlEl.value instanceof HTMLElement ? controlEl.value : controlEl.value.$el).focus()
}
function onSubKeydown(e: KeyboardEvent) {
  if (e.key === 'Tab') return menuClose?.()
  if (subKeys.onKey(e, subEl.value, closeSub)) e.stopPropagation()
}
useEscapeStack(() => showSub.value, closeSub)

// The inline-end arrow on this item (_menuKeys) opens its submenu with the focus in it
function openSubFromKeyboard() {
  if (!hasChildren.value || props.disabled) return
  if (nav?.mode === 'push') return nav.push({ icon: props.icon, header: slots.default, content: slots.children })
  if (showSub.value) return menuItems(subEl.value)[0]?.focus()
  focusSubOnOpen = true
  positionSub()
  showSub.value = true
}

function toggleSub() {
  if (showSub.value) {
    showSub.value = false
    return
  }
  positionSub()
  showSub.value = true
}

function handleClick(e: MouseEvent) {
  if (props.disabled) return

  if (hasChildren.value) {
    if (nav?.mode === 'push') {
      nav.push({ icon: props.icon, header: slots.default, content: slots.children })
    } else {
      // Enter / Space (a click with no pointer) also move the focus into the submenu
      if (!showSub.value && e.detail === 0) focusSubOnOpen = true
      toggleSub()
    }
    return
  }

  if (inGroup.value) group!.pick(props.value)
  else if (checkable.value) emit('update:checked', !props.checked)
  emit('click')
  if (!(props.keepOpen ?? checkable.value)) menuClose?.()
}

// Desktop hover convenience for the flyout variant — ignored on touch/pen so a
// tap doesn't fire a spurious pointerleave (relatedTarget is null on touch)
// and close the submenu before its click event can land.
function onPointerEnter(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || !hasChildren.value || props.disabled) return
  positionSub()
  showSub.value = true
}

function onPointerLeave(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const related = e.relatedTarget as Element | null
  if (related?.closest('.m3-submenu')) return
  showSub.value = false
}

function onSubPointerLeave(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const related = e.relatedTarget as Element | null
  if (related?.closest('.m3-submenu') || itemEl.value?.contains(related as Node)) return
  showSub.value = false
}
</script>

<template>
  <!-- Compose sizes every item between DropdownMenuItemDefaultMinWidth (112dp) and MaxWidth (280dp); the
       panel just wraps its widest item -->
  <div
    ref="itemEl"
    class="min-w-[112px] max-w-[280px]"
    :data-m3-menu-choice="selectable || undefined"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
  >
    <!-- Selectable/checkable items sit 4dp in from the edges (DropdownMenuSelectableItemPadding) with 12dp
         inside, so their label lines up with plain items; the state layer is a pseudo-element so it can
         tint the selected container too -->
    <component
      :is="link.tag"
      ref="controlEl"
      v-ripple="{ disabled }"
      v-bind="link.attrs"
      :id="controlId"
      :role="selectable ? (checkable ? 'menuitemcheckbox' : 'menuitemradio') : 'menuitem'"
      :aria-checked="selectable ? on : undefined"
      class="group flex items-center text-start transition-colors outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
      :class="[shaped ? 'gap-2' : 'gap-3', selectable
        ? [
          // With a supporting line the item also keeps 2dp above and below (DropdownMenuSelectableItemWithSupportTexPadding);
          // the menu's choiceGap (not M3) puts 1px above and below each, 2px between two
          supportingText ? 'my-0.5' : choiceGap?.() ? 'my-px' : '',
          'relative mx-1 w-[calc(100%-0.5rem)] px-3 py-3 text-label-large font-medium duration-150 before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:opacity-0 before:transition-opacity',
          onLook
            ? (vibrant ? 'bg-tertiary text-on-tertiary' : 'bg-tertiary-container text-on-tertiary-container')
            : (vibrant ? 'text-on-tertiary-container' : 'text-on-surface'),
          disabled ? 'cursor-not-allowed opacity-[0.38]' : 'cursor-pointer hover:before:opacity-[0.08] focus-visible:before:opacity-[0.1] active:before:opacity-[0.1]',
        ]
        : [
          // Compose's DropdownMenuItem (AndroidMenu.android.kt → DropdownMenuItemContent): 48dp tall, 12dp sides,
          // labelLarge, 24dp icons, 12dp between icon and text. In an expressive menu, the shaped one
          // (DropdownMenuItem(shape) → Menu.kt's DropdownMenuItemContent): 4dp in from the sides, 4dp corners, 44dp
          expressive ? ['mx-1 w-[calc(100%-0.5rem)] rounded-xs px-3 py-3', supportingText ? 'my-0.5' : ''] : 'min-h-12 w-full px-3 py-2',
          'text-label-large font-medium',
          disabled ? ['cursor-not-allowed opacity-[0.38]', vibrant ? 'text-on-tertiary-container' : 'text-on-surface'] : 'cursor-pointer',
          !disabled && danger ? 'text-error hover:bg-error/8 m3-focus-layer:bg-error/10 active:bg-error/10' : '',
          !disabled && !danger
            ? (vibrant ? 'text-on-tertiary-container hover:bg-on-tertiary-container/8 m3-focus-layer:bg-on-tertiary-container/10 active:bg-on-tertiary-container/10' : 'text-on-surface hover:bg-on-surface/8 m3-focus-layer:bg-on-surface/10 active:bg-on-surface/10')
            : '',
        ]]"
      :aria-haspopup="hasChildren ? 'menu' : undefined"
      :aria-expanded="hasChildren ? showSub : undefined"
      @click="handleClick"
      @m3-menu-open-sub="openSubFromKeyboard"
    >
      <!-- -me-2 cancels the flex gap, so the label sits flush while the slot is closed -->
      <span v-if="slidingIcon" ref="iconSlotEl" class="-me-2 flex shrink-0 overflow-hidden" style="width: 0; opacity: 0">
        <MIcon :name="onIcon!" :size="20" class="shrink-0" />
      </span>
      <span
        v-else-if="$slots.icon"
        class="flex shrink-0 items-center justify-center"
        :class="[iconSize === 24 ? 'size-6' : 'size-5', iconClass]"
      >
        <slot name="icon" :on="on" />
      </span>
      <MIcon
        v-else-if="icon"
        :name="on && onIcon ? onIcon : icon"
        :filled="on && !onIcon"
        :size="iconSize"
        class="shrink-0"
        :class="iconClass"
      />
      <span v-if="supportingText" class="flex min-w-0 flex-1 flex-col">
        <span data-m3-menu-label><slot /></span>
        <!-- SegmentedMenuTokens.ItemSupportingTextFont; on-surface-variant, or the selected item's own color -->
        <span class="text-body-medium font-normal" :class="selectable && onLook ? '' : mutedClass">{{ supportingText }}</span>
      </span>
      <span v-else class="flex-1" data-m3-menu-label><slot /></span>
      <!-- The flex gap is the room before the trailing part: 12dp on plain baseline items (the label's end padding),
           8dp on shaped ones (MenuArrangement) -->
      <span v-if="$slots.trailing && !hasChildren" class="flex shrink-0 items-center" :class="selectable && onLook ? '' : mutedClass">
        <slot name="trailing" :on="on" />
      </span>
      <MIcon
        v-else-if="trailingIcon && !hasChildren"
        :name="trailingIcon"
        :size="iconSize"
        class="shrink-0"
        :class="selectable && onLook ? '' : mutedClass"
      />
      <!-- MenuDefaults.DropdownMenuItemTrailingLabel: labelLarge in the trailing icon color (on-surface-variant) -->
      <span v-if="shortcut && !hasChildren && !$slots.trailing" class="shrink-0 text-label-large font-medium" :class="selectable && onLook ? '' : mutedClass">{{ shortcut }}</span>
      <MIcon v-if="hasChildren" name="chevron_right" :size="iconSize" class="shrink-0" :class="mutedClass" />
    </component>

    <!-- Submenu (flyout variant only — "push" mode is rendered by the root MMenu/MContextMenu panel) -->
    <MPortal v-if="hasChildren && nav?.mode !== 'push'">
      <Transition :css="false" @enter="subEnter" @leave="subMotion.leave">
        <div
          v-if="showSub"
          ref="subEl"
          role="menu"
          @keydown="onSubKeydown"
          :aria-labelledby="controlId"
          class="m3-submenu"
          :class="[expressive ? 'rounded-lg' : 'rounded-xs', subGrouped ? '' : 'shadow-elevation-2']"
          :style="subStyle"
          @pointerleave="onSubPointerLeave"
        >
          <!-- overflow-hidden lives here, separate from shadow-elevation-2 above —
               overflow-hidden clips an element's own box-shadow too -->
          <div class="overflow-hidden" :class="[expressive ? 'rounded-lg' : 'rounded-xs', subGrouped ? '' : ['py-2', panelBg]]">
            <!-- Compose's grouped menu: the groups 2dp apart (MenuDefaults.GroupSpacing), with 4dp around them for their shadows -->
            <div v-if="subGrouped" class="flex flex-col gap-0.5 p-1">
              <MMenuGroupBox v-for="(group, i) in subGroups" :key="i" :index="i" :count="subGroups!.length" :bg="panelBg">
                <RenderNodes :nodes="() => group" />
              </MMenuGroupBox>
            </div>
            <slot v-else name="children" />
          </div>
        </div>
      </Transition>
    </MPortal>
  </div>
</template>

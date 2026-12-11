<script setup lang="ts">
/**
 * A floating toolbar that appears next to what it acts on, like an editor's formatting bubble: a text selection
 * (`target="selection"`, opening by itself when text is selected inside `container`), an element (a selected card,
 * an image) or a rectangle. It's an MToolbar (floating) teleported above the page, centered on its target and placed
 * above it (`placement`), flipping to the other side when there's no room, and following it as the page scrolls.
 * Clicking its controls doesn't take the text selection or the focus away; the keyboard reaches it with Alt+F10
 * (`shortcut`), moves through it with the arrow keys, and Escape closes it and gives the focus back. Not an M3 spec
 * component: built from M3's floating toolbar.
 *
 * @slot default Toolbar items (MIconButton, MButton, MDivider…), before `items` when both are given. Props:
 *   `{ close }`
 * @slot item Draws a `custom` item of `items` in the bar. Props: `{ item }`
 * @slot menu-item Draws a `custom` item of `items` in the overflow menu. Props: `{ item, close }`
 * @event update:open It opened (text selected) or closed (selection gone, Escape, a click outside, target scrolled
 *   out of sight)
 * @event click Emitted with an `items` entry on a click, in the bar or in its overflow menu
 * @event toggle Emitted with an `items` entry and its new state when a toggle item is flipped
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import MToolbar from './MToolbar.vue'
import MAppBarRow, { type AppBarRowItem } from './MAppBarRow.vue'
import MPortal from './_MPortal.vue'
import { useLocale } from '../composables/useLocale'
import { fitPopup, POPUP_MARGIN, safeX, safeY } from '../composables/_popupPosition'
import { useFollowAnchor } from '../composables/_useFollowAnchor'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { playSamples, prefersReducedMotion, springTrack } from '../composables/_springAnimation'
import { FAST_EFFECTS, FAST_SPATIAL } from '../composables/_useSpring'
import { caretRect } from '../composables/_caretPosition'
import { onToolbarKey, toolbarControls } from '../composables/_toolbarKeys'

// Teleported: the consumer's class/attrs go on the toolbar itself
defineOptions({ inheritAttrs: false })

/** A box in viewport coordinates (a DOMRect, or any object with these) */
type RectLike = { top: number; left: number; width: number; height: number }

const props = withDefaults(defineProps<{
  /**
   * What it hangs from: an element, a rectangle in viewport coordinates (a DOMRect), or `'selection'`, the text
   * selected inside `container` (a contenteditable, a textarea or input, or plain text), which opens it by itself
   */
  // `object`: Vue's compiler drops the DOM types from the runtime check, which then rejected an element
  target?: HTMLElement | DOMRect | RectLike | 'selection' | object | null
  /** With `target="selection"`: where a selection opens it (an element or a CSS selector). Default: the whole page */
  container?: HTMLElement | string | object | null
  /** Which side of the target it goes, flipping to the other when there's no room. Default `'top'` */
  placement?: 'top' | 'bottom'
  /** Space between the target and the toolbar, in px. Default 8 */
  offset?: number
  /** Actions shown as icon buttons, the ones that don't fit going into a ⋮ menu (MAppBarRow's `items`) */
  items?: AppBarRowItem[]
  /** Most `items` shown before the rest go into the menu (MAppBarRow's `maxItemCount`) */
  maxItemCount?: number
  /** Background color scheme, as MToolbar's */
  color?: 'surface' | 'primary' | 'secondary' | 'tertiary'
  /** Key combination that moves the focus into it while it's open (`'Alt+F10'`, `'Ctrl+Shift+K'`…); `false` for none */
  shortcut?: string | false
  /** Close on a mousedown outside it and its target (element and rectangle targets). Default `true` */
  closeOnOutside?: boolean
  /** Accessible name of the toolbar — defaults to the locale's `contextualToolbar` */
  label?: string
}>(), {
  target: null,
  container: null,
  placement: 'top',
  offset: 8,
  items: undefined,
  maxItemCount: Infinity,
  color: 'surface',
  shortcut: 'Alt+F10',
  closeOnOutside: true,
  label: undefined,
})

/** Whether it shows. With `target="selection"` it opens and closes with the selection by itself */
const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{ click: [item: AppBarRowItem]; toggle: [item: AppBarRowItem, checked: boolean] }>()
defineSlots<{
  default?(props: { close: () => void }): unknown
  item?(props: { item: AppBarRowItem }): unknown
  'menu-item'?(props: { item: AppBarRowItem; close: () => void }): unknown
}>()

const t = useLocale()
const panel = ref<HTMLElement | null>(null)
const rendered = ref(false)
const close = () => { open.value = false }

const mode = computed<'selection' | 'element' | 'rect' | 'none'>(() => {
  const tg = props.target
  if (tg === 'selection') return 'selection'
  if (!tg) return 'none'
  if (typeof Element !== 'undefined' && tg instanceof Element) return 'element'
  return typeof (tg as RectLike).top === 'number' ? 'rect' : 'none'
})

// ── Text selection ─────────────────────────────────────────────────────────────────────────────────────────────

type Rect = { top: number; left: number; right: number; bottom: number }
type Sig = readonly unknown[]
/** The element that holds the selection (for following it and hiding with it) */
const selAnchor = shallowRef<HTMLElement | null>(null)
/** A selection it was closed on (Escape, `open` set false): it stays closed until the selection changes */
let dismissed: Sig | null = null
let pointerDown = false

function containerEl(): HTMLElement | null {
  const c = props.container
  if (!c) return null
  if (typeof c === 'string') return document.querySelector<HTMLElement>(c)
  return c as HTMLElement
}

const textField = (el: Element | null): el is HTMLTextAreaElement | HTMLInputElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|url|tel|email|password|)$/.test(el.type))

/** The selection inside the container: its box, the element holding it and what identifies it; null without one */
function readSelection(): { rect: Rect; anchor: HTMLElement; sig: Sig } | null {
  const root = containerEl()
  const active = document.activeElement
  if (textField(active)) {
    // A field's selection isn't in the document's: measured from its carets
    if (root && !root.contains(active)) return null
    const s = active.selectionStart
    const e = active.selectionEnd
    if (s == null || e == null || s === e) return null
    const a = caretRect(active, s)
    const b = caretRect(active, e)
    const box = active.getBoundingClientRect()
    const oneLine = Math.abs(a.top - b.top) < 1
    return {
      rect: {
        top: Math.min(a.top, b.top),
        bottom: Math.max(a.top + a.height, b.top + b.height),
        left: oneLine ? Math.min(a.left, b.left) : box.left,
        right: oneLine ? Math.max(a.left, b.left) : box.right,
      },
      anchor: active,
      sig: [active, s, e],
    }
  }
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null
  const range = sel.getRangeAt(0)
  const node = range.commonAncestorContainer
  const el = node instanceof Element ? node : node.parentElement
  if (!el || (root && !root.contains(el)) || panel.value?.contains(el)) return null
  const r = range.getBoundingClientRect()
  return {
    rect: { top: r.top, left: r.left, right: r.right, bottom: r.bottom },
    anchor: el as HTMLElement,
    sig: [range.startContainer, range.startOffset, range.endContainer, range.endOffset],
  }
}

const sameSig = (a: Sig | null, b: Sig | null) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i])

function updateSelection() {
  if (mode.value !== 'selection') return
  // The keyboard is in the toolbar: what it does to the text doesn't move or close it
  if (panel.value?.contains(document.activeElement)) return
  const info = readSelection()
  if (!info) {
    dismissed = null
    if (open.value) close()
    return
  }
  if (sameSig(dismissed, info.sig)) return
  dismissed = null
  selAnchor.value = info.anchor
  anchorRect = info.rect
  // Still dragging out the selection: it opens once the pointer is up, so it doesn't jump around under the cursor
  if (pointerDown) {
    if (rendered.value) place()
    return
  }
  if (!open.value) open.value = true
  else if (rendered.value) place()
}

function onPointerDown(e: PointerEvent) {
  if (panel.value?.contains(e.target as Node)) return
  pointerDown = true
}
function onPointerUp() {
  if (!pointerDown) return
  pointerDown = false
  // The browser settles the selection after the pointer is up
  setTimeout(updateSelection, 0)
}

// ── Placement ──────────────────────────────────────────────────────────────────────────────────────────────────

let anchorRect: Rect | null = null
/** The side it went, after flipping */
const side = ref<'top' | 'bottom'>(props.placement)

function readTarget(): Rect | null {
  if (mode.value === 'element') {
    const r = (props.target as HTMLElement).getBoundingClientRect()
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }
  }
  if (mode.value === 'rect') {
    const r = props.target as RectLike
    return { top: r.top, left: r.left, right: r.left + r.width, bottom: r.top + r.height }
  }
  if (mode.value === 'selection') return readSelection()?.rect ?? anchorRect
  return null
}

/** Centered on the target, on `placement`'s side or the other one, inside the safe area (_popupPosition) */
function place() {
  const el = panel.value
  const r = anchorRect
  if (!el || !r) return
  // Measured where nothing narrows it (a fixed box at left: X may only be as wide as the room right of X)
  el.style.left = '0px'
  const w = el.offsetWidth
  const h = el.offsetHeight
  const above = r.top - props.offset - h
  const below = r.bottom + props.offset
  const top = fitPopup(props.placement === 'bottom' ? [below, above] : [above, below], h, safeY())
  const cx = (r.left + r.right) / 2
  const left = fitPopup([cx - w / 2], w, safeX())
  side.value = top + h <= r.top + 0.5 ? 'top' : top >= r.bottom - 0.5 ? 'bottom' : props.placement
  el.style.left = `${left}px`
  el.style.top = `${top}px`
  // It grows out of the target: from the edge facing it, at the target's center
  el.style.transformOrigin = `${Math.min(w, Math.max(0, cx - left))}px ${side.value === 'top' ? '100%' : '0%'}`
}

function follow() {
  const r = readTarget()
  if (r) anchorRect = r
  place()
}

const followAnchor = computed<HTMLElement | null>(() =>
  mode.value === 'element' ? (props.target as HTMLElement) : mode.value === 'selection' ? selAnchor.value : null,
)
// A rectangle has nothing to follow (the consumer passes a new one); the others close once out of sight
useFollowAnchor({
  open: () => open.value && rendered.value && mode.value !== 'rect',
  anchor: followAnchor,
  popup: panel,
  place: follow,
  close,
})

watch(() => [props.target, props.placement, props.offset], () => { if (rendered.value) follow() })

// Its content changing size (MAppBarRow fitting its items) places it again
let resizer: ResizeObserver | null = null
watch(panel, (el) => {
  resizer?.disconnect()
  resizer = null
  if (el && typeof ResizeObserver !== 'undefined') {
    resizer = new ResizeObserver(() => place())
    resizer.observe(el)
  }
})

// ── Enter / exit: scale + fade out of the target's side, springs played as Web Animations ─────────────────────

const SCALE_FROM = 0.8
const scale = springTrack(0, () => FAST_SPATIAL, 0.001)
const alpha = springTrack(0, () => FAST_EFFECTS, 0.001)
const scaleFrame = (v: number): Keyframe => ({ transform: `scale(${SCALE_FROM + (1 - SCALE_FROM) * v})` })
const alphaFrame = (v: number): Keyframe => ({ opacity: String(Math.min(1, Math.max(0, v))) })

async function show() {
  const r = readTarget()
  if (r) anchorRect = r
  if (!anchorRect) {
    close()
    return
  }
  rendered.value = true
  await nextTick()
  const el = panel.value
  if (!el || !open.value) return
  place()
  // End state inline, the animation played over it (it beats inline styles), so nothing jumps when it ends
  el.style.transform = ''
  el.style.opacity = ''
  if (prefersReducedMotion()) {
    scale.snap(1)
    alpha.snap(1)
    return
  }
  scale.playing(playSamples(el, scale.to(1), scaleFrame))
  alpha.playing(playSamples(el, alpha.to(1), alphaFrame))
}

function hide() {
  const el = panel.value
  if (!el || prefersReducedMotion()) {
    scale.snap(0)
    alpha.snap(0)
    rendered.value = false
    return
  }
  el.style.transform = scaleFrame(0).transform as string
  el.style.opacity = '0'
  const a = playSamples(el, scale.to(0), scaleFrame)
  const b = playSamples(el, alpha.to(0), alphaFrame)
  scale.playing(a)
  alpha.playing(b)
  const done = () => { if (!open.value) rendered.value = false }
  if (!a && !b) return done()
  // Reopened meanwhile: show() cancels these, which rejects, and it stays
  Promise.all([a?.finished, b?.finished]).then(done, () => {})
}

// ── Focus ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where the focus came from, and the text selection there, to give back on Escape */
let returnTo: HTMLElement | null = null
let savedRange: Range | null = null

function rememberFocus(from: Element | null) {
  if (returnTo || !(from instanceof HTMLElement) || panel.value?.contains(from)) return
  returnTo = from
  const sel = window.getSelection()
  savedRange = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
}

/** Moves the focus into the toolbar, to its first control */
function focus() {
  if (!open.value || !panel.value) return
  rememberFocus(document.activeElement)
  toolbarControls(panel.value)[0]?.focus()
}

function giveFocusBack() {
  const to = returnTo ?? (mode.value === 'element' ? (props.target as HTMLElement) : null)
  const range = savedRange
  returnTo = null
  savedRange = null
  to?.focus?.({ preventScroll: true })
  if (range && !textField(to ?? null)) {
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}

function onFocusIn(e: FocusEvent) {
  rememberFocus(e.relatedTarget as Element | null)
}
function onFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  // Tabbed away from it (not into its own overflow menu): nothing to give back any more
  if (to && !panel.value?.contains(to) && !(to instanceof Element && to.closest('[role=menu]'))) {
    returnTo = null
    savedRange = null
  }
}

function onKeydown(e: KeyboardEvent) {
  // The MToolbar inside already moves between its own controls; this covers the rest of the panel
  if (e.defaultPrevented) return
  onToolbarKey(e, panel.value)
}

// A click on a control keeps the focus and the text selection where they are (a text field inside still takes it)
function onMousedown(e: MouseEvent) {
  if ((e.target as Element).closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true]')) return
  e.preventDefault()
}

function matchesShortcut(e: KeyboardEvent): boolean {
  if (!props.shortcut) return false
  const parts = props.shortcut.split('+').map((p) => p.trim().toLowerCase())
  const key = parts[parts.length - 1]
  const mods = new Set(parts.slice(0, -1))
  return e.key.toLowerCase() === key
    && e.altKey === mods.has('alt')
    && e.ctrlKey === (mods.has('ctrl') || mods.has('control'))
    && e.shiftKey === mods.has('shift')
    && e.metaKey === (mods.has('meta') || mods.has('cmd'))
}

function onDocKeydown(e: KeyboardEvent) {
  if (!open.value || !matchesShortcut(e)) return
  e.preventDefault()
  focus()
}

// Escape closes it (after anything opened over it, like its overflow menu); the focus goes back on close
useEscapeStack(() => open.value && rendered.value, close)

// ── Outside clicks (element and rectangle targets; a selection closes by changing) ────────────────────────────

function onDocMousedown(e: MouseEvent) {
  if (!open.value || !props.closeOnOutside || mode.value === 'selection') return
  const tg = e.target as Node
  if (panel.value?.contains(tg)) return
  if (mode.value === 'element' && (props.target as HTMLElement).contains(tg)) return
  // Its own overflow menu, teleported on its own
  if (tg instanceof Element && tg.closest('[role=menu]')) return
  close()
}

// ── Open / close ───────────────────────────────────────────────────────────────────────────────────────────────

let mounted = false
watch(open, (v) => {
  if (!mounted) return
  if (v) {
    void show()
    return
  }
  // Closed on the selection that's still there: it stays closed until that changes
  if (mode.value === 'selection') dismissed = readSelection()?.sig ?? null
  if (panel.value?.contains(document.activeElement)) giveFocusBack()
  else {
    returnTo = null
    savedRange = null
  }
  hide()
})

onMounted(() => {
  mounted = true
  document.addEventListener('selectionchange', updateSelection)
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('pointerup', onPointerUp, true)
  document.addEventListener('pointercancel', onPointerUp, true)
  document.addEventListener('keydown', onDocKeydown)
  document.addEventListener('mousedown', onDocMousedown)
  if (open.value) void show()
  else updateSelection()
})
onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', updateSelection)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('pointerup', onPointerUp, true)
  document.removeEventListener('pointercancel', onPointerUp, true)
  document.removeEventListener('keydown', onDocKeydown)
  document.removeEventListener('mousedown', onDocMousedown)
  resizer?.disconnect()
})

// The overflow row asks for every item's room: capped at what the window leaves (less the toolbar's 8px padding)
const rowMax = `calc(100vw - ${2 * POPUP_MARGIN + 16}px)`

function onItemClick(item: AppBarRowItem) { emit('click', item) }
function onItemToggle(item: AppBarRowItem, checked: boolean) { emit('toggle', item, checked) }

defineExpose({
  /** Moves the focus into the toolbar, as the shortcut does */
  focus,
  /** Measures the target again and places the toolbar (after the target moved without the page scrolling) */
  place: follow,
  /** The side it's on, after flipping */
  side,
})
</script>

<template>
  <MPortal>
    <div
      v-if="rendered"
      ref="panel"
      v-bind="$attrs"
      role="toolbar"
      aria-orientation="horizontal"
      :aria-label="label ?? t.contextualToolbar"
      :aria-keyshortcuts="shortcut || undefined"
      :data-side="side"
      class="m3-contextual-toolbar fixed top-0 left-0 z-500 rounded-full shadow-elevation-3"
      @mousedown="onMousedown"
      @keydown="onKeydown"
      @focusin="onFocusIn"
      @focusout="onFocusOut"
    >
      <MToolbar variant="floating" :color="color">
        <slot :close="close" />
        <MAppBarRow
          v-if="items?.length"
          :items="items"
          :max-item-count="maxItemCount"
          :style="{ maxWidth: rowMax }"
          @click="onItemClick"
          @toggle="onItemToggle"
        >
          <template v-if="$slots.item" #item="{ item }"><slot name="item" :item="item" /></template>
          <template v-if="$slots['menu-item']" #menu-item="{ item, close: closeMenu }">
            <slot name="menu-item" :item="item" :close="closeMenu" />
          </template>
        </MAppBarRow>
      </MToolbar>
    </div>
  </MPortal>
</template>

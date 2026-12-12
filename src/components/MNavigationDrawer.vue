<script setup lang="ts">
/**
 * A slide-out or inline drawer of grouped, badge-able, optionally-nested navigation items — modal (Teleported,
 * scrim-backed, swiped closed toward its edge) or inline (participates in layout, supports a collapsed
 * icon-only mode).
 *
 * @slot header Custom header content (e.g. profile card, logo). Fully generic, no positioning constraints
 *   applied — overrides the title prop. Scope: `{ insetTop }`, the status bar's height to keep clear of with
 *   `headerBleed` (else `0px`)
 * @slot default Free content rendered at the end of the scrollable area, after all sections. Use for footers,
 *   logout buttons, or any custom content.
 * @slot footer Content pinned under the scrollable area (it doesn't scroll with the items): a sign-out button,
 *   an account row, a version line
 * @slot toggle Collapse/expand toggle button area (inline variant only). Renders inside a 72px centered
 *   container with a bottom border that aligns with MTopAppBar (64px height). The icon stays anchored in the
 *   same position during collapse/expand transitions.
 * @event update:modelValue Open/closed state for v-model
 * @event select Fires when an item is clicked — use to track the selected item
 * @event update:selected The clicked item's value, for `v-model:selected`
 */
import MPortal from './_MPortal.vue'
import { ref, reactive, watch, provide, computed, nextTick, onBeforeUnmount, useSlots } from "vue";
import MIcon from "./MIcon.vue";
import { vTooltip } from '../directives/vTooltip'
import type { TooltipPlacement } from '../composables/_tooltipTrigger'
import MBadge from "./MBadge.vue";
import MDrawerItemList from "./_MDrawerItemList.vue";
import { vStateLayer } from '../directives/vStateLayer'
import { vRipple } from '../directives/vRipple'
import { useItemLink } from '../composables/_useItemLink'
import { useLocale } from '../composables/useLocale'
import { type SpringSpec } from "../composables/motion";
// Springs of the app's motion scheme, read when each animation starts
import { DEFAULT_SPATIAL, FAST_EFFECTS } from "../composables/_useSpring";
import { sampleSpring, sampleAt, playSamples, prefersReducedMotion } from "../composables/_springAnimation";
import { containWheel, useScrollLock } from '../composables/_useScrollLock'
import { useFocusTrap } from '../composables/_useFocusTrap'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useDocumentRtl } from '../composables/_rtl'
import { useModalLayer } from '../composables/_useModalLayer'
import { navIcon } from '../composables/_navIcon'
import { containerColorStyle } from '../composables/_colorRole'

export interface DrawerItem {
  value: string | number;
  label: string;
  icon?: string;
  /** Icon shown instead of `icon` while the item is selected (e.g. a filled variant, as Compose's samples do) */
  selectedIcon?: string;
  /** Plus, not in Compose: overrides the drawer's `fillSelected` for this item */
  fillSelected?: boolean;
  badge?: string | number;
  disabled?: boolean;
  /** A vue-router location (rendered as a RouterLink), or a URL (a plain link without vue-router) */
  to?: string | Record<string, any>;
  children?: DrawerItem[];
  iconSize?: number;
  labelClass?: string;
  py?: string;
  click?: () => void;
}

export interface DrawerSection {
  title?: string;
  icon?: string;
  items: DrawerItem[];
  collapsible?: boolean;
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Open/closed state (v-model) */
    modelValue: boolean;
    /** Currently selected item value */
    selected?: string | number;
    /** Array of sections (see the types below) */
    sections: DrawerSection[];
    /** Drawer header title (ignored if the #header slot is used) */
    title?: string;
    /** Modal with a Teleported scrim overlay, or an inline sidebar that participates in normal layout flow (a plain rectangle with no border, like Compose's Dismissible/PermanentDrawerSheet; add a `border-e` class for a divider) */
    modal?: boolean;
    /** Compact mode (72px) showing only icons — inline variant only */
    collapsed?: boolean;
    /**
     * In `collapsed` mode, shows each item's label under its icon, with the selection on a 56×32 pill around
     * the icon, like MNavigationRail's collapsed items — nested items included
     */
    collapsedLabels?: boolean;
    /** Custom drawer width (e.g. "320px", "25rem"). Defaults to 22.5rem (360px) */
    width?: string;
    /**
     * Which side the drawer opens from. `start` is the left edge, or the right one in a right-to-left page, and
     * `end` the other one. Top/bottom are only available for the modal variant — the inline variant always
     * renders on one side.
     */
    side?: 'start' | 'end' | 'left' | 'right' | 'top' | 'bottom';
    /** Lets the modal drawer be swiped closed toward its edge; with false it only closes through v-model or the scrim */
    swipeEnabled?: boolean;
    /** Opens the groups that hold the selected item (and the selected item, if it's a group) whenever `selected` changes */
    expandSelected?: boolean;
    /** Keeps one group open per level: opening a group, by hand or through `expandSelected`, closes its siblings */
    accordion?: boolean;
    /**
     * Modal only: pads the panel by the safe areas on the screen edges it touches (notch, status and gesture
     * bars), as Compose's `windowInsets` does, when the page draws under them (viewport-fit=cover, Capacitor)
     */
    safeArea?: boolean;
    /**
     * Modal only: the `#header` reaches the panel's top edge, under the status bar, instead of starting below it:
     * for a cover image. The slot's `insetTop` (a CSS length) keeps its own text clear of the bar
     */
    headerBleed?: boolean;
    /**
     * Draw the selected item's `icon` filled (the Material Symbols FILL axis, eased in over 200ms) instead of naming
     * a second `selectedIcon`, nested items included. A plus, not in Compose (its samples swap to a filled icon). An
     * item's `selectedIcon` wins; an item's own `fillSelected` overrides this
     */
    fillSelected?: boolean;
    /**
     * Container color, as the drawer sheets' `drawerContainerColor` in Compose: an M3 role (`surface-container`) or
     * any CSS color (`transparent` for none). Defaults to surface-container-low (modal) or surface (inline)
     */
    containerColor?: string;
    /**
     * Content color (Compose's `drawerContentColor`): the text color and `--m3-content-color` for the slots. Defaults
     * to the role that goes on `containerColor` (`contentColorFor`); items keep their own item colors
     */
    contentColor?: string;
  }>(),
  { modal: true, side: 'start', swipeEnabled: true, expandSelected: true, accordion: false, safeArea: true, fillSelected: false },
);

// Only what the props set: without them the classes' defaults stay
const colorStyle = computed(() => containerColorStyle(props.containerColor, props.contentColor));

const emit = defineEmits<{
  "update:modelValue": [boolean];
  select: [string | number];
  "update:selected": [string | number];
}>();
const locale = useLocale();
const itemLink = useItemLink();
// The selected item swaps to its selectedIcon, when it has one, or is drawn filled with fillSelected
// Rail look: the ripple stays in the item's 56x32 pill, like its hover tint (Compose's rail items); otherwise it
// fills the whole rounded item, as NavigationDrawerItem's Surface does
function railPill(host: HTMLElement) {
  return host.querySelector<HTMLElement>(':scope > [data-nd-pill]')
}

function iconOf(item: DrawerItem) {
  return navIcon(item, item.value === props.selected, props.fillSelected);
}

const openSections = ref<Record<string, boolean>>({});
const openItems = reactive<Record<string | number, boolean>>({});

function isSectionOpen(section: DrawerSection, index: number) {
  const key = section.title ?? `__${index}`;
  return openSections.value[key] !== false;
}

function toggleSection(section: DrawerSection, index: number) {
  refreshListTouchAction();
  const key = section.title ?? `__${index}`;
  openSections.value[key] = !isSectionOpen(section, index);
}

function isItemOpen(item: DrawerItem) {
  return openItems[item.value] === true;
}

// The item's ancestors, outermost first, ending with the item itself (null when it isn't in the drawer)
function pathTo(value: string | number, items: DrawerItem[]): DrawerItem[] | null {
  for (const item of items) {
    if (item.value === value) return [item];
    const rest = item.children?.length ? pathTo(value, item.children) : null;
    if (rest) return [item, ...rest];
  }
  return null;
}

function setOpen(item: DrawerItem, open: boolean) {
  if (open && props.accordion) {
    const path = pathTo(item.value, props.sections.flatMap((s) => s.items));
    const siblings = path && path.length > 1 ? path[path.length - 2]!.children! : props.sections.flatMap((s) => s.items);
    for (const s of siblings) if (s !== item && s.children?.length) openItems[s.value] = false;
  }
  openItems[item.value] = open;
}

watch(
  () => props.selected,
  (value) => {
    if (!props.expandSelected || value === undefined) return;
    for (const item of pathTo(value, props.sections.flatMap((s) => s.items)) ?? []) {
      if (item.children?.length && !openItems[item.value]) setOpen(item, true);
    }
  },
  { immediate: true },
);

function toggleItem(item: DrawerItem) {
  refreshListTouchAction();
  setOpen(item, !openItems[item.value]);
}

function close() {
  emit("update:modelValue", false);
}
function select(item: DrawerItem) {
  if (item.disabled) return;
  if (item.children?.length) toggleItem(item);
  item.click?.()
  emit("select", item.value);
  emit("update:selected", item.value);
  if (props.modal && !item.children?.length) close();
}

function onChildSelect(item: DrawerItem) {
  if (item.disabled) return;
  item.click?.()
  emit("select", item.value);
  emit("update:selected", item.value);
  if (props.modal && !item.children?.length) close();
}

function onChildToggle(item: DrawerItem) {
  refreshListTouchAction();
  setOpen(item, !openItems[item.value]);
}

function subEnter(el: Element, done: () => void) {
  const e = el as HTMLElement
  e.style.overflow = 'hidden'
  const h = e.scrollHeight
  e.animate(
    [{ height: '0px' }, { height: h + 'px' }],
    { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
  ).onfinish = () => { e.style.overflow = ''; done() }
}
function subLeave(el: Element, done: () => void) {
  const e = el as HTMLElement
  e.style.overflow = 'hidden'
  const h = e.scrollHeight
  e.animate(
    [{ height: h + 'px' }, { height: '0px' }],
    { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
  ).onfinish = done
}

// start/end resolved to the physical edge the drawer sits on, slides from and is swiped toward
const rtl = useDocumentRtl()
const physicalSide = computed(() =>
  props.side === 'start' ? (rtl.value ? 'right' : 'left') : props.side === 'end' ? (rtl.value ? 'left' : 'right') : props.side,
)
// The modal panel touches its own edge and the two beside it, never the opposite one
const slots = useSlots();
// A bleeding header takes the top inset itself (insetTop), so the panel leaves it off
const headerBleeds = computed(() => !!props.headerBleed && !!slots.header && physicalSide.value !== 'bottom')
const panelSafeArea = computed(() => {
  const top = headerBleeds.value ? '' : 'pt-(--m3-safe-top) '
  return ({
    left: `pl-(--m3-safe-left) ${top}pb-(--m3-safe-bottom)`,
    right: `pr-(--m3-safe-right) ${top}pb-(--m3-safe-bottom)`,
    top: `${top}pl-(--m3-safe-left) pr-(--m3-safe-right)`,
    bottom: 'pb-(--m3-safe-bottom) pl-(--m3-safe-left) pr-(--m3-safe-right)',
  })[physicalSide.value]
})
const headerInsetTop = computed(() => (headerBleeds.value && props.safeArea ? 'var(--m3-safe-top, 0px)' : '0px'))
const inlineSide = computed(() => physicalSide.value === 'left' || physicalSide.value === 'right' ? physicalSide.value : 'left')
const collapsedRef = computed(() => props.collapsed ?? false)
provide("nd-open-items", openItems);
provide("nd-toggle-item", onChildToggle);
provide("nd-select-item", onChildSelect);
provide("nd-collapsed", collapsedRef);
// Collapsed with labels under the icons (rail look); only the inline variant collapses
const rail = computed(() => !props.modal && collapsedRef.value && !!props.collapsedLabels)
provide("nd-rail", rail);
provide("nd-collapsed-labels", computed(() => !props.modal && !!props.collapsedLabels));
// A collapsed item's tooltip opens beside it, toward the content
const tooltipPlacement = computed<TooltipPlacement>(() => (inlineSide.value === 'right' ? 'left' : 'right'))
provide("nd-tooltip-placement", tooltipPlacement);
provide("nd-fill-selected", computed(() => props.fillSelected));

// A collapsed item's badge sits on its icon: a number as a count, anything else ("New") as a dot
function badgeProps(badge: string | number) {
  const n = typeof badge === 'number' ? badge : badge.trim() === '' ? NaN : Number(badge)
  return Number.isFinite(n) ? { count: n } : { dot: true }
}

defineExpose({ openItems })

useScrollLock(() => props.modal && props.modelValue);
// Modal: focus moves into the drawer on open, Tab stays inside, and closing returns it to the opener
const modalEl = ref<HTMLElement>();
useFocusTrap(() => modalEl.value, () => props.modal && props.modelValue);
// Escape, or a back button, closes the modal drawer (ModalNavigationDrawer's back handler)
useEscapeStack(() => props.modal && props.modelValue, close);
const layer = useModalLayer(() => props.modal && props.modelValue)

// ── Modal: slide in/out + swipe to close ────────────────────────────────────────────────────
// After ModalNavigationDrawer (NavigationDrawer.kt), which is left/right only; top/bottom add a bottom sheet's
// nested scroll (see moveDrag). Opens with DefaultSpatial (0.9 / 700), closes with
// FastEffects (1.0 / 3800); a released swipe settles at the nearer anchor (DrawerPositionalThreshold 50%)
// unless flung faster than DrawerVelocityThreshold (400dp/s), with DefaultSpatial. The scrim's alpha follows
// the panel's offset.
//
// Each spring plays as a Web Animation (see _springAnimation.ts): a rAF loop janked the open on phones. Only the
// drag itself writes styles directly. Offsets are fractions of the panel's size, so opening never reads layout.
const FLING_VELOCITY = 400

let panelEl: HTMLElement | null = null
let scrimEl: HTMLElement | null = null
// 0 = open, `closedDir` (-1 for left/top, 1 for right/bottom) = off-screen, in fractions of the panel's size
let offset = 0
let velocity = 0
let closedDir = -1
let anim: Animation | null = null
let scrimAnim: Animation | null = null
let samples: number[] = []
let settled: (() => void) | null = null

const horizontal = () => physicalSide.value === "left" || physicalSide.value === "right";
const transformAt = (p: number) => (horizontal() ? `translateX(${p * 100}%)` : `translateY(${p * 100}%)`);
const opacityAt = (p: number) => String(Math.min(1, Math.max(0, 1 - p / closedDir)));

function bindModal(root: Element) {
  panelEl = root.querySelector<HTMLElement>(".nd-panel");
  scrimEl = root.querySelector<HTMLElement>(".nd-scrim");
  closedDir = physicalSide.value === "left" || physicalSide.value === "top" ? -1 : 1;
}

function writeModal() {
  if (panelEl) panelEl.style.transform = transformAt(offset);
  if (scrimEl) scrimEl.style.opacity = opacityAt(offset);
}

// Freezes the panel where the running animation has it
function stopAnim() {
  if (!anim) return;
  offset = sampleAt(samples, anim.currentTime);
  writeModal();
  anim.cancel();
  scrimAnim?.cancel();
  anim = scrimAnim = null;
}

function settle() {
  const cb = settled;
  settled = null;
  cb?.();
}

// Without `done`, a pending Transition callback (an enter interrupted by a swipe) is kept for this run
function animateTo(to: number, spring: SpringSpec, done?: () => void) {
  if (done) {
    settled?.();
    settled = done;
  }
  stopAnim();
  const v = velocity;
  velocity = 0;
  const from = offset;
  // The end state goes inline underneath, so nothing jumps when the animation ends
  offset = to;
  writeModal();
  if (prefersReducedMotion() || from === to) return settle();
  samples = sampleSpring(from, to, v, spring, 0.001);
  const a = playSamples(panelEl, samples, (p) => ({ transform: transformAt(p) }));
  if (!a) return settle();
  scrimAnim = playSamples(scrimEl, samples, (p) => ({ opacity: opacityAt(p) }));
  anim = a;
  a.onfinish = () => {
    if (anim !== a) return;
    anim = scrimAnim = null;
    settle();
  };
}

// Top/bottom: wherever the touch-action lets the browser pan along the drawer's swipe, Chrome treats that drag as
// a possible scroll waiting on our touchmove listener and delivers it at 60Hz on a 120Hz phone (measured on a
// device: the panel visibly moved every other frame, while the left/right swipe, crosswise to pan-y, came at
// 120Hz). So the list only allows the scroll that can actually happen: at the edge the drawer closes toward,
// only scrolling away from it (bottom: pan-down, the finger moving up; top: pan-up), elsewhere both ways. Outside
// the list the panel is touch-action: none. Browsers without directional pan values (Safari) keep pan-y.
let listEl: HTMLElement | null = null;

function updateListTouchAction() {
  const list = listEl;
  if (!list || horizontal() || !props.swipeEnabled) return;
  const atEdge = physicalSide.value === "bottom"
    ? list.scrollTop <= 0
    : list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
  const directional = typeof CSS !== "undefined" && !!CSS.supports?.("touch-action", "pan-down");
  list.style.touchAction = atEdge && directional ? (physicalSide.value === "bottom" ? "pan-down" : "pan-up") : "pan-y";
}

// Expanding a section or item changes how far the list scrolls without a scroll event: re-check once it settles
function refreshListTouchAction() {
  setTimeout(updateListTouchAction, 400);
}

function watchList(root: Element | null) {
  listEl?.removeEventListener("scroll", updateListTouchAction);
  listEl = root?.querySelector<HTMLElement>("[data-nd-list]") ?? null;
  if (!listEl) return;
  listEl.addEventListener("scroll", updateListTouchAction, { passive: true });
  // After the first layout, so the open doesn't force one
  requestAnimationFrame(updateListTouchAction);
}

function onModalEnter(el: Element, done: () => void) {
  // Reopened mid-close: the old panel goes now
  settled?.();
  settled = null;
  anim?.cancel();
  scrimAnim?.cancel();
  anim = scrimAnim = null;
  bindModal(el);
  watchList(el);
  offset = closedDir;
  velocity = 0;
  animateTo(0, DEFAULT_SPATIAL, done);
}

function onModalLeave(el: Element, done: () => void) {
  bindModal(el);
  drag = null;
  watchList(null);
  animateTo(closedDir, FAST_EFFECTS, done);
}

onBeforeUnmount(() => {
  anim?.cancel();
  scrimAnim?.cancel();
  anim = scrimAnim = null;
  watchList(null);
  // A cancelled animation never finishes: unmounted while closing (navigating away mid-close), the Transition is
  // told it's done here, or the teleported panel stays in the page
  settle();
});

// Positions below are along the drawer's axis: x for left/right, y for top/bottom.
//
// A left/right drawer's swipe is crosswise to the list's scroll, so pointer events do (touch-action pan-y leaves
// the horizontal axis to us). A top/bottom drawer's swipe runs along it, and touch-action is fixed when the finger
// lands, so a touch there goes through touch events instead, like MPullToRefresh: the first move decides, and from
// that very touchmove on preventDefault() keeps the browser out. Deciding a few pointermoves later (as for mouse)
// let the browser start its own pan or overscroll first, and the two fought: the drag lagged on phones.
let drag: { id: number; touch: boolean; main: number; cross: number; start: number; size: number; active: boolean; list: HTMLElement | null; samples: { t: number; p: number }[] } | null = null;
let suppressClick = false;

function beginDrag(id: number, touch: boolean, x: number, y: number, t: number, target: EventTarget | null) {
  const main = horizontal() ? x : y;
  const list = (target as Element | null)?.closest<HTMLElement>("[data-nd-list]") ?? null;
  drag = { id, touch, main, cross: horizontal() ? y : x, start: 0, size: 1, active: false, list, samples: [{ t, p: main }] };
}

// Returns true when this move started the drag
function moveDrag(x: number, y: number, t: number, panel: HTMLElement): boolean {
  if (!drag) return false;
  const main = horizontal() ? x : y;
  let started = false;
  if (!drag.active) {
    const d = main - drag.main;
    const dc = (horizontal() ? y : x) - drag.cross;
    if (Math.abs(dc) > 8 && Math.abs(dc) > Math.abs(d)) { drag = null; return false; }
    if (Math.abs(d) < (horizontal() ? 8 : drag.touch ? 2 : 4)) return false;
    if (!horizontal()) {
      if (Math.abs(dc) > Math.abs(d)) { drag = null; return false; }
      bindModal(panel.parentElement!);
      // Like a bottom sheet's nested scroll: dragging away from the edge only scrolls, and a drag toward it
      // scrolls the list first, the drawer following once the list can't scroll that way any more
      const list = drag.list;
      const listScrolls = !!list && (d > 0 ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1);
      if (Math.sign(d) !== closedDir || listScrolls) { drag = null; return false; }
    }
    drag.active = true;
    started = true;
    drag.main = main;
    bindModal(panel.parentElement!);
    // Stop a running slide; the finger owns the panel now
    stopAnim();
    velocity = 0;
    drag.start = offset;
    drag.size = (horizontal() ? panel.offsetWidth : panel.offsetHeight) || 1;
  }
  const min = Math.min(0, closedDir);
  const max = Math.max(0, closedDir);
  offset = Math.min(max, Math.max(min, drag.start + (main - drag.main) / drag.size));
  writeModal();
  drag.samples.push({ t, p: main });
  drag.samples = drag.samples.filter((s) => t - s.t < 100);
  return started;
}

function endDrag() {
  if (!drag) return;
  const wasActive = drag.active;
  const first = drag.samples[0]!;
  const lastSample = drag.samples[drag.samples.length - 1]!;
  const dt = (lastSample.t - first.t) / 1000;
  const v = dt > 0 ? (lastSample.p - first.p) / dt : 0;
  const size = drag.size;
  drag = null;
  if (!wasActive) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; });
  const dismiss = Math.abs(v) > FLING_VELOCITY
    ? Math.sign(v) === closedDir
    : Math.abs(offset) > 0.5;
  velocity = v / size;
  if (!dismiss) return animateTo(0, DEFAULT_SPATIAL);
  close();
  // The parent may not close it (no v-model bound): spring back instead of staying mid-swipe
  nextTick(() => {
    if (props.modelValue) animateTo(0, DEFAULT_SPATIAL);
  });
}

function onPanelPointerDown(e: PointerEvent) {
  if (!props.swipeEnabled || e.button !== 0) return;
  if (e.pointerType === "touch" && !horizontal()) return;
  beginDrag(e.pointerId, false, e.clientX, e.clientY, e.timeStamp, e.target);
}

function onPanelPointerMove(e: PointerEvent) {
  if (!drag || drag.touch || e.pointerId !== drag.id) return;
  const panel = e.currentTarget as HTMLElement;
  if (moveDrag(e.clientX, e.clientY, e.timeStamp, panel)) panel.setPointerCapture?.(e.pointerId);
}

function onPanelPointerUp(e: PointerEvent) {
  if (!drag || drag.touch || e.pointerId !== drag.id) return;
  endDrag();
}

function onPanelTouchStart(e: TouchEvent) {
  if (!props.swipeEnabled || horizontal() || e.touches.length !== 1) return;
  const t = e.touches[0]!;
  beginDrag(t.identifier, true, t.clientX, t.clientY, e.timeStamp, e.target);
}

function onPanelTouchMove(e: TouchEvent) {
  if (drag?.touch) {
    const id = drag.id;
    const t = Array.from(e.changedTouches).find((x) => x.identifier === id);
    if (t) moveDrag(t.clientX, t.clientY, e.timeStamp, e.currentTarget as HTMLElement);
  }
  // From the very move that started it (top/bottom), or as belt and braces (left/right): the browser must not
  // scroll or navigate with the swipe
  if (drag?.active && e.cancelable) e.preventDefault();
}

function onPanelTouchEnd(e: TouchEvent) {
  if (!drag?.touch) return;
  const id = drag.id;
  if (Array.from(e.changedTouches).some((x) => x.identifier === id)) endDrag();
}

function onPanelClickCapture(e: MouseEvent) {
  if (!suppressClick) return;
  e.preventDefault();
  e.stopPropagation();
}
</script>

<template>
  <!-- ── Modal variant ──────────────────────────────────────── -->
  <MPortal v-if="modal">
    <Transition :css="false" @enter="onModalEnter" @leave="onModalLeave" appear>
      <div
        v-if="modelValue"
        ref="modalEl"
        role="dialog"
        aria-modal="true"
        :aria-label="locale.navigationMenu"
        class="fixed inset-0 flex" :style="{ zIndex: layer }" @wheel="containWheel"
        :class="[
          (physicalSide === 'right' && !rtl) || (physicalSide === 'left' && rtl) ? 'justify-end' : '',
          physicalSide === 'bottom' ? 'flex-col justify-end' : '',
          physicalSide === 'top' ? 'flex-col' : '',
        ]"
      >
        <!-- will-change: a drag writes their transform/opacity directly, without the layer an animation gets -->
        <div class="nd-scrim absolute inset-0 bg-scrim/32 will-change-[opacity]" @click="close" />

        <nav
          v-bind="$attrs"
          :class="[
            'nd-panel relative flex flex-col bg-surface-container-low shadow-elevation-1 will-change-transform [--m3-content-color:var(--color-on-surface)]',
            physicalSide === 'top' || physicalSide === 'bottom'
              ? 'w-full max-h-[85vh]'
              : 'h-full max-w-[85vw]',
            physicalSide === 'top' || physicalSide === 'bottom' || width ? '' : 'w-[22.5rem]',
            physicalSide === 'right' ? 'rounded-l-lg' : physicalSide === 'left' ? 'rounded-r-lg' : physicalSide === 'bottom' ? 'rounded-t-lg' : '',
            swipeEnabled ? (physicalSide === 'left' || physicalSide === 'right' ? 'touch-pan-y' : 'touch-none') : '',
            safeArea ? panelSafeArea : '',
          ]"
          :style="[colorStyle, physicalSide !== 'top' && physicalSide !== 'bottom' && width ? { width } : {}]"
          @pointerdown="onPanelPointerDown"
          @pointermove="onPanelPointerMove"
          @pointerup="onPanelPointerUp"
          @pointercancel="onPanelPointerUp"
          @touchstart.passive="onPanelTouchStart"
          @touchmove="onPanelTouchMove"
          @touchend="onPanelTouchEnd"
          @touchcancel="onPanelTouchEnd"
          @click.capture="onPanelClickCapture"
        >
          <div v-if="$slots.header" class="shrink-0">
            <slot name="header" :inset-top="headerInsetTop" />
          </div>
          <div v-else-if="title" class="shrink-0 px-5 pt-6 pb-2">
            <h2 class="text-title-small font-medium text-on-surface-variant">
              {{ title }}
            </h2>
          </div>

          <!-- touch-action stops at the nearest scroll container, so this one needs pan-y of its own or a
               finger landing on an item lets the browser take a left/right drawer's swipe (top/bottom: the
               script narrows it, see updateListTouchAction) -->
          <div
            data-nd-list
            class="scrollbar-none flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2"
            :class="swipeEnabled ? 'touch-pan-y overscroll-y-contain' : ''"
          >
            <template v-for="(section, si) in sections" :key="si">
              <div v-if="si > 0" class="my-1 border-t border-outline-variant" />

              <button
                v-if="section.title && section.collapsible"
                type="button"
                class="mt-1 flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-on-surface-variant transition-colors hover:bg-on-surface/8"
                @click="toggleSection(section, si)"
              >
                <MIcon
                  v-if="section.icon"
                  :name="section.icon"
                  :size="24"
                  class="shrink-0"
                />
                <span class="flex-1 text-start text-title-small font-medium">{{
                  section.title
                }}</span>
                <MIcon
                  :name="
                    isSectionOpen(section, si) ? 'expand_less' : 'expand_more'
                  "
                  :size="18"
                  class="shrink-0"
                />
              </button>
              <p
                v-else-if="section.title"
                class="px-4 pt-4 pb-2 text-title-small font-medium text-on-surface-variant"
              >
                {{ section.title }}
              </p>

              <Transition name="nd-section">
                <div
                  v-if="!section.collapsible || isSectionOpen(section, si)"
                  class="nd-section-grid"
                >
                  <div class="nd-section-body">
                    <template v-for="item in section.items" :key="item.value">
                      <!-- NavigationDrawerItem: 56dp min height, 16dp start / 24dp end, 12dp gaps; a state
                           layer in the content color (8% hover, 10% focus and press), selected or not -->
                      <component
                        :is="itemLink(item).tag"
                        v-bind="itemLink(item).attrs"
                        v-state-layer
                        v-ripple="{ disabled: item.disabled }"
                        :aria-current="item.value === selected ? 'page' : undefined"
                        class="relative flex w-full items-center gap-3 rounded-full py-4 text-start transition-colors focus-visible:outline-none"
                        :class="[
                          section.collapsible ? 'ps-8 pe-6' : 'ps-4 pe-6',
                          item.disabled
                            ? 'cursor-not-allowed opacity-[0.38]'
                            : item.value === selected
                              ? 'bg-secondary-container text-on-secondary-container'
                              : 'cursor-pointer text-on-surface-variant',
                        ]"
                        @click="select(item)"
                      >
                        <MIcon v-if="item.icon" v-bind="iconOf(item)" :size="item.iconSize ?? 24" />
                        <span class="flex-1 font-medium" :class="item.labelClass ?? 'text-label-large'">{{
                          item.label
                        }}</span>
                        <MIcon
                          v-if="item.children?.length"
                          :name="
                            isItemOpen(item) ? 'expand_less' : 'expand_more'
                          "
                          :size="18"
                          class="shrink-0 text-on-surface-variant"
                        />
                        <span
                          v-else-if="item.badge != null"
                          class="text-label-large"
                          :class="item.value === selected && !item.disabled ? '' : 'text-on-surface-variant'"
                        >
                          {{ item.badge }}
                        </span>
                      </component>
                      <Transition
                        name="nd-sub"
                        :css="false"
                        @enter="subEnter"
                        @leave="subLeave"
                      >
                        <div
                          v-if="item.children?.length && isItemOpen(item)"
                        >
                          <MDrawerItemList
                            :items="item.children"
                            :selected="selected"
                          />
                        </div>
                      </Transition>
                    </template>
                  </div>
                </div>
              </Transition>
            </template>
            <slot />
          </div>
          <div v-if="$slots.footer" class="shrink-0">
            <slot name="footer" />
          </div>
        </nav>
      </div>
    </Transition>
  </MPortal>

  <!-- ── Standard (inline) variant ──────────────────────────── -->
  <template v-else>
    <!-- Closed, it's 0 wide but still in the page: inert keeps its items out of Tab order and the a11y tree, as
         Compose doesn't place a closed drawer -->
    <nav
      :aria-label="locale.navigationMenu"
      v-bind="$attrs"
      :inert="!modelValue"
      :data-side="inlineSide"
      class="nd-inline flex h-full shrink-0 flex-col bg-surface [--m3-content-color:var(--color-on-surface)]"
      :class="[
        rail ? 'nd-rail' : '',
        collapsedLabels ? 'nd-labels' : '',
        !modelValue
          ? 'nd-hidden w-0'
          : collapsed
            ? 'nd-collapsed w-[72px]'
            : width ? '' : 'w-[22.5rem]',
      ]"
      :style="[colorStyle, { width: modelValue && !collapsed && width ? width : undefined, '--nd-width': width ?? '22.5rem' }]"
    >
      <div v-if="$slots.toggle" class="nd-toggle shrink-0 border-b border-outline-variant">
        <div class="nd-toggle-inner">
          <slot name="toggle" />
        </div>
      </div>
      <div v-if="$slots.header" class="shrink-0">
        <slot name="header" inset-top="0px" />
      </div>
      <div v-else-if="title" class="nd-collapse-h shrink-0 overflow-hidden">
        <div class="px-5 pt-6 pb-2">
          <h2
            class="whitespace-nowrap text-title-small font-medium text-on-surface-variant"
          >
            {{ title }}
          </h2>
        </div>
      </div>

      <div
        class="scrollbar-none flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden py-2"
        :class="rail ? 'px-2' : 'px-3'"
      >
        <template v-for="(section, si) in sections" :key="si">
          <div v-if="si > 0" class="my-1 border-t border-outline-variant" />

          <!-- Collapsible section header -->
          <button
            v-if="section.title && section.collapsible"
            type="button"
            class="mt-1 flex w-full shrink-0 cursor-pointer items-center gap-3 overflow-hidden whitespace-nowrap rounded-xl py-2.5 text-on-surface-variant hover:bg-on-surface/8"
            :class="rail ? 'px-4' : 'px-3'"
            v-tooltip="{ text: section.title, disabled: !collapsed || rail, placement: tooltipPlacement }"
            @click="toggleSection(section, si)"
          >
            <MIcon
              v-if="section.icon"
              :name="section.icon"
              :size="24"
              class="shrink-0"
            />
            <span
              class="nd-label min-w-0 flex-1 text-start text-title-small font-medium"
              >{{ section.title }}</span
            >
            <MIcon
              :name="isSectionOpen(section, si) ? 'expand_less' : 'expand_more'"
              :size="18"
              class="nd-label shrink-0"
            />
          </button>

          <!-- Static section title -->
          <div v-else-if="section.title" class="nd-collapse-h shrink-0 overflow-hidden">
            <p
              class="whitespace-nowrap px-4 pt-4 pb-2 text-title-small font-medium text-on-surface-variant"
            >
              {{ section.title }}
            </p>
          </div>

          <Transition name="nd-section">
            <div
              v-if="!section.collapsible || isSectionOpen(section, si)"
              class="nd-section-grid"
            >
              <div class="nd-section-body">
                <template v-for="item in section.items" :key="item.value">
                  <component
                    :is="itemLink(item).tag"
                    v-bind="itemLink(item).attrs"
                    v-state-layer="!rail"
                    v-ripple="{ disabled: item.disabled, layer: rail ? railPill : undefined }"
                    :aria-current="item.value === selected ? 'page' : undefined"
                    v-tooltip="{ text: item.label, disabled: !collapsed || rail, placement: tooltipPlacement }"
                    class="relative flex w-full shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap text-start focus-visible:outline-none"
                    :class="[
                      // Rail look: 56px tall, the icon in a 56×32 pill at the top and the label under it, the
                      // icon at the same x as expanded (8 + 16 = 12 + 12) so collapsing never moves it sideways
                      // Expanded: 24dp end padding (NavigationDrawerItem); the start stays 12 so the icon sits where
                      // the collapsed 72px drawer centers it
                      // (the padding follows --nd-open, one transition on the drawer instead of one per item)
                      rail ? 'px-4 pt-2 pb-6' : ['rounded-full py-4', section.collapsible ? 'nd-pad-nested' : 'nd-pad'],
                      item.disabled
                        ? 'cursor-not-allowed opacity-[0.38]'
                        : item.value === selected
                          ? rail ? 'text-on-secondary-container' : 'bg-secondary-container text-on-secondary-container'
                          : rail ? 'group cursor-pointer text-on-surface-variant' : 'cursor-pointer text-on-surface-variant',
                    ]"
                    @click="select(item)"
                  >
                    <span
                      v-if="rail"
                      aria-hidden="true"
                      data-nd-pill
                      class="pointer-events-none absolute start-0 top-1 h-8 w-14 rounded-full transition-colors"
                      :class="item.value === selected && !item.disabled ? 'bg-secondary-container' : 'group-hover:bg-on-surface/8'"
                    />
                    <MBadge
                      v-if="collapsed && item.icon && item.badge != null"
                      v-bind="badgeProps(item.badge)"
                      class="shrink-0"
                    >
                      <MIcon v-bind="iconOf(item)" :size="item.iconSize ?? 24" />
                    </MBadge>
                    <MIcon
                      v-else-if="item.icon"
                      v-bind="iconOf(item)"
                      :size="item.iconSize ?? 24"
                      class="relative shrink-0"
                    />
                    <span
                      class="nd-label min-w-0 flex-1 font-medium"
                      :class="item.labelClass ?? 'text-label-large'"
                      >{{ item.label }}</span
                    >
                    <MIcon
                      v-if="item.children?.length"
                      :name="isItemOpen(item) ? 'expand_less' : 'expand_more'"
                      :size="18"
                      class="nd-label shrink-0 text-on-surface-variant"
                    />
                    <span
                      v-else-if="item.badge != null"
                      class="nd-label text-label-large"
                      :class="item.value === selected && !item.disabled ? '' : 'text-on-surface-variant'"
                    >
                      {{ item.badge }}
                    </span>
                    <span
                      v-if="collapsedLabels"
                      class="nd-rail-label pointer-events-none absolute start-0 top-10 w-14 truncate text-center text-label-medium font-medium"
                      :class="item.value === selected ? 'text-secondary' : 'text-on-surface-variant'"
                    >{{ item.label }}</span>
                  </component>
                  <div v-if="item.children?.length && isItemOpen(item)" class="nd-children-divider" />
                  <Transition
                    :css="false"
                    @enter="subEnter"
                    @leave="subLeave"
                  >
                    <div
                      v-if="item.children?.length && isItemOpen(item)"
                    >
                      <MDrawerItemList
                        :items="item.children"
                        :selected="selected"
                      />
                    </div>
                  </Transition>
                  <div v-if="item.children?.length && isItemOpen(item)" class="nd-children-divider" />
                </template>
              </div>
            </div>
          </Transition>
        </template>
        <slot />
      </div>
      <div v-if="$slots.footer" class="shrink-0">
        <slot name="footer" />
      </div>
    </nav>
  </template>
</template>

<style scoped>
/* ── Section collapse animation ────────────────────────── */
.nd-section-grid {
  display: grid;
  grid-template-rows: 1fr;
}
.nd-section-body {
  min-height: 0;
  overflow: hidden;
}

.nd-section-enter-active {
  transition: grid-template-rows 350ms cubic-bezier(0.2, 0, 0, 1);
}
.nd-section-enter-active > .nd-section-body {
  transition: opacity 250ms 80ms cubic-bezier(0.2, 0, 0, 1);
}
.nd-section-enter-from {
  grid-template-rows: 0fr;
}
.nd-section-enter-from > .nd-section-body {
  opacity: 0;
}

.nd-section-leave-active {
  transition: grid-template-rows 280ms cubic-bezier(0.4, 0, 1, 1);
}
.nd-section-leave-active > .nd-section-body {
  transition: opacity 150ms cubic-bezier(0.4, 0, 1, 1);
}
.nd-section-leave-to {
  grid-template-rows: 0fr;
}
.nd-section-leave-to > .nd-section-body {
  opacity: 0;
}

/* ── Inline sidebar width transition ───────────────────── */
/* Collapsing animates the labels' opacity and the items' padding through inherited custom properties, each with one
   transition on the drawer: a transition per item (155 labels + 226 paddings in the docs' sidebar) made every frame
   take 25-70ms in Chrome. Outside an inline drawer they keep their initial values (expanded). */
@property --nd-open {
  syntax: '<number>';
  inherits: true;
  initial-value: 1;
}
@property --nd-label {
  syntax: '<number>';
  inherits: true;
  initial-value: 1;
}
@property --nd-rail {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}
.nd-inline {
  transition:
    width 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-open 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-label 200ms 80ms cubic-bezier(0.2, 0, 0, 1),
    --nd-rail 100ms cubic-bezier(0.2, 0, 0, 1);
  overflow: hidden;
}
/* Collapse-to-icons: fade out labels before width squishes them */
.nd-inline.nd-collapsed {
  --nd-open: 0;
  --nd-label: 0;
  transition:
    width 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-open 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-label 100ms cubic-bezier(0.2, 0, 0, 1),
    --nd-rail 100ms cubic-bezier(0.2, 0, 0, 1);
}
/* Labels under the icons (collapsedLabels): fade in once the width has mostly shrunk, out at once */
.nd-inline.nd-rail {
  --nd-rail: 1;
  transition:
    width 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-open 300ms cubic-bezier(0.2, 0, 0, 1),
    --nd-label 100ms cubic-bezier(0.2, 0, 0, 1),
    --nd-rail 200ms 150ms cubic-bezier(0.2, 0, 0, 1);
}
.nd-label,
:deep(.nd-label) {
  opacity: var(--nd-label);
}
.nd-rail-label,
:deep(.nd-rail-label) {
  opacity: var(--nd-rail);
}
/* Top-level items: 12dp start (32 in a collapsible section) and 24dp end expanded, 12 both collapsed */
.nd-pad {
  padding-inline: 12px calc(12px + 12px * var(--nd-open));
}
.nd-pad-nested {
  padding-inline: calc(12px + 20px * var(--nd-open)) calc(12px + 12px * var(--nd-open));
}

/* Freeze layout so content clips like a curtain during open/close */
.nd-inline > * {
  min-width: var(--nd-width, 22.5rem);
}
/* Collapse-to-icons: let children adapt to 72px width */
.nd-inline.nd-collapsed > * {
  min-width: 0;
}

/* Toggle slot: icon stays anchored while border spans full width */
.nd-toggle {
  display: flex;
  align-items: center;
}
.nd-toggle-inner {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 64px;
  flex-shrink: 0;
}

/* Elements that should collapse to 0 height when sidebar is collapsed */
.nd-inline .nd-collapse-h {
  max-height: 80px;
  transition: max-height 300ms cubic-bezier(0.2, 0, 0, 1);
}
.nd-inline.nd-collapsed .nd-collapse-h {
  max-height: 0;
}

.nd-inline.nd-labels .nd-section-body > *,
.nd-inline.nd-labels :deep(.nd-section-body) > * {
  /* Only a drawer that can become a rail animates each item's padding (the rail look changes it every side) */
  transition: padding 300ms cubic-bezier(0.2, 0, 0, 1);
}

/* Dividers between children groups — only visible in collapsed mode */
.nd-children-divider {
  height: 0;
  margin: 0 0.75rem;
  border-top: 1px solid transparent;
  transition: border-color 100ms, margin 100ms;
}
.nd-inline.nd-collapsed .nd-children-divider {
  border-top-color: var(--color-outline-variant);
  margin: 0.25rem 0.75rem;
  transition: border-color 200ms 300ms, margin 200ms 300ms;
}

</style>

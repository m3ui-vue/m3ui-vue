<script lang="ts">
/** A panel of `MDockLayout`: what its tab shows. Its content is the slot named after its id (or the default slot) */
export interface DockPanel {
  id: string
  title: string
  /** Material Symbol on its tab */
  icon?: string
  /** The icon's color (a CSS color) */
  iconColor?: string
  /** Unsaved changes: a dot on its tab */
  dirty?: boolean
  /** Can be closed (default true) */
  closable?: boolean
}
</script>

<script setup lang="ts">
/**
 * An IDE-style workspace of dockable panels: the area is split side by side or one above the other (any depth, each
 * divider draggable, MSplitter), and each part is a group of tabbed panels (MEditorTabs). Drag a tab out of its row and
 * drop it on a group's left, right, top or bottom half to split that group, on its middle to join its tabs, or along
 * an edge of the whole layout; a preview shows where it lands, springing between targets. Tabs reorder within a row,
 * close (with `beforeClose` to ask first), and a group maximizes from its button, a double click on its row or a tab's
 * menu (which also splits right / down without dragging). The whole layout is a JSON tree (v-model, see
 * `DockNode`): save it and give it back to restore the workspace; `dockMovePanel()` and the other exported functions
 * change it from code. Narrower than `compactWidth`, every panel goes into one tab row. Not an M3 component.
 *
 * Panels moved to another group are mounted again there; switching tabs within a group keeps their state.
 *
 * @slot default A panel's content when there's no slot named after its id: `{ panel }`
 * @slot empty Shown when the layout has no panels
 * @event update:modelValue The layout changed (a drop, a divider moved, a tab reordered, opened or closed) — powers v-model
 * @event close A panel was closed (after `beforeClose` agreed): its id
 * @event dock A panel was docked by dragging or a menu: `{ panel, target, zone }` (`target` null for the layout's edge)
 * @event update:maximized The maximized group changed (its id, or null) — powers v-model:maximized
 */
import { computed, onBeforeUnmount, onMounted, provide, ref, useSlots, watch, type Component } from 'vue'
import MIcon from './MIcon.vue'
import MDockNode from './_MDockNode.vue'
import MEditorTabs from './MEditorTabs.vue'
import type { EditorTab } from './MEditorTabs.vue'
import { DOCK_CONTEXT, type DockContext } from './_dockContext'
import { useLocale } from '../composables/useLocale'
import { useSpring, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { useEscapeStack } from '../composables/_useEscapeStack'
import {
  dockFindPanel, dockGroups, dockMovePanel, dockPanelIds, dockRemovePanel, dockSetActive, dockSetPanels, dockSetRatio,
  type DockNode, type DockZone,
} from '../composables/dockLayout'

const props = withDefaults(
  defineProps<{
    /** The layout tree (v-model); null for an empty workspace */
    modelValue: DockNode | null
    /** Every panel that can appear in the layout */
    panels: DockPanel[]
    /** Tabs can be reordered and dragged to dock elsewhere */
    reorderable?: boolean
    /** Called before a panel closes; return false (or a promise of false) to keep it open */
    beforeClose?: (panel: DockPanel) => boolean | Promise<boolean>
    /** The maximized group's id (v-model:maximized) */
    maximized?: string | null
    /** Narrower than this (px), every panel goes into one tab row */
    compactWidth?: number
    /** Smallest share of a split, in percent */
    minRatio?: number
  }>(),
  { reorderable: true, maximized: null, compactWidth: 600, minRatio: 10 },
)

const emit = defineEmits<{
  'update:modelValue': [layout: DockNode | null]
  'update:maximized': [groupId: string | null]
  close: [panelId: string]
  dock: [move: { panel: string; target: string | null; zone: DockZone }]
}>()

const slots = useSlots() as Record<string, ((p: { panel: DockPanel }) => unknown) | undefined>
const locale = useLocale()

const panelMap = computed(() => new Map(props.panels.map((p) => [p.id, p])))
const panelOf = (id: string): DockPanel => panelMap.value.get(id) ?? { id, title: id }
function tabOf(id: string): EditorTab {
  const p = panelOf(id)
  return { id: p.id, label: p.title, icon: p.icon, iconColor: p.iconColor, dirty: p.dirty, closable: p.closable ?? true }
}

// One component per panel, cached, so a tab switch doesn't re-create its vnode function
const renderers = new Map<string, Component>()
function renderPanel(id: string): Component {
  let r = renderers.get(id)
  if (!r) {
    r = () => {
      const panel = panelOf(id)
      const slot = slots[id] ?? slots.default
      return slot ? (slot({ panel }) as never) : null
    }
    renderers.set(id, r)
  }
  return r
}

function update(next: DockNode | null) {
  emit('update:modelValue', next)
}

// ---- Maximize ----

const maxGroup = ref<string | null>(props.maximized)
watch(() => props.maximized, (v) => { maxGroup.value = v })
function setMaximized(id: string | null) {
  maxGroup.value = id
  emit('update:maximized', id)
}
const maximizedNode = computed(() => (maxGroup.value ? dockGroups(props.modelValue).find((g) => g.id === maxGroup.value) ?? null : null))
watch(maximizedNode, (n) => { if (!n && maxGroup.value) setMaximized(null) })
useEscapeStack(() => !!maximizedNode.value && !dragging.value, () => setMaximized(null))

// ---- Closing ----

async function close(panelId: string) {
  const panel = panelOf(panelId)
  if (props.beforeClose && !(await props.beforeClose(panel))) return
  update(dockRemovePanel(props.modelValue, panelId))
  emit('close', panelId)
}

function move(panelId: string, target: string | null, zone: DockZone) {
  if (!props.modelValue) return
  const next = dockMovePanel(props.modelValue, panelId, target, zone)
  if (next === props.modelValue) return
  update(next)
  emit('dock', { panel: panelId, target, zone })
}

// ---- Drag to dock ----

const rootEl = ref<HTMLElement | null>(null)
const previewEl = ref<HTMLElement | null>(null)
const dragging = ref<{ panel: string; from: string } | null>(null)
const ghost = ref({ x: 0, y: 0 })
const hit = ref<{ target: string | null; zone: DockZone } | null>(null)
// The preview box relative to the root, springing between targets
const box = ref({ x: 0, y: 0, w: 0, h: 0 })
const ROOT_EDGE = 28

const spring = useSpring(
  () => [box.value.x, box.value.y, box.value.w, box.value.h],
  ([x, y, w, hh]) => {
    const el = previewEl.value
    if (!el) return
    el.style.transform = `translate(${x}px, ${y}px)`
    el.style.width = `${Math.max(0, w!)}px`
    el.style.height = `${Math.max(0, hh!)}px`
  },
  DEFAULT_SPATIAL,
)

function zoneBox(r: { x: number; y: number; w: number; h: number }, zone: DockZone, share = 0.5) {
  switch (zone) {
    case 'left': return { ...r, w: r.w * share }
    case 'right': return { ...r, x: r.x + r.w * (1 - share), w: r.w * share }
    case 'top': return { ...r, h: r.h * share }
    case 'bottom': return { ...r, y: r.y + r.h * (1 - share), h: r.h * share }
    default: return r
  }
}

function hitTest(x: number, y: number) {
  const root = rootEl.value
  if (!root) return null
  const rr = root.getBoundingClientRect()
  if (x < rr.left || x > rr.right || y < rr.top || y > rr.bottom) return null
  const local = { x: 0, y: 0, w: rr.width, h: rr.height }
  // Along an edge of the whole layout
  const edges: [DockZone, number][] = [['left', x - rr.left], ['right', rr.right - x], ['top', y - rr.top], ['bottom', rr.bottom - y]]
  const nearest = edges.reduce((a, b) => (b[1] < a[1] ? b : a))
  if (nearest[1] < ROOT_EDGE && dockGroups(props.modelValue).length > 1) {
    return { target: null, zone: nearest[0], box: zoneBox(local, nearest[0], 0.3) }
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-dock-group]')) {
    const r = el.getBoundingClientRect()
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
    const fx = (x - r.left) / r.width
    const fy = (y - r.top) / r.height
    const sides: [DockZone, number][] = [['left', fx], ['right', 1 - fx], ['top', fy], ['bottom', 1 - fy]]
    const side = sides.reduce((a, b) => (b[1] < a[1] ? b : a))
    const zone: DockZone = side[1] > 0.28 ? 'center' : side[0]
    const g = { x: r.left - rr.left, y: r.top - rr.top, w: r.width, h: r.height }
    return { target: el.dataset.dockGroup!, zone, box: zoneBox(g, zone) }
  }
  return null
}

function startDrag(groupId: string, drag: { tab: EditorTab; x: number; y: number }) {
  if (!props.reorderable || maximizedNode.value) return
  dragging.value = { panel: String(drag.tab.id), from: groupId }
  ghost.value = { x: drag.x, y: drag.y }
  hit.value = null
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragUp)
  window.addEventListener('pointercancel', cancelDrag)
  window.addEventListener('keydown', onDragKey, true)
  document.body.style.userSelect = 'none'
  onDragMove({ clientX: drag.x, clientY: drag.y } as PointerEvent)
}

function onDragMove(e: PointerEvent) {
  ghost.value = { x: e.clientX, y: e.clientY }
  const t = hitTest(e.clientX, e.clientY)
  const wasShown = !!hit.value
  hit.value = t ? { target: t.target, zone: t.zone } : null
  if (t) {
    box.value = t.box
    // The first target: appear there, then spring between the next ones
    if (!wasShown) spring.snap()
  }
}

function endDrag() {
  dragging.value = null
  hit.value = null
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragUp)
  window.removeEventListener('pointercancel', cancelDrag)
  window.removeEventListener('keydown', onDragKey, true)
  document.body.style.userSelect = ''
}
function onDragUp(e: PointerEvent) {
  const d = dragging.value
  const t = hitTest(e.clientX, e.clientY)
  endDrag()
  if (d && t) move(d.panel, t.target, t.zone)
}
function cancelDrag() { endDrag() }
function onDragKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  endDrag()
}
onBeforeUnmount(endDrag)

// ---- Compact (one tab row for everything) ----

const width = ref(0)
let ro: ResizeObserver | undefined
onMounted(() => {
  width.value = rootEl.value?.clientWidth ?? 0
  if (typeof ResizeObserver !== 'undefined' && rootEl.value) {
    ro = new ResizeObserver(() => { width.value = rootEl.value?.clientWidth ?? 0 })
    ro.observe(rootEl.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())
const compact = computed(() => width.value > 0 && width.value < props.compactWidth)
const allPanels = computed(() => dockPanelIds(props.modelValue))
const compactActive = ref<string | null>(null)
const compactShown = computed(() => {
  const ids = allPanels.value
  if (compactActive.value && ids.includes(compactActive.value)) return compactActive.value
  const g = dockGroups(props.modelValue)[0]
  return g ? g.active ?? g.panels[0]! : null
})

// ---- Context for the tree ----

const ctx: DockContext = {
  locale,
  tabOf,
  renderPanel,
  activate: (groupId, panelId) => { if (props.modelValue) update(dockSetActive(props.modelValue, groupId, panelId)) },
  reorderGroup: (groupId, tabs) => { if (props.modelValue) update(dockSetPanels(props.modelValue, groupId, tabs.map((t) => String(t.id)))) },
  close: (panelId) => { void close(panelId) },
  setRatio: (path, ratio) => { if (props.modelValue) update(dockSetRatio(props.modelValue, path, Math.round(ratio * 10) / 10)) },
  startDrag,
  tabActions: (groupId, panelId) => {
    const group = dockFindPanel(props.modelValue, panelId)
    const alone = !group || group.panels.length < 2
    return [
      { label: locale.dockSplitRight, icon: 'vertical_split', disabled: alone, onSelect: () => move(panelId, groupId, 'right') },
      { label: locale.dockSplitDown, icon: 'horizontal_split', disabled: alone, onSelect: () => move(panelId, groupId, 'bottom') },
      maxGroup.value === groupId
        ? { label: locale.dockRestore, icon: 'close_fullscreen', onSelect: () => setMaximized(null) }
        : { label: locale.dockMaximize, icon: 'open_in_full', onSelect: () => setMaximized(groupId) },
    ]
  },
  toggleMaximize: (groupId) => setMaximized(maxGroup.value === groupId ? null : groupId),
  maximized: () => maxGroup.value,
  reorderable: () => props.reorderable,
  minRatio: () => props.minRatio,
}
provide(DOCK_CONTEXT, ctx)

const ghostPanel = computed(() => (dragging.value ? panelOf(dragging.value.panel) : null))
</script>

<template>
  <div ref="rootEl" class="m3-dock-layout relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface-container text-on-surface">
    <div v-if="!modelValue" class="flex flex-1 items-center justify-center p-6 text-on-surface-variant">
      <slot name="empty">
        <div class="flex flex-col items-center gap-2">
          <MIcon name="dashboard_customize" :size="32" class="opacity-40" />
          <p class="text-body-medium">{{ locale.dockEmpty }}</p>
        </div>
      </slot>
    </div>
    <div v-else-if="compact" class="flex min-h-0 flex-1 flex-col bg-surface" data-dock-compact>
      <MEditorTabs
        :tabs="allPanels.map(tabOf)"
        :model-value="compactShown"
        :reorderable="false"
        class="shrink-0"
        @update:model-value="compactActive = String($event)"
        @close="close(String($event.id))"
      />
      <div class="relative min-h-0 flex-1">
        <div
          v-for="id in allPanels"
          v-show="id === compactShown"
          :key="id"
          class="absolute inset-0 overflow-auto"
          role="tabpanel"
          :data-dock-panel="id"
        >
          <component :is="renderPanel(id)" />
        </div>
      </div>
    </div>
    <MDockNode v-else-if="maximizedNode" :node="maximizedNode" :path="[]" class="flex-1" data-dock-maximized />
    <MDockNode v-else :node="modelValue" :path="[]" class="min-h-0 flex-1" />

    <!-- Where the dragged tab will land -->
    <div
      v-show="dragging && hit"
      ref="previewEl"
      class="pointer-events-none absolute left-0 top-0 z-20 rounded-md border-2 border-primary bg-primary/12"
      aria-hidden="true"
      data-dock-preview
      :data-zone="hit?.zone"
    />
    <div
      v-if="ghostPanel"
      class="pointer-events-none fixed left-0 top-0 z-[600] flex h-8 items-center gap-1.5 rounded-full bg-secondary-container ps-2.5 pe-3.5 text-label-large text-on-secondary-container shadow-elevation-3"
      :style="{ transform: `translate(${ghost.x + 12}px, ${ghost.y + 12}px)` }"
      aria-hidden="true"
      data-dock-ghost
    >
      <MIcon v-if="ghostPanel.icon" :name="ghostPanel.icon" :size="18" />
      {{ ghostPanel.title }}
    </div>
  </div>
</template>

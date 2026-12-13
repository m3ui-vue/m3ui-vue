<script lang="ts">
/** A tab of `MEditorTabs`: an open file, document or view */
export interface EditorTab {
  id: string | number
  label: string
  /** Material Symbol before the label */
  icon?: string
  /** The icon's color (a CSS color, e.g. `var(--color-tertiary)`) */
  iconColor?: string
  /** Unsaved changes: a dot that turns into the close button on hover */
  dirty?: boolean
  /** Pinned: kept at the start, compact, without a close button */
  pinned?: boolean
  /** Can be closed (default: the component's `closable`) */
  closable?: boolean
  /** A preview tab (opened by a single click, replaced by the next one): its label is in italics */
  preview?: boolean
  /** Tooltip (e.g. the full path); default the label */
  title?: string
  [key: string]: unknown
}
</script>

<script setup lang="ts">
/**
 * Tabs for an editor or IDE: one per open file, with a dot for unsaved changes that turns into the close button on
 * hover, pinned tabs kept compact at the start, drag to reorder (a long press first on touch; pinned tabs stay among
 * pinned ones), middle-click to close, a context menu (close, close others, close to the right, close saved, pin) and a
 * ⋮ menu listing every tab when they overflow the row, which scrolls sideways (the wheel scrolls it too) and keeps the
 * active tab in view. With `detachable`, dragging a tab out of the row emits `tabDragOut` (MDockLayout docks it
 * elsewhere). Closing only emits `close`: remove the tab yourself (ask to save first if it's dirty). Not an M3
 * component.
 *
 * Keyboard: the row is a tablist; ←/→, Home/End move between tabs, Enter or Space opens one, Delete closes it,
 * Ctrl+Shift+←/→ moves it; Ctrl+Tab / Ctrl+Shift+Tab and Ctrl+Page Down/Up cycle the active tab from anywhere inside
 * the component (browsers keep Ctrl+Tab for themselves, desktop shells like Electron don't; the exposed `next()` and
 * `prev()` let you bind your own keys).
 *
 * @slot tab A tab's content instead of its icon and label: `{ tab, active }`
 * @slot actions Extra buttons at the end of the row, before the ⋮ menu
 * @event update:modelValue A tab was opened — powers v-model
 * @event update:tabs The tabs in a new order, or with `pinned` toggled — powers v-model:tabs
 * @event close A tab asked to close (its button, middle click, Delete, a menu): remove it from `tabs`
 * @event add The add button was pressed (with `addable`)
 * @event reorder A tab was moved: `{ from, to }`
 * @event tabDragOut With `detachable`: a tab was dragged out of the row, `{ tab, x, y }`; the pointer is still down
 */
import { computed, nextTick, onUpdated, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MMenu from './MMenu.vue'
import MContextMenu from './MContextMenu.vue'
import type { MenuItemData } from '../composables/_menuItemData'
import { useReorder } from '../composables/_useReorder'
import { formatMessage, useLocale } from '../composables/useLocale'
import { logicalKey } from '../composables/_rtl'

const props = withDefaults(
  defineProps<{
    /** The open tabs */
    tabs: EditorTab[]
    /** The active tab's id (v-model) */
    modelValue?: string | number | null
    /** Drag (or Ctrl+Shift+arrows) to reorder; bind v-model:tabs */
    reorderable?: boolean
    /** Tabs have a close button (a tab's own `closable` wins) */
    closable?: boolean
    /** An add button after the tabs (emits `add`) */
    addable?: boolean
    /** The ⋮ menu at the end listing every tab, with close all / close saved */
    menu?: boolean
    /** The right-click menu on a tab */
    contextMenu?: boolean
    /** Dragging a tab out of the row emits `tabDragOut` instead of reordering */
    detachable?: boolean
    /** How far outside the row (px) a dragged tab counts as dragged out */
    detachDistance?: number
    /** Extra entries at the end of a tab's context menu (MDockLayout adds split and maximize) */
    tabActions?: (tab: EditorTab) => MenuItemData[]
    /** Accessible name of the tablist */
    label?: string
  }>(),
  {
    modelValue: null,
    reorderable: true,
    closable: true,
    addable: false,
    menu: true,
    contextMenu: true,
    detachable: false,
    detachDistance: 24,
  },
)

const emit = defineEmits<{
  'update:modelValue': [id: string | number]
  'update:tabs': [tabs: EditorTab[]]
  close: [tab: EditorTab]
  add: []
  reorder: [move: { from: number; to: number }]
  tabDragOut: [drag: { tab: EditorTab; x: number; y: number }]
}>()

defineSlots<{
  tab?: (props: { tab: EditorTab; active: boolean }) => unknown
  actions?: () => unknown
}>()

const locale = useLocale()
const uid = useId()

const rootEl = ref<HTMLElement | null>(null)
const rowEl = ref<HTMLElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const tabEls = new Map<string | number, HTMLElement>()

const pinnedCount = computed(() => props.tabs.filter((t) => t.pinned).length)
const activeIndex = computed(() => props.tabs.findIndex((t) => t.id === props.modelValue))
const canClose = (t: EditorTab) => !t.pinned && (t.closable ?? props.closable)

function open(t: EditorTab) {
  if (t.id !== props.modelValue) emit('update:modelValue', t.id)
}
function close(t: EditorTab) {
  if (t.closable ?? props.closable) emit('close', t)
}

/** Opens the next tab (wrapping) */
function next() { cycle(1) }
/** Opens the previous tab (wrapping) */
function prev() { cycle(-1) }
function cycle(step: number) {
  const n = props.tabs.length
  if (!n) return
  const i = activeIndex.value < 0 ? 0 : (activeIndex.value + step + n) % n
  open(props.tabs[i]!)
  focusIndex.value = i
  nextTick(() => tabEls.get(props.tabs[i]!.id)?.focus({ preventScroll: true }))
}

// ---- Reordering (MDragDropList / MTabs' engine) ----

function clampTo(from: number, to: number) {
  const t = props.tabs[from]
  if (!t) return from
  return t.pinned ? Math.min(to, pinnedCount.value - 1) : Math.max(to, pinnedCount.value)
}
function moveTab(from: number, to: number) {
  to = clampTo(from, to)
  if (to === from) return
  const nextTabs = [...props.tabs]
  nextTabs.splice(to, 0, nextTabs.splice(from, 1)[0]!)
  emit('update:tabs', nextTabs)
  emit('reorder', { from, to })
}

const reorder = useReorder<EditorTab>({
  items: () => props.tabs,
  keyOf: (t) => t.id,
  axis: 'x',
  root: listEl,
  enabled: () => props.reorderable || props.detachable,
  flip: () => true,
  scrollEl: () => rowEl.value,
  commit: moveTab,
  onDragMove: (id, x, y) => {
    if (!props.detachable || !listEl.value) return
    const r = listEl.value.getBoundingClientRect()
    const d = props.detachDistance
    if (y >= r.top - d && y <= r.bottom + d) return
    const tab = props.tabs.find((t) => t.id === id)
    reorder.cancelDrag()
    if (tab) emit('tabDragOut', { tab, x, y })
  },
})

// ---- Focus (roving tabindex) and keys ----

const focusIndex = ref<number | null>(null)
const tabStop = computed(() => {
  const f = focusIndex.value
  if (f !== null && props.tabs[f]) return f
  return activeIndex.value >= 0 ? activeIndex.value : 0
})
watch(() => props.modelValue, () => { focusIndex.value = null })

let refocusId: string | number | null = null
onUpdated(() => {
  if (refocusId === null) return
  const id = refocusId
  refocusId = null
  const i = props.tabs.findIndex((t) => t.id === id)
  if (i >= 0) {
    focusIndex.value = i
    tabEls.get(id)?.focus({ preventScroll: true })
  }
})

function onListKeydown(e: KeyboardEvent) {
  const i = props.tabs.findIndex((t) => tabEls.get(t.id) === e.target)
  if (i < 0) return
  const key = logicalKey(e, listEl.value)
  const tab = props.tabs[i]!
  if (e.shiftKey && (e.ctrlKey || e.metaKey) && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
    e.preventDefault()
    if (!props.reorderable) return
    const to = key === 'ArrowLeft' ? i - 1 : key === 'ArrowRight' ? i + 1 : key === 'Home' ? 0 : props.tabs.length - 1
    if (to < 0 || to >= props.tabs.length) return
    refocusId = tab.id
    moveTab(i, to)
    reorder.say(locale.reorderMoved, clampTo(i, to))
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  let n: number | null = null
  switch (key) {
    case 'ArrowRight': n = (i + 1) % props.tabs.length; break
    case 'ArrowLeft': n = (i - 1 + props.tabs.length) % props.tabs.length; break
    case 'Home': n = 0; break
    case 'End': n = props.tabs.length - 1; break
    case 'Enter':
    case ' ':
      e.preventDefault()
      open(tab)
      return
    case 'Delete':
      e.preventDefault()
      close(tab)
      return
  }
  if (n === null) return
  e.preventDefault()
  focusIndex.value = n
  tabEls.get(props.tabs[n]!.id)?.focus()
}

function onRootKeydown(e: KeyboardEvent) {
  const ctrl = e.ctrlKey || e.metaKey
  if (!ctrl) return
  if (e.key === 'Tab' || e.key === 'PageDown' || e.key === 'PageUp') {
    e.preventDefault()
    e.stopPropagation()
    cycle(e.key === 'PageUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1)
  }
}

function onAuxClick(e: MouseEvent, t: EditorTab) {
  if (e.button !== 1) return
  e.preventDefault()
  close(t)
}
// Middle-button press would start the browser's autoscroll
function onMouseDown(e: MouseEvent) {
  if (e.button === 1) e.preventDefault()
}

// ---- Keeping the active tab in view, and the wheel ----

function revealActive() {
  const row = rowEl.value
  const el = props.modelValue != null ? tabEls.get(props.modelValue) : undefined
  if (!row || !el) return
  const r = el.getBoundingClientRect()
  const rr = row.getBoundingClientRect()
  if (r.left < rr.left) row.scrollLeft += r.left - rr.left - 8
  else if (r.right > rr.right) row.scrollLeft += r.right - rr.right + 8
}
watch(() => [props.modelValue, props.tabs.length], () => nextTick(revealActive))

function onWheel(e: WheelEvent) {
  const row = rowEl.value
  if (!row || row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  e.preventDefault()
  row.scrollLeft += e.deltaY
}

// ---- Menus ----

function setPinned(t: EditorTab, pinned: boolean) {
  const rest = props.tabs.filter((x) => x.id !== t.id)
  const updated = { ...t, pinned }
  const pins = rest.filter((x) => x.pinned)
  const others = rest.filter((x) => !x.pinned)
  // Pinning puts it last among the pinned tabs, unpinning first among the others
  emit('update:tabs', [...pins, updated, ...others])
}

const ctxTab = ref<EditorTab | null>(null)
function onContextCapture(e: MouseEvent) {
  const el = (e.target as Element).closest('[data-editor-tab]') as HTMLElement | null
  ctxTab.value = el ? props.tabs.find((t) => String(t.id) === el.dataset.editorTab) ?? null : null
}
const ctxItems = computed<MenuItemData[]>(() => {
  const t = ctxTab.value
  const all = props.tabs
  const closeAll: MenuItemData = { label: locale.editorTabsCloseAll, onSelect: () => all.forEach(close) }
  const closeSaved: MenuItemData = { label: locale.editorTabsCloseSaved, onSelect: () => all.filter((x) => !x.dirty).forEach(close) }
  if (!t) return [closeAll, closeSaved]
  const i = all.indexOf(t)
  return [
    { label: locale.close, icon: 'close', shortcut: 'Del', disabled: !canClose(t), onSelect: () => close(t) },
    { label: locale.editorTabsCloseOthers, onSelect: () => all.filter((x) => x !== t).forEach(close) },
    { label: locale.editorTabsCloseRight, disabled: i === all.length - 1, onSelect: () => all.slice(i + 1).forEach(close) },
    closeSaved,
    closeAll,
    { divider: true },
    t.pinned
      ? { label: locale.editorTabsUnpin, icon: 'keep_off', onSelect: () => setPinned(t, false) }
      : { label: locale.editorTabsPin, icon: 'keep', onSelect: () => setPinned(t, true) },
    ...(props.tabActions ? [{ divider: true } as MenuItemData, ...props.tabActions(t)] : []),
  ]
})

const menuItems = computed<MenuItemData[]>(() => [
  ...props.tabs.map((t): MenuItemData => ({
    label: t.label,
    icon: t.icon ?? (t.pinned ? 'keep' : undefined),
    selected: t.id === props.modelValue,
    trailingIcon: t.dirty ? 'circle' : undefined,
    onSelect: () => open(t),
  })),
  ...(props.tabs.length ? [{ divider: true } as MenuItemData] : []),
  { label: locale.editorTabsCloseSaved, disabled: !props.tabs.some((x) => !x.dirty), onSelect: () => props.tabs.filter((x) => !x.dirty).forEach(close) },
  { label: locale.editorTabsCloseAll, disabled: !props.tabs.length, onSelect: () => props.tabs.forEach(close) },
])

const closeLabel = (t: EditorTab) => formatMessage(locale.editorTabsCloseTab, { name: t.label }, locale.lang)
const hintId = `m3-editor-tabs-hint-${uid}`

defineExpose({ next, prev })
</script>

<template>
  <div
    ref="rootEl"
    class="m3-editor-tabs flex items-end bg-surface-container text-on-surface-variant"
    @keydown="onRootKeydown"
  >
    <MContextMenu :disabled="!contextMenu" :long-press="false" :items="ctxItems" class="flex min-w-0 flex-1 self-stretch">
      <template #trigger>
        <div
          ref="rowEl"
          class="flex h-full min-w-0 flex-1 items-end overflow-x-auto overflow-y-hidden"
          style="scrollbar-width: none"
          @wheel="onWheel"
          @contextmenu.capture="onContextCapture"
        >
          <div
            ref="listEl"
            role="tablist"
            :aria-label="label"
            class="flex w-max items-end gap-0.5 px-1 pt-1"
            @keydown="onListKeydown"
            @focusout="(e) => { if (!listEl?.contains(e.relatedTarget as Node | null)) focusIndex = null }"
          >
            <div
              v-for="(tab, i) in tabs"
              :key="tab.id"
              :ref="(el) => { if (el) tabEls.set(tab.id, el as HTMLElement); else tabEls.delete(tab.id); reorder.setEl(tab.id, el) }"
              role="tab"
              :tabindex="i === tabStop ? 0 : -1"
              :aria-selected="tab.id === modelValue"
              :aria-describedby="reorderable ? hintId : undefined"
              :title="tab.title ?? tab.label"
              :data-editor-tab="tab.id"
              :data-pinned="tab.pinned ? '' : undefined"
              :data-dirty="tab.dirty ? '' : undefined"
              :data-lifted="reorder.isLifted(tab.id) ? '' : undefined"
              class="group relative flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-t-md text-label-large outline-none select-none [-webkit-touch-callout:none] before:pointer-events-none before:absolute before:inset-0 before:rounded-t-md before:bg-on-surface before:opacity-0 before:transition-opacity hover:before:opacity-[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary data-[lifted]:z-10 data-[lifted]:rounded-md data-[lifted]:bg-surface-container-highest data-[lifted]:shadow-elevation-4"
              :class="[
                tab.id === modelValue ? 'bg-surface text-on-surface' : '',
                tab.pinned ? 'px-2.5' : canClose(tab) ? 'ps-3 pe-1' : 'px-3',
                reorder.draggingId.value === tab.id && 'cursor-grabbing',
              ]"
              @click="open(tab)"
              @mousedown="onMouseDown"
              @auxclick="onAuxClick($event, tab)"
              @pointerdown="(reorderable || detachable) && reorder.onPointerDown($event, i)"
            >
              <slot name="tab" :tab="tab" :active="tab.id === modelValue">
                <MIcon v-if="tab.icon" :name="tab.icon" :size="18" :style="tab.iconColor ? { color: tab.iconColor } : undefined" />
                <span v-if="!tab.pinned || !tab.icon" class="max-w-48 truncate" :class="tab.preview && 'italic'">{{ tab.label }}</span>
              </slot>
              <span v-if="tab.pinned" class="flex items-center text-on-surface-variant" :aria-label="locale.editorTabsPinned">
                <MIcon v-if="tab.dirty" name="circle" :size="8" filled class="text-primary" />
                <MIcon v-else name="keep" :size="14" />
              </span>
              <button
                v-else-if="canClose(tab)"
                type="button"
                tabindex="-1"
                :aria-label="closeLabel(tab)"
                class="relative flex size-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant hover:bg-on-surface/12 hover:text-on-surface"
                data-editor-tab-close
                @click.stop="close(tab)"
                @pointerdown.stop
              >
                <span
                  v-if="tab.dirty"
                  class="size-2 rounded-full bg-primary group-hover:hidden"
                  aria-hidden="true"
                  data-dirty-dot
                />
                <MIcon
                  name="close"
                  :size="16"
                  :class="tab.dirty
                    ? 'hidden group-hover:block'
                    : tab.id === modelValue ? '' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100'"
                />
              </button>
              <span
                v-if="tab.id === modelValue"
                class="pointer-events-none absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-primary"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>
      </template>
    </MContextMenu>

    <div class="flex shrink-0 items-center gap-0.5 self-center px-1">
      <MIconButton v-if="addable" icon="add" size="xs" :label="locale.editorTabsAdd" data-editor-tabs-add @click="emit('add')" />
      <slot name="actions" />
      <MMenu v-if="menu" :items="menuItems" align="end">
        <template #trigger>
          <MIconButton icon="more_vert" size="xs" :label="locale.editorTabsAll" data-editor-tabs-menu />
        </template>
      </MMenu>
    </div>
    <template v-if="reorderable">
      <span :id="hintId" class="sr-only">{{ locale.reorderTabsHint }}</span>
      <span class="sr-only" aria-live="assertive" aria-atomic="true">{{ reorder.announcement.value }}</span>
    </template>
  </div>
</template>

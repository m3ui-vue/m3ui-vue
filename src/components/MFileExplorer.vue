<script lang="ts">
/** A file or folder of `MFileExplorer` */
export interface FileEntry {
  id: string | number
  name: string
  type: 'file' | 'folder'
  /** A folder's content */
  children?: FileEntry[]
  /** Size in bytes (files) */
  size?: number
  /** Last modified: a Date, epoch milliseconds or a date string */
  modified?: Date | number | string
  /** A Material Symbol instead of the one picked from the extension */
  icon?: string
  /** The icon's color (a CSS color) */
  iconColor?: string
  [key: string]: unknown
}
</script>

<script setup lang="ts">
/**
 * A file manager view: a folder tree beside the open folder's content as a list (name, modified, size, kind; sortable
 * columns) or a grid of tiles, breadcrumbs and an up button above, file-type icons and colors from the extension
 * (`fileTypeIcon()`), multi-select (Ctrl/⌘-click, Shift-click, Shift+arrows, Ctrl+A), rename in place, a context menu
 * (open, rename, delete, new folder and your own `actions`) and dragging items onto a folder (in the content, the tree or
 * the breadcrumbs) to move them; with a mouse or pen, touch long-presses open the menu. The tree hides and columns drop
 * out as the component narrows. It changes nothing by itself: renames, moves, deletes and new folders are events, so
 * update `files` (and call `rename(id)` to start naming a folder you just added). Not an M3 component.
 *
 * Keyboard: in the content, arrows move (in two dimensions in the grid), Shift extends the selection, Ctrl+Space toggles,
 * typing a letter jumps to the next name starting with it, Enter opens, Backspace or Alt+↑ goes up, F2 renames,
 * Delete deletes.
 *
 * @slot empty Shown in an empty folder
 * @event update:path The open folder changed (its id, null for the root) — powers v-model:path
 * @event update:view List or grid — powers v-model:view
 * @event update:selected The selected ids — powers v-model:selected
 * @event open A file was opened (double click, Enter, the menu)
 * @event rename An entry was renamed in place: `{ entry, name }`
 * @event move Entries were dropped on a folder: `{ entries, target }` (`target` null for the root)
 * @event delete Entries were deleted (Delete, the menu)
 * @event createFolder The new folder button or menu entry was chosen, with the open folder's id (null for the root)
 * @event action One of your `actions` was chosen: `(item, entries)`
 */
import { computed, nextTick, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MTree from './MTree.vue'
import MContextMenu from './MContextMenu.vue'
import type { TreeNode } from './MTree.vue'
import type { MenuItemData } from '../composables/_menuItemData'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useDragPress } from '../composables/_useDragPress'
import { logicalKey } from '../composables/_rtl'
import { fileExtension, fileTypeIcon, formatBytes } from '../composables/fileIcons'

type Id = string | number
type SortKey = 'name' | 'modified' | 'size' | 'kind'

const props = withDefaults(
  defineProps<{
    /** The top-level entries */
    files: FileEntry[]
    /** The open folder's id, null for the top level (v-model:path) */
    path?: Id | null
    /** List or grid (v-model:view) */
    view?: 'list' | 'grid'
    /** Selected ids (v-model:selected) */
    selected?: Id[]
    /** Sort of the content: key and direction (folders always come first) */
    sort?: { key: SortKey; desc?: boolean }
    /** Shows the folder tree (when the component is wide enough) */
    tree?: boolean
    /** Renaming, deleting, moving and creating folders */
    editable?: boolean
    /** Name of the top level in the breadcrumbs and the tree. Default: the locale's `fileExplorerRoot` */
    rootLabel?: string
    /** Extra context-menu entries; choosing one emits `action` with the selected entries */
    actions?: MenuItemData[]
    /** How modified dates are written (`Intl.DateTimeFormat` options) */
    dateFormat?: Intl.DateTimeFormatOptions
  }>(),
  {
    path: null,
    view: 'list',
    selected: () => [],
    sort: () => ({ key: 'name' }),
    tree: true,
    editable: true,
  },
)

const emit = defineEmits<{
  'update:path': [id: Id | null]
  'update:view': [view: 'list' | 'grid']
  'update:selected': [ids: Id[]]
  'update:sort': [sort: { key: SortKey; desc?: boolean }]
  open: [entry: FileEntry]
  rename: [change: { entry: FileEntry; name: string }]
  move: [change: { entries: FileEntry[]; target: Id | null }]
  delete: [entries: FileEntry[]]
  createFolder: [parent: Id | null]
  action: [item: MenuItemData, entries: FileEntry[]]
}>()

defineSlots<{ empty?: () => unknown }>()

const locale = useLocale()
const uid = useId()
const ROOT = `__m3-fe-root-${uid}`

// ---- Index ----

const index = computed(() => {
  const byId = new Map<Id, FileEntry>()
  const parent = new Map<Id, Id | null>()
  const walk = (list: FileEntry[], p: Id | null) => {
    for (const e of list) {
      byId.set(e.id, e)
      parent.set(e.id, p)
      if (e.children) walk(e.children, e.id)
    }
  }
  walk(props.files, null)
  return { byId, parent }
})

const folder = computed<FileEntry | null>(() => (props.path == null ? null : index.value.byId.get(props.path) ?? null))
const ancestors = computed(() => {
  const out: FileEntry[] = []
  let id: Id | null = folder.value?.id ?? null
  while (id != null) {
    const e = index.value.byId.get(id)
    if (!e) break
    out.unshift(e)
    id = index.value.parent.get(id) ?? null
  }
  return out
})
function isInside(id: Id, ancestor: Id): boolean {
  let p: Id | null | undefined = id
  while (p != null) {
    if (p === ancestor) return true
    p = index.value.parent.get(p)
  }
  return false
}

// ---- Content (sorted) ----

const sortState = ref(props.sort)
watch(() => props.sort, (s) => { sortState.value = s })
function setSort(key: SortKey) {
  const s = sortState.value
  sortState.value = s.key === key ? { key, desc: !s.desc } : { key }
  emit('update:sort', sortState.value)
}
const collator = computed(() => {
  try { return new Intl.Collator(locale.lang, { numeric: true, sensitivity: 'base' }) } catch { return new Intl.Collator('en', { numeric: true }) }
})
const timeOf = (e: FileEntry) => (e.modified == null ? 0 : new Date(e.modified).getTime() || 0)
const items = computed(() => {
  const list = [...(folder.value ? folder.value.children ?? [] : props.files)]
  const { key, desc } = sortState.value
  const dir = desc ? -1 : 1
  return list.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
    let c = 0
    if (key === 'modified') c = timeOf(a) - timeOf(b)
    else if (key === 'size') c = (a.size ?? 0) - (b.size ?? 0)
    else if (key === 'kind') c = collator.value.compare(fileExtension(a.name), fileExtension(b.name))
    return (c || collator.value.compare(a.name, b.name)) * (key === 'name' || c ? dir : 1)
  })
})

// ---- Formatting ----

const dateFmt = computed(() => {
  const o = props.dateFormat ?? { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  try { return new Intl.DateTimeFormat(locale.lang, o) } catch { return new Intl.DateTimeFormat('en', o) }
})
function dateText(e: FileEntry) {
  if (e.modified == null) return ''
  const d = new Date(e.modified)
  return Number.isNaN(d.getTime()) ? String(e.modified) : dateFmt.value.format(d)
}
function sizeText(e: FileEntry) {
  if (e.type === 'folder') return formatMessage(locale.fileExplorerItems, { count: e.children?.length ?? 0 }, locale.lang)
  return e.size == null ? '' : formatBytes(e.size, locale.lang)
}
const kindText = (e: FileEntry) => (e.type === 'folder' ? locale.fileExplorerFolder : fileExtension(e.name).toUpperCase() || '—')
function iconOf(e: FileEntry) {
  const t = fileTypeIcon(e.name, e.type)
  return { icon: e.icon ?? t.icon, color: e.iconColor ?? t.color }
}

// ---- Navigation ----

function navigate(id: Id | null) {
  if (id === props.path) return
  emit('update:path', id)
  emit('update:selected', [])
  anchor.value = null
  focusId.value = null
}
function openEntry(e: FileEntry) {
  if (e.type === 'folder') navigate(e.id)
  else emit('open', e)
}
function up() {
  if (props.path == null) return
  const from = props.path
  navigate(index.value.parent.get(from) ?? null)
  // Land on the folder we came from
  nextTick(() => { focusId.value = from; emit('update:selected', [from]) })
}

// ---- Selection ----

const selectedSet = computed(() => new Set(props.selected))
const anchor = ref<Id | null>(null)
const focusId = ref<Id | null>(null)
const focusIndex = computed(() => {
  const i = items.value.findIndex((e) => e.id === focusId.value)
  return i >= 0 ? i : items.value.findIndex((e) => selectedSet.value.has(e.id))
})

function select(ids: Id[]) {
  emit('update:selected', ids)
}
function clickItem(e: MouseEvent, entry: FileEntry, i: number) {
  if (renamingId.value === entry.id) return
  focusId.value = entry.id
  if (e.shiftKey && anchor.value != null) {
    const a = items.value.findIndex((x) => x.id === anchor.value)
    const [lo, hi] = a < i ? [a, i] : [i, a]
    select(items.value.slice(lo, hi + 1).map((x) => x.id))
    return
  }
  anchor.value = entry.id
  if (e.ctrlKey || e.metaKey) {
    const s = new Set(props.selected)
    if (s.has(entry.id)) s.delete(entry.id)
    else s.add(entry.id)
    select([...s])
  } else select([entry.id])
}
function onBlankClick(e: MouseEvent) {
  if ((e.target as Element).closest('[data-fe-item]')) return
  if (props.selected.length) select([])
}

// ---- Keyboard ----

const listEl = ref<HTMLElement | null>(null)
let typed = ''
let typedAt = 0

function gridColumns() {
  if (props.view !== 'grid' || !listEl.value) return 1
  const els = listEl.value.querySelectorAll<HTMLElement>('[data-fe-item]')
  if (els.length < 2) return 1
  const top = els[0]!.offsetTop
  let n = 0
  for (const el of els) {
    if (el.offsetTop !== top) break
    n++
  }
  return Math.max(1, n)
}

function moveFocus(i: number, extend: boolean) {
  const list = items.value
  const n = Math.min(list.length - 1, Math.max(0, i))
  const e = list[n]
  if (!e) return
  focusId.value = e.id
  if (extend && anchor.value != null) {
    const a = list.findIndex((x) => x.id === anchor.value)
    const [lo, hi] = a < n ? [a, n] : [n, a]
    select(list.slice(lo, hi + 1).map((x) => x.id))
  } else {
    anchor.value = e.id
    select([e.id])
  }
  nextTick(() => listEl.value?.querySelector(`[data-fe-item="${CSS.escape(String(e.id))}"]`)?.scrollIntoView?.({ block: 'nearest' }))
}

function onKeydown(e: KeyboardEvent) {
  if (renamingId.value != null) return
  const list = items.value
  const i = focusIndex.value
  const ctrl = e.ctrlKey || e.metaKey
  const cols = gridColumns()
  const key = logicalKey(e, listEl.value)
  if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); up(); return }
  switch (key) {
    case 'ArrowDown': e.preventDefault(); moveFocus(i < 0 ? 0 : i + cols, e.shiftKey); return
    case 'ArrowUp': e.preventDefault(); moveFocus(i < 0 ? 0 : i - cols, e.shiftKey); return
    case 'ArrowRight': if (props.view === 'grid') { e.preventDefault(); moveFocus(i + 1, e.shiftKey) } return
    case 'ArrowLeft': if (props.view === 'grid') { e.preventDefault(); moveFocus(i - 1, e.shiftKey) } return
    case 'Home': e.preventDefault(); moveFocus(0, e.shiftKey); return
    case 'End': e.preventDefault(); moveFocus(list.length - 1, e.shiftKey); return
    case 'Enter': {
      const entry = list[i]
      if (entry) { e.preventDefault(); openEntry(entry) }
      return
    }
    case 'Backspace': e.preventDefault(); up(); return
    case 'F2': {
      const entry = list[i]
      if (entry && props.editable) { e.preventDefault(); rename(entry.id) }
      return
    }
    case 'Delete': {
      const sel = selectedEntries()
      if (sel.length && props.editable) { e.preventDefault(); emit('delete', sel) }
      return
    }
  }
  if (ctrl && (e.key === 'a' || e.key === 'A')) {
    e.preventDefault()
    select(list.map((x) => x.id))
    return
  }
  if (ctrl && e.key === ' ') {
    const entry = list[i]
    if (!entry) return
    e.preventDefault()
    const s = new Set(props.selected)
    if (s.has(entry.id)) s.delete(entry.id)
    else s.add(entry.id)
    select([...s])
    return
  }
  // Type to jump: the next name starting with what was typed in the last second
  if (!ctrl && !e.altKey && e.key.length === 1 && e.key !== ' ') {
    const now = performance.now()
    typed = now - typedAt < 1000 ? typed + e.key.toLowerCase() : e.key.toLowerCase()
    typedAt = now
    const start = typed.length > 1 ? Math.max(0, i) : i + 1
    for (let k = 0; k < list.length; k++) {
      const entry = list[(start + k) % list.length]!
      if (entry.name.toLowerCase().startsWith(typed)) {
        moveFocus(list.indexOf(entry), false)
        break
      }
    }
  }
}

const selectedEntries = () => items.value.filter((e) => selectedSet.value.has(e.id))

// ---- Rename ----

const renamingId = ref<Id | null>(null)
const renameText = ref('')
const renameEl = ref<HTMLInputElement | HTMLInputElement[] | null>(null)
/** Starts renaming an entry in place (e.g. a folder you just added after `createFolder`) */
function rename(id: Id) {
  const e = index.value.byId.get(id)
  if (!e || !props.editable) return
  renamingId.value = id
  renameText.value = e.name
  nextTick(() => {
    const input = Array.isArray(renameEl.value) ? renameEl.value[0] : renameEl.value
    if (!input) return
    input.focus()
    // Select the name without its extension
    const dot = e.type === 'file' ? e.name.lastIndexOf('.') : -1
    input.setSelectionRange(0, dot > 0 ? dot : e.name.length)
  })
}
function commitRename() {
  const id = renamingId.value
  if (id == null) return
  renamingId.value = null
  const e = index.value.byId.get(id)
  const name = renameText.value.trim()
  if (e && name && name !== e.name) emit('rename', { entry: e, name })
  nextTick(() => listEl.value?.focus({ preventScroll: true }))
}
function cancelRename() {
  renamingId.value = null
  nextTick(() => listEl.value?.focus({ preventScroll: true }))
}

// ---- Drag to move (mouse and pen; a touch long press opens the context menu) ----

const rootEl = ref<HTMLElement | null>(null)
const dragging = ref<FileEntry[] | null>(null)
const ghost = ref({ x: 0, y: 0 })
const dropTarget = ref<string | null>(null)

const press = useDragPress<{ entries: FileEntry[] }>(rootEl, {
  activate: (p) => {
    dragging.value = p.data.entries
    ghost.value = { x: p.x, y: p.y }
  },
  move: (p) => {
    ghost.value = { x: p.x, y: p.y }
    dropTarget.value = dropAt(p.x, p.y)
  },
  end: (p, commit) => {
    const target = dropAt(p.x, p.y)
    const entries = dragging.value
    dragging.value = null
    dropTarget.value = null
    if (!commit || target === null || !entries) return
    emit('move', { entries, target: target === ROOT ? null : index.value.byId.get(target)?.id ?? null })
  },
})

// The folder (its id as a string, or ROOT) under the pointer that the dragged entries can go into
function dropAt(x: number, y: number): string | null {
  if (typeof document.elementFromPoint !== 'function') return null
  const el = document.elementFromPoint(x, y)?.closest('[data-fe-drop]') as HTMLElement | null
  if (!el || !rootEl.value?.contains(el)) return null
  const key = el.dataset.feDrop!
  const entries = dragging.value ?? []
  if (key === ROOT) return entries.every((e) => index.value.parent.get(e.id) != null) ? ROOT : null
  const target = [...index.value.byId.values()].find((e) => String(e.id) === key)
  if (!target || target.type !== 'folder') return null
  if (entries.some((e) => isInside(target.id, e.id) || index.value.parent.get(e.id) === target.id)) return null
  return key
}

function onItemPointerDown(e: PointerEvent, entry: FileEntry) {
  if (!props.editable || e.button !== 0 || e.pointerType === 'touch' || renamingId.value === entry.id) return
  if ((e.target as Element).closest('input')) return
  const entries = selectedSet.value.has(entry.id) ? selectedEntries() : [entry]
  press.start(e, { entries })
}
const dropKey = (id: Id) => String(id)

// ---- Context menu ----

const menuEntries = ref<FileEntry[]>([])
function onContextCapture(e: MouseEvent) {
  const el = (e.target as Element).closest('[data-fe-item]') as HTMLElement | null
  if (!el) {
    menuEntries.value = []
    return
  }
  const entry = items.value.find((x) => String(x.id) === el.dataset.feItem)
  if (!entry) return
  if (!selectedSet.value.has(entry.id)) {
    anchor.value = entry.id
    focusId.value = entry.id
    select([entry.id])
    menuEntries.value = [entry]
  } else menuEntries.value = selectedEntries()
}
const menuItems = computed<MenuItemData[]>(() => {
  const sel = menuEntries.value
  const out: MenuItemData[] = []
  if (sel.length) {
    if (sel.length === 1) out.push({ label: locale.fileExplorerOpen, icon: sel[0]!.type === 'folder' ? 'folder_open' : 'open_in_new', shortcut: 'Enter', onSelect: () => openEntry(sel[0]!) })
    if (props.editable) {
      if (sel.length === 1) out.push({ label: locale.fileExplorerRename, icon: 'edit', shortcut: 'F2', onSelect: () => rename(sel[0]!.id) })
      out.push({ label: locale.fileExplorerDelete, icon: 'delete', shortcut: 'Del', danger: true, onSelect: () => emit('delete', sel) })
    }
    if (props.actions?.length) {
      out.push({ divider: true })
      for (const a of props.actions) out.push({ ...a, onSelect: () => { a.onSelect?.(); emit('action', a, sel) } })
    }
  } else {
    if (props.editable) out.push({ label: locale.fileExplorerNewFolder, icon: 'create_new_folder', onSelect: () => emit('createFolder', props.path ?? null) })
    out.push({ label: locale.selectAll, icon: 'select_all', shortcut: 'Ctrl+A', disabled: !items.value.length, onSelect: () => select(items.value.map((x) => x.id)) })
    out.push({ divider: true })
    out.push({ label: locale.fileExplorerListView, icon: 'view_list', selected: props.view === 'list', onSelect: () => emit('update:view', 'list') })
    out.push({ label: locale.fileExplorerGridView, icon: 'grid_view', selected: props.view === 'grid', onSelect: () => emit('update:view', 'grid') })
  }
  return out
})

// ---- Tree ----

const treeNodes = computed<TreeNode[]>(() => {
  const toNode = (e: FileEntry): TreeNode => {
    const folders = (e.children ?? []).filter((c) => c.type === 'folder')
    return { id: e.id, label: e.name, icon: 'folder', children: folders.length ? folders.map(toNode) : undefined }
  }
  const top = props.files.filter((e) => e.type === 'folder').map(toNode)
  return [{ id: ROOT, label: props.rootLabel ?? locale.fileExplorerRoot, icon: 'home', children: top.length ? top : undefined }]
})
const treeExpanded = [ROOT, ...ancestors.value.map((a) => a.id)]
function onTreeSelect(id: Id | null) {
  if (id === null) return
  navigate(id === ROOT ? null : id)
}

// ---- Breadcrumbs ----

const crumbs = computed(() => [
  { id: null as Id | null, label: props.rootLabel ?? locale.fileExplorerRoot },
  ...ancestors.value.map((a) => ({ id: a.id as Id | null, label: a.name })),
])

const status = computed(() => {
  const n = formatMessage(locale.fileExplorerItems, { count: items.value.length }, locale.lang)
  const s = props.selected.length
  return s ? `${n} · ${formatMessage(locale.fileExplorerSelected, { count: s }, locale.lang)}` : n
})
const optionId = (id: Id) => `m3-fe-${uid}-${String(id).replace(/\s+/g, '_')}`
const activeDescendant = computed(() => {
  const e = items.value[focusIndex.value]
  return e ? optionId(e.id) : undefined
})
const sortIcon = (k: SortKey) => (sortState.value.key === k ? (sortState.value.desc ? 'arrow_downward' : 'arrow_upward') : undefined)
const ariaSort = (k: SortKey) => (sortState.value.key === k ? (sortState.value.desc ? 'descending' : 'ascending') : 'none')

defineExpose({ rename })
</script>

<template>
  <div ref="rootEl" class="m3-file-explorer @container flex min-h-0 flex-col overflow-hidden bg-surface text-on-surface">
    <!-- Toolbar: up, breadcrumbs, new folder, view -->
    <div class="flex shrink-0 items-center gap-1 border-b border-outline-variant px-2 py-1.5">
      <MIconButton icon="arrow_upward" size="sm" :disabled="path == null" :label="locale.fileExplorerUp" data-fe-up @click="up" />
      <nav :aria-label="locale.breadcrumb" class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-label-large" style="scrollbar-width: none">
        <template v-for="(c, i) in crumbs" :key="String(c.id)">
          <MIcon v-if="i > 0" name="chevron_right" :size="18" class="shrink-0 text-on-surface-variant" />
          <button
            v-if="i < crumbs.length - 1"
            type="button"
            class="shrink-0 cursor-pointer rounded-sm px-2 py-1 text-primary hover:bg-primary/8 focus-visible:outline-2 focus-visible:outline-secondary"
            :class="dropTarget === (c.id == null ? ROOT : dropKey(c.id)) && 'bg-primary/16'"
            :data-fe-drop="c.id == null ? ROOT : dropKey(c.id)"
            data-fe-crumb
            @click="navigate(c.id)"
          >{{ c.label }}</button>
          <span v-else class="shrink-0 truncate px-2 py-1 font-medium" aria-current="location">{{ c.label }}</span>
        </template>
      </nav>
      <MIconButton
        v-if="editable"
        icon="create_new_folder"
        size="sm"
        :label="locale.fileExplorerNewFolder"
        data-fe-new-folder
        @click="emit('createFolder', path ?? null)"
      />
      <MIconButton
        :icon="view === 'list' ? 'grid_view' : 'view_list'"
        size="sm"
        :label="view === 'list' ? locale.fileExplorerGridView : locale.fileExplorerListView"
        data-fe-view
        @click="emit('update:view', view === 'list' ? 'grid' : 'list')"
      />
    </div>

    <div class="flex min-h-0 flex-1">
      <!-- Folder tree -->
      <aside
        v-if="tree"
        class="hidden w-56 shrink-0 overflow-auto border-e border-outline-variant bg-surface-container-low py-2 @2xl:block"
        :aria-label="locale.fileExplorerFolders"
        data-fe-tree
      >
        <MTree :nodes="treeNodes" :selected="path ?? ROOT" :default-expanded="treeExpanded" @update:selected="onTreeSelect">
          <template #label="{ node }">
            <span
              class="-mx-1 rounded-xs px-1"
              :class="dropTarget === dropKey(node.id) && 'bg-primary/16 outline-2 outline-primary'"
              :data-fe-drop="dropKey(node.id)"
            >{{ node.label }}</span>
          </template>
        </MTree>
      </aside>

      <!-- Content -->
      <MContextMenu :items="menuItems" class="flex min-w-0 flex-1 flex-col">
        <template #trigger>
          <div class="flex h-full min-h-0 flex-col" @contextmenu.capture="onContextCapture">
            <div
              v-if="view === 'list'"
              class="flex shrink-0 items-center gap-3 border-b border-outline-variant px-4 py-1 text-label-medium text-on-surface-variant"
              role="presentation"
            >
              <button type="button" class="flex flex-1 cursor-pointer items-center gap-1 text-start hover:text-on-surface" :aria-sort="ariaSort('name')" data-fe-sort="name" @click="setSort('name')">
                {{ locale.fileExplorerName }}<MIcon v-if="sortIcon('name')" :name="sortIcon('name')!" :size="16" />
              </button>
              <button type="button" class="hidden w-44 cursor-pointer items-center gap-1 text-start hover:text-on-surface @lg:flex" :aria-sort="ariaSort('modified')" data-fe-sort="modified" @click="setSort('modified')">
                {{ locale.fileExplorerModified }}<MIcon v-if="sortIcon('modified')" :name="sortIcon('modified')!" :size="16" />
              </button>
              <button type="button" class="hidden w-24 cursor-pointer items-center justify-end gap-1 hover:text-on-surface @sm:flex" :aria-sort="ariaSort('size')" data-fe-sort="size" @click="setSort('size')">
                <MIcon v-if="sortIcon('size')" :name="sortIcon('size')!" :size="16" />{{ locale.fileExplorerSize }}
              </button>
              <button type="button" class="hidden w-20 cursor-pointer items-center gap-1 text-start hover:text-on-surface @3xl:flex" :aria-sort="ariaSort('kind')" data-fe-sort="kind" @click="setSort('kind')">
                {{ locale.fileExplorerKind }}<MIcon v-if="sortIcon('kind')" :name="sortIcon('kind')!" :size="16" />
              </button>
            </div>
            <div
              ref="listEl"
              role="listbox"
              aria-multiselectable="true"
              tabindex="0"
              :aria-label="crumbs[crumbs.length - 1]!.label"
              :aria-activedescendant="activeDescendant"
              class="group/list min-h-0 flex-1 overflow-auto outline-none"
              :class="view === 'grid' ? 'grid content-start gap-1 p-2 [grid-template-columns:repeat(auto-fill,minmax(7rem,1fr))]' : 'py-1'"
              @keydown="onKeydown"
              @click="onBlankClick"
            >
              <div v-if="!items.length" class="col-span-full flex flex-col items-center gap-2 py-12 text-on-surface-variant">
                <slot name="empty">
                  <MIcon name="folder_open" :size="40" class="opacity-40" />
                  <p class="text-body-medium">{{ locale.fileExplorerEmpty }}</p>
                </slot>
              </div>
              <div
                v-for="(entry, i) in items"
                :id="optionId(entry.id)"
                :key="entry.id"
                role="option"
                :aria-selected="selectedSet.has(entry.id)"
                :data-fe-item="entry.id"
                :data-fe-drop="entry.type === 'folder' ? dropKey(entry.id) : undefined"
                class="relative cursor-pointer select-none before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-on-surface before:opacity-0 hover:before:opacity-[0.08]"
                :class="[
                  view === 'grid'
                    ? 'flex flex-col items-center gap-1 rounded-lg px-2 pt-3 pb-2 text-center'
                    : 'mx-1 flex h-10 items-center gap-3 rounded-full px-3',
                  selectedSet.has(entry.id) ? 'bg-secondary-container text-on-secondary-container' : '',
                  i === focusIndex && 'group-focus-visible/list:outline-2 group-focus-visible/list:-outline-offset-2 group-focus-visible/list:outline-secondary',
                  dropTarget === dropKey(entry.id) && 'outline-2 -outline-offset-2 outline-primary bg-primary/12',
                  dragging?.includes(entry) && 'opacity-50',
                ]"
                @click="clickItem($event, entry, i)"
                @dblclick="openEntry(entry)"
                @pointerdown="onItemPointerDown($event, entry)"
              >
                <MIcon
                  :name="iconOf(entry).icon"
                  :size="view === 'grid' ? 40 : 22"
                  :filled="entry.type === 'folder'"
                  class="shrink-0"
                  :style="{ color: iconOf(entry).color }"
                />
                <input
                  v-if="renamingId === entry.id"
                  ref="renameEl"
                  v-model="renameText"
                  type="text"
                  :aria-label="locale.fileExplorerRename"
                  class="h-7 min-w-0 rounded-xs border-2 border-primary bg-surface px-1.5 text-body-medium text-on-surface outline-none"
                  :class="view === 'grid' ? 'w-full text-center' : 'flex-1'"
                  data-fe-rename
                  @keydown.stop.enter.prevent="commitRename"
                  @keydown.stop.esc.prevent="cancelRename"
                  @keydown.stop
                  @blur="commitRename"
                  @click.stop
                  @dblclick.stop
                >
                <span
                  v-else
                  class="min-w-0 text-body-medium"
                  :class="view === 'grid' ? 'line-clamp-2 break-all' : 'flex-1 truncate'"
                  data-fe-name
                >{{ entry.name }}</span>
                <template v-if="view === 'list'">
                  <span class="hidden w-44 shrink-0 truncate text-body-small @lg:block" :class="selectedSet.has(entry.id) ? '' : 'text-on-surface-variant'" data-fe-modified>{{ dateText(entry) }}</span>
                  <span class="hidden w-24 shrink-0 truncate text-end text-body-small tabular-nums @sm:block" :class="selectedSet.has(entry.id) ? '' : 'text-on-surface-variant'" data-fe-size>{{ sizeText(entry) }}</span>
                  <span class="hidden w-20 shrink-0 truncate text-body-small @3xl:block" :class="selectedSet.has(entry.id) ? '' : 'text-on-surface-variant'">{{ kindText(entry) }}</span>
                </template>
              </div>
            </div>
            <div class="shrink-0 border-t border-outline-variant px-4 py-1 text-label-medium text-on-surface-variant" aria-live="polite" data-fe-status>{{ status }}</div>
          </div>
        </template>
      </MContextMenu>
    </div>

    <!-- What's being dragged -->
    <div
      v-if="dragging"
      class="pointer-events-none fixed left-0 top-0 z-[600] flex h-8 items-center gap-1.5 rounded-full bg-secondary-container ps-2.5 pe-3.5 text-label-large text-on-secondary-container shadow-elevation-3"
      :style="{ transform: `translate(${ghost.x + 12}px, ${ghost.y + 12}px)` }"
      aria-hidden="true"
      data-fe-ghost
    >
      <MIcon :name="dragging.length === 1 ? iconOf(dragging[0]!).icon : 'stacks'" :size="18" />
      {{ dragging.length === 1 ? dragging[0]!.name : formatMessage(locale.fileExplorerItems, { count: dragging.length }, locale.lang) }}
    </div>
  </div>
</template>

<script lang="ts">
/** A selected byte range of `MHexEditor`, both ends included (`start` ≤ `end`) */
export interface HexSelection {
  start: number
  end: number
}
</script>

<script setup lang="ts">
/**
 * A hex editor for binary data: an offset gutter, the bytes in hex and the same bytes as ASCII side by side, with one
 * selection shown in both panes. Type hex digits in the hex pane to overwrite a byte nibble by nibble, or characters
 * in the ASCII pane; edited bytes are marked, and every edit emits a new `Uint8Array` (v-model). Bytes can be grouped
 * (2, 4 or 8 per group), rows hold 16 bytes (or fewer as the component narrows, with `bytes-per-row="auto"`), and only
 * the rows on screen render, so megabytes scroll smoothly. The toolbar jumps to an offset (`0x1F0`, `1F0h` or decimal)
 * and toggles the data inspector, a panel reading the bytes at the cursor as int8 … int64, floats, binary and UTF-8,
 * little or big endian (the exported `inspectBytes()`). Not an M3 component.
 *
 * Keyboard: the grid takes focus; arrows move the cursor (Shift extends the selection), Page Up/Down, Home/End (row),
 * Ctrl+Home/End (whole data), Tab / Shift+Tab switch between the hex and ASCII panes, Ctrl+A selects all, Ctrl+C
 * copies the selection (as hex in the hex pane, as text in the ASCII pane), Ctrl+G goes to the offset field.
 *
 * @slot toolbar Extra controls at the end of the toolbar
 * @event update:modelValue A byte was edited: the new data — powers v-model
 * @event update:selection The selection changed — powers v-model:selection
 * @event update:endian The inspector's byte order changed — powers v-model:endian
 * @event update:inspector The inspector was shown or hidden — powers v-model:inspector
 * @event edit A byte was overwritten: `{ offset, value, previous }`
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MSegmentedButton from './MSegmentedButton.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useVirtualRange } from '../composables/_useVirtualRange'
import { HEX_INSPECT_TYPES, inspectBytes, parseHexOffset } from '../composables/hexInspect'

const props = withDefaults(
  defineProps<{
    /** The data (v-model); edits emit a new array */
    modelValue: Uint8Array
    /** Bytes per row; `'auto'` picks 16, 8 or 4 from the component's width */
    bytesPerRow?: number | 'auto'
    /** Bytes per group: a group's bytes sit together, groups are spaced apart */
    group?: 1 | 2 | 4 | 8
    /** No editing */
    readonly?: boolean
    /** Hex digits in capitals */
    uppercase?: boolean
    /** How offsets are written in the gutter */
    offsetFormat?: 'hex' | 'decimal'
    /** The selection (v-model:selection) */
    selection?: HexSelection | null
    /** The data inspector panel is shown (v-model:inspector) */
    inspector?: boolean
    /** Byte order of the inspector (v-model:endian) */
    endian?: 'little' | 'big'
    /** Shows the toolbar (status, go to offset, inspector toggle) */
    toolbar?: boolean
    /** Height of a row in px */
    rowHeight?: number
    /** Rows rendered beyond each edge of the view */
    overscan?: number
    /** Accessible name of the grid. Default: the locale's `hexEditorLabel` */
    label?: string
  }>(),
  {
    bytesPerRow: 16,
    group: 1,
    readonly: false,
    uppercase: true,
    offsetFormat: 'hex',
    selection: null,
    inspector: false,
    endian: 'little',
    toolbar: true,
    rowHeight: 24,
    overscan: 8,
  },
)

const emit = defineEmits<{
  'update:modelValue': [data: Uint8Array]
  'update:selection': [selection: HexSelection]
  'update:endian': [endian: 'little' | 'big']
  'update:inspector': [shown: boolean]
  edit: [change: { offset: number; value: number; previous: number }]
}>()

defineSlots<{ toolbar?: () => unknown }>()

const locale = useLocale()
const uid = useId()

// ---- Layout ----

const rootEl = ref<HTMLElement | null>(null)
const width = ref(0)
const perRow = computed(() => {
  if (props.bytesPerRow !== 'auto') return Math.max(1, Math.floor(props.bytesPerRow))
  const w = width.value || 800
  return w >= 680 ? 16 : w >= 400 ? 8 : 4
})
const len = computed(() => props.modelValue.length)
const rowCount = computed(() => Math.ceil(len.value / perRow.value))
const columns = computed(() => Array.from({ length: perRow.value }, (_, i) => i))
const offsetDigits = computed(() => {
  const max = Math.max(0, len.value - 1)
  return props.offsetFormat === 'hex' ? Math.max(8, max.toString(16).length) : Math.max(6, String(max).length)
})

const hex2 = (n: number) => {
  const s = n.toString(16).padStart(2, '0')
  return props.uppercase ? s.toUpperCase() : s
}
function offsetText(n: number) {
  if (props.offsetFormat === 'decimal') return String(n).padStart(offsetDigits.value, '0')
  const s = n.toString(16).padStart(offsetDigits.value, '0')
  return props.uppercase ? s.toUpperCase() : s
}
const asciiOf = (b: number) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')
const groupGap = (col: number) => col > 0 && col % props.group === 0

// ---- Selection and cursor ----

const anchor = ref(props.selection?.start ?? 0)
const head = ref(props.selection?.end ?? 0)
const pane = ref<'hex' | 'ascii'>('hex')
const nibble = ref(0)
const focused = ref(false)
const selStart = computed(() => Math.min(anchor.value, head.value))
const selEnd = computed(() => Math.max(anchor.value, head.value))
const selCount = computed(() => (len.value ? selEnd.value - selStart.value + 1 : 0))

watch(() => props.selection, (s) => {
  if (!s) return
  if (s.start === selStart.value && s.end === selEnd.value) return
  anchor.value = s.start
  head.value = s.end
})

function setCursor(offset: number, extend = false, scroll = true) {
  const max = Math.max(0, len.value - 1)
  const o = Math.min(max, Math.max(0, offset))
  head.value = o
  if (!extend) anchor.value = o
  nibble.value = 0
  emit('update:selection', { start: selStart.value, end: selEnd.value })
  if (scroll) scrollToOffset(o)
}

const isSelected = (o: number) => o >= selStart.value && o <= selEnd.value && selCount.value > 1
const edited = ref(new Set<number>())

// ---- Virtualization ----

const scroller = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewport = ref(0)
const rows = useVirtualRange({
  count: () => rowCount.value,
  keyOf: (i) => i,
  estimate: () => props.rowHeight,
  gap: () => 0,
  overscan: () => props.overscan,
  offset: () => scrollTop.value,
  viewport: () => Math.max(0, viewport.value - props.rowHeight),
})
const visibleRows = computed(() => {
  const out: number[] = []
  for (let r = rows.range.value.start; r < rows.range.value.end; r++) out.push(r)
  return out
})
const bytesOfRow = (r: number) => {
  const start = r * perRow.value
  return columns.value.filter((c) => start + c < len.value).map((c) => start + c)
}

function onScroll() {
  scrollTop.value = scroller.value?.scrollTop ?? 0
}

/** Scrolls so the byte at `offset` is in view */
function scrollToOffset(offset: number) {
  const el = scroller.value
  if (!el) return
  const h = props.rowHeight
  const top = Math.floor(offset / perRow.value) * h
  const view = el.clientHeight - h
  if (top < el.scrollTop) el.scrollTop = top
  else if (top + h > el.scrollTop + view) el.scrollTop = top + h - view
  scrollTop.value = el.scrollTop
}

let observer: ResizeObserver | undefined
onMounted(() => {
  viewport.value = scroller.value?.clientHeight ?? 0
  width.value = rootEl.value?.clientWidth ?? 0
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      viewport.value = scroller.value?.clientHeight ?? 0
      width.value = rootEl.value?.clientWidth ?? 0
    })
    if (scroller.value) observer.observe(scroller.value)
    if (rootEl.value) observer.observe(rootEl.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
})
// A new row width moves every byte: keep the cursor's row in view
watch(perRow, () => nextTick(() => scrollToOffset(head.value)))

// ---- Pointer ----

let dragging = false
function cellAt(target: EventTarget | null): { offset: number; pane: 'hex' | 'ascii' } | null {
  const el = (target as Element | null)?.closest?.('[data-offset]') as HTMLElement | null
  if (!el) return null
  return { offset: Number(el.dataset.offset), pane: el.dataset.pane === 'ascii' ? 'ascii' : 'hex' }
}
function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  const cell = cellAt(e.target)
  if (!cell) return
  e.preventDefault()
  scroller.value?.focus({ preventScroll: true })
  pane.value = cell.pane
  setCursor(cell.offset, e.shiftKey, false)
  dragging = true
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}
function onPointerMove(e: PointerEvent) {
  if (!dragging || typeof document.elementFromPoint !== 'function') return
  const cell = cellAt(document.elementFromPoint(e.clientX, e.clientY))
  if (cell && cell.offset !== head.value) setCursor(cell.offset, true, false)
}
function onPointerUp() {
  dragging = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
}

// ---- Editing ----

function writeByte(offset: number, value: number) {
  const previous = props.modelValue[offset]
  if (previous === undefined) return
  const next = new Uint8Array(props.modelValue)
  next[offset] = value & 0xff
  const set = new Set(edited.value)
  set.add(offset)
  edited.value = set
  emit('update:modelValue', next)
  emit('edit', { offset, value: value & 0xff, previous })
}

// The byte under the cursor while its first nibble is typed (the model updates on each nibble, this keeps the shown
// value right even before the parent writes the new array back)
function typeNibble(digit: number) {
  const o = head.value
  const cur = props.modelValue[o] ?? 0
  if (nibble.value === 0) {
    writeByte(o, (digit << 4) | (cur & 0x0f))
    nibble.value = 1
  } else {
    writeByte(o, (cur & 0xf0) | digit)
    if (o < len.value - 1) setCursor(o + 1)
    else nibble.value = 0
  }
}

function copySelection() {
  const bytes = props.modelValue.subarray(selStart.value, selEnd.value + 1)
  const text = pane.value === 'ascii'
    ? Array.from(bytes, asciiOf).join('')
    : Array.from(bytes, hex2).join(' ')
  void navigator.clipboard?.writeText(text)
}

// ---- Keyboard ----

function onKeydown(e: KeyboardEvent) {
  if (!len.value) return
  const ctrl = e.ctrlKey || e.metaKey
  const page = Math.max(1, Math.floor(((scroller.value?.clientHeight || 400) - props.rowHeight) / props.rowHeight) - 1)
  const o = head.value
  const rowStart = o - (o % perRow.value)
  let next: number | null = null
  // The grid is always left to right (offsets read that way in every language), so the arrows are physical
  switch (e.key) {
    case 'ArrowRight': next = o + 1; break
    case 'ArrowLeft': next = o - 1; break
    case 'ArrowDown': next = o + perRow.value; break
    case 'ArrowUp': next = o - perRow.value; break
    case 'PageDown': next = o + page * perRow.value; break
    case 'PageUp': next = o - page * perRow.value; break
    case 'Home': next = ctrl ? 0 : rowStart; break
    case 'End': next = ctrl ? len.value - 1 : Math.min(len.value - 1, rowStart + perRow.value - 1); break
  }
  if (next !== null) {
    e.preventDefault()
    if ((e.key === 'ArrowDown' || e.key === 'PageDown') && next > len.value - 1) next = len.value - 1
    if ((e.key === 'ArrowUp' || e.key === 'PageUp') && next < 0) next = 0
    setCursor(next, e.shiftKey)
    return
  }
  if (e.key === 'Tab' && !ctrl && !e.altKey) {
    if (!e.shiftKey && pane.value === 'hex') { e.preventDefault(); pane.value = 'ascii'; nibble.value = 0 }
    else if (e.shiftKey && pane.value === 'ascii') { e.preventDefault(); pane.value = 'hex'; nibble.value = 0 }
    return
  }
  if (ctrl && (e.key === 'a' || e.key === 'A')) {
    e.preventDefault()
    anchor.value = 0
    head.value = len.value - 1
    emit('update:selection', { start: 0, end: len.value - 1 })
    return
  }
  if (ctrl && (e.key === 'c' || e.key === 'C')) {
    e.preventDefault()
    copySelection()
    return
  }
  if (ctrl && (e.key === 'g' || e.key === 'G')) {
    e.preventDefault()
    gotoEl.value?.focus()
    return
  }
  if (ctrl || e.altKey || props.readonly || e.key.length !== 1) return
  if (pane.value === 'hex') {
    const d = parseInt(e.key, 16)
    if (Number.isNaN(d)) return
    e.preventDefault()
    typeNibble(d)
  } else {
    const code = e.key.charCodeAt(0)
    if (code < 0x20 || code > 0x7e) return
    e.preventDefault()
    writeByte(head.value, code)
    if (head.value < len.value - 1) setCursor(head.value + 1)
  }
}

// ---- Go to offset ----

const gotoEl = ref<HTMLInputElement | null>(null)
const gotoText = ref('')
const gotoError = ref(false)
/** Moves the cursor to `offset` and scrolls it into view; false when it's out of range */
function goto(offset: number) {
  if (!Number.isFinite(offset) || offset < 0 || offset >= len.value) return false
  setCursor(offset)
  return true
}
function onGoto() {
  const o = parseHexOffset(gotoText.value)
  gotoError.value = o === null || !goto(o)
  if (!gotoError.value) {
    gotoText.value = ''
    scroller.value?.focus({ preventScroll: true })
  }
}

// ---- Inspector ----

const showInspector = ref(props.inspector)
watch(() => props.inspector, (v) => { showInspector.value = v })
function toggleInspector() {
  showInspector.value = !showInspector.value
  emit('update:inspector', showInspector.value)
}
const endianValue = ref(props.endian)
watch(() => props.endian, (v) => { endianValue.value = v })
function setEndian(v: string | number) {
  endianValue.value = v === 'big' ? 'big' : 'little'
  emit('update:endian', endianValue.value)
}
const inspection = computed(() => inspectBytes(props.modelValue, head.value, endianValue.value === 'little'))
const numberFmt = computed(() => {
  try { return new Intl.NumberFormat(locale.lang, { maximumSignificantDigits: 9 }) } catch { return new Intl.NumberFormat('en') }
})
function inspectText(k: (typeof HEX_INSPECT_TYPES)[number]) {
  const v = inspection.value[k]
  if (v === null) return '—'
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'number') return k.startsWith('float') ? numberFmt.value.format(v) : String(v)
  return v
}

// ---- Status ----

const status = computed(() => {
  if (!len.value) return formatMessage(locale.hexBytes, { count: 0 }, locale.lang)
  const h = head.value.toString(16)
  const at = `${locale.hexOffset} 0x${props.uppercase ? h.toUpperCase() : h}`
  return selCount.value > 1 ? `${at} · ${formatMessage(locale.hexSelected, { count: selCount.value }, locale.lang)}` : `${at} · ${formatMessage(locale.hexBytes, { count: len.value }, locale.lang)}`
})
const cellId = (o: number) => `m3-hex-${uid}-${o}`

defineExpose({ goto, scrollToOffset })
</script>

<template>
  <div ref="rootEl" class="m3-hex-editor @container flex min-h-0 flex-col overflow-hidden bg-surface text-on-surface">
    <div v-if="toolbar" class="flex shrink-0 flex-wrap items-center gap-2 border-b border-outline-variant px-3 py-1.5">
      <span class="min-w-0 flex-1 truncate text-label-large text-on-surface-variant tabular-nums" aria-live="polite" data-hex-status>{{ status }}</span>
      <form class="flex items-center" @submit.prevent="onGoto">
        <label class="sr-only" :for="`m3-hex-goto-${uid}`">{{ locale.hexGoto }}</label>
        <input
          :id="`m3-hex-goto-${uid}`"
          ref="gotoEl"
          v-model="gotoText"
          type="text"
          inputmode="text"
          autocomplete="off"
          spellcheck="false"
          :placeholder="locale.hexGoto"
          :aria-invalid="gotoError || undefined"
          :title="gotoError ? locale.hexInvalidOffset : undefined"
          class="h-8 w-36 rounded-full bg-surface-container-highest px-3 font-mono text-body-small text-on-surface outline-none placeholder:font-sans placeholder:text-on-surface-variant focus-visible:outline-2 focus-visible:outline-primary"
          :class="gotoError && 'outline-2 outline-error'"
          data-hex-goto
          @input="gotoError = false"
        >
      </form>
      <MIconButton
        icon="data_object"
        size="sm"
        :checked="showInspector"
        :label="locale.hexInspector"
        :aria-pressed="showInspector"
        data-hex-inspector-toggle
        @click="toggleInspector"
      />
      <slot name="toolbar" />
    </div>

    <div class="flex min-h-0 flex-1 flex-col @3xl:flex-row">
      <div
        ref="scroller"
        role="grid"
        tabindex="0"
        dir="ltr"
        :aria-label="label ?? locale.hexEditorLabel"
        :aria-readonly="readonly || undefined"
        :aria-rowcount="rowCount + 1"
        :aria-activedescendant="len ? cellId(head) : undefined"
        class="relative min-h-0 flex-1 overflow-auto font-mono text-body-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary"
        @scroll.passive="onScroll"
        @keydown="onKeydown"
        @pointerdown="onPointerDown"
        @focus="focused = true"
        @blur="focused = false"
      >
        <div class="w-max min-w-full">
          <!-- Column header -->
          <div
            role="row"
            aria-rowindex="1"
            class="sticky top-0 z-10 flex items-center gap-4 bg-surface-container-low px-3 text-label-medium text-on-surface-variant"
            :style="{ height: `${rowHeight}px` }"
          >
            <span role="columnheader" class="shrink-0" :style="{ width: `${offsetDigits}ch` }">{{ locale.hexOffset }}</span>
            <span role="presentation" class="flex">
              <span v-for="c in columns" :key="c" class="w-[2ch] text-center" :class="groupGap(c) ? 'ms-[1ch]' : ''">{{ hex2(c) }}</span>
            </span>
            <span role="presentation" class="tracking-normal">ASCII</span>
          </div>
          <div class="relative" :style="{ height: `${rowCount * rowHeight}px` }">
            <div
              v-for="r in visibleRows"
              :key="r"
              role="row"
              :aria-rowindex="r + 2"
              class="absolute inset-x-0 flex items-center gap-4 px-3"
              :style="{ top: `${r * rowHeight}px`, height: `${rowHeight}px` }"
            >
              <span role="rowheader" class="shrink-0 text-on-surface-variant" :style="{ width: `${offsetDigits}ch` }" data-hex-offset>{{ offsetText(r * perRow) }}</span>
              <span class="flex">
                <span
                  v-for="(o, c) in bytesOfRow(r)"
                  :id="cellId(o)"
                  :key="o"
                  role="gridcell"
                  :aria-selected="o >= selStart && o <= selEnd"
                  :aria-label="`0x${o.toString(16)}: ${hex2(modelValue[o]!)}`"
                  :data-offset="o"
                  data-pane="hex"
                  class="relative w-[2ch] cursor-text rounded-xs text-center"
                  :class="[
                    groupGap(c) ? 'ms-[1ch]' : '',
                    isSelected(o) ? 'bg-secondary-container text-on-secondary-container' : '',
                    o === head ? (pane === 'hex' ? 'bg-primary text-on-primary' : 'outline-1 outline-primary') : '',
                    o !== head && !isSelected(o) && edited.has(o) ? 'font-bold text-tertiary' : '',
                    o !== head && !isSelected(o) && !edited.has(o) && modelValue[o] === 0 ? 'text-on-surface-variant/60' : '',
                  ]"
                ><span v-if="o === head && pane === 'hex' && nibble === 1 && focused" class="absolute inset-x-0 bottom-0 mx-auto h-0.5 w-[1ch] translate-x-1/2 rounded-full bg-on-primary" aria-hidden="true" />{{ hex2(modelValue[o]!) }}</span>
              </span>
              <span class="flex" aria-hidden="true">
                <span
                  v-for="o in bytesOfRow(r)"
                  :key="o"
                  :data-offset="o"
                  data-pane="ascii"
                  class="w-[1ch] cursor-text text-center whitespace-pre"
                  :class="[
                    isSelected(o) ? 'bg-secondary-container text-on-secondary-container' : '',
                    o === head ? (pane === 'ascii' ? 'bg-primary text-on-primary' : 'outline-1 outline-primary') : '',
                    o !== head && !isSelected(o) && edited.has(o) ? 'font-bold text-tertiary' : '',
                    o !== head && !isSelected(o) && !edited.has(o) && asciiOf(modelValue[o]!) === '.' ? 'text-on-surface-variant/60' : '',
                  ]"
                >{{ asciiOf(modelValue[o]!) }}</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      <aside
        v-if="showInspector"
        class="flex max-h-[45%] shrink-0 flex-col overflow-auto border-t border-outline-variant bg-surface-container-low @3xl:max-h-none @3xl:w-72 @3xl:border-t-0 @3xl:border-s"
        :aria-label="locale.hexInspector"
        data-hex-inspector
      >
        <div class="flex items-center gap-2 px-4 pt-3 pb-2">
          <MIcon name="data_object" :size="20" class="text-on-surface-variant" />
          <span class="flex-1 text-title-small">{{ locale.hexInspector }}</span>
        </div>
        <div class="px-4 pb-2">
          <MSegmentedButton
            :model-value="endianValue"
            density="compact"
            :options="[{ value: 'little', label: locale.hexLittleEndian }, { value: 'big', label: locale.hexBigEndian }]"
            class="w-full"
            @update:model-value="setEndian($event as string)"
          />
        </div>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-4 pb-4 text-body-small">
          <template v-for="k in HEX_INSPECT_TYPES" :key="k">
            <dt class="font-mono text-on-surface-variant">{{ k }}</dt>
            <dd class="min-w-0 truncate text-end font-mono tabular-nums" :data-inspect="k">{{ inspectText(k) }}</dd>
          </template>
        </dl>
      </aside>
    </div>
  </div>
</template>

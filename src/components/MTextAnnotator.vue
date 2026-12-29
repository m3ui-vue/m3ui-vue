<script lang="ts">
/** A label annotations can have. */
export interface AnnotationLabel {
  /** What annotations store */
  id: string
  /** Its name. Defaults to the id */
  label?: string
  /** A theme role (`primary`, `tertiary`) or any CSS color. By default the labels go through the theme's roles */
  color?: string
  /** The key that applies it: one character. By default 1 to 9, in order */
  shortcut?: string
  /** What it's for, as a tooltip */
  description?: string
}
</script>

<script setup lang="ts">
/**
 * Highlights and labels ranges of a text: named entities for a model, quotes in an interview, clauses in a contract.
 * Select text with the mouse, a finger or the keyboard and pick a label (or keep one pressed and just select). The
 * v-model is plain data, `{ id, start, end, label, note? }`, with offsets into the text you gave: labels drawn between
 * the words don't count and aren't copied. Annotations can overlap and nest; the chosen one gets handles to change its
 * ends and a popover to relabel, comment or delete it. `suggestions` are a model's proposals, dashed until accepted.
 * Not an M3 component.
 *
 * Keyboard, with the text focused: arrows move the caret (Ctrl by words), Shift selects, a label's key (1 to 9) applies
 * it; Alt+Up and Alt+Down go from one annotation to another, Enter opens the one at the caret and moves into its
 * popover, Shift+arrows move its end and Alt+Shift+arrows its start, Delete removes it, Escape lets it go. Each
 * paragraph reads in its own direction, whatever the page's.
 *
 * @slot popover The panel of the chosen annotation: `{ annotation, label, text, suggested, update, remove, accept, reject, close }`
 * @slot picker The panel over a selection, instead of the labels: `{ start, end, text, annotate, close }` (`annotate(labelId)`)
 * @event update:modelValue The annotations changed
 * @event update:suggestions The suggestions left, after one was accepted, rejected or resized
 * @event update:selected The `id` of the chosen annotation, or null
 * @event update:activeLabel The label kept pressed, or null
 * @event create An annotation was added by the user
 * @event change An annotation's range, label or note changed: the new one
 * @event remove An annotation was deleted
 * @event accept A suggestion was accepted
 * @event reject A suggestion was rejected
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import MPortal from './_MPortal.vue'
import MTextField from './MTextField.vue'
import MAnnotationLabels from './_MAnnotationLabels.vue'
import { useLocale } from '../composables/useLocale'
import { useFormat } from '../composables/useFormat'
import { announce } from '../composables/useAnnounce'
import { colorOf, segmentColor } from '../composables/_colorRole'
import { isRtl } from '../composables/_rtl'
import { DROPDOWN_TRANSITION, useDropdownPopup } from '../composables/_useDropdownPopup'
import { SELECT_PANEL_EXPRESSIVE } from '../composables/_selectMenuStyle'
import {
  layoutAnnotations, paragraphRtl, snapTextRange, stepCharacter, stepWord, type AnnotationSegment, type TextAnnotation,
} from '../composables/textAnnotations'

const props = withDefaults(
  defineProps<{
    /** The text. After changing it, move the annotations with `reanchorAnnotations(oldText, newText, annotations)` */
    text: string
    /** The labels to choose from; see `AnnotationLabel` */
    labels: AnnotationLabel[]
    /**
     * How annotations look: a `highlight` behind the words, an `underline`, or a `tag` with the label's name after each
     * one. Overlapping ones also get a line each
     */
    variant?: 'highlight' | 'underline' | 'tag'
    /** Selections grow to whole `word`s, or stay as made (`character`) */
    snap?: 'word' | 'character'
    /** Allows annotations that overlap */
    overlap?: boolean
    /** Shows the labels over the text: a legend, and pressing one keeps it on, so that selecting is enough */
    showLabels?: boolean
    /** Opens the panels at a selection and at the chosen annotation. Turn it off to use your own, with `v-model:selected` */
    popover?: boolean
    /** The popover has a field for a note */
    notes?: boolean
    /** Accessible name of the text */
    label?: string
    /** Annotations can be opened and read, not changed */
    readonly?: boolean
    /** Disables the component */
    disabled?: boolean
  }>(),
  { variant: 'highlight', snap: 'word', overlap: true, showLabels: true, popover: true, notes: true, readonly: false, disabled: false },
)

/** The annotations (v-model); see `TextAnnotation` */
const annotations = defineModel<TextAnnotation[]>({ default: () => [] })
/** Annotations proposed by a model, drawn dashed, to accept or reject (v-model:suggestions) */
const suggestions = defineModel<TextAnnotation[]>('suggestions', { default: () => [] })
/** The `id` of the chosen annotation or suggestion (v-model:selected) */
const selected = defineModel<string | null>('selected', { default: null })
/** The label kept pressed: selecting text with a mouse or pen annotates it right away (v-model:activeLabel) */
const activeLabel = defineModel<string | null>('activeLabel', { default: null })

const emit = defineEmits<{
  create: [annotation: TextAnnotation]
  change: [annotation: TextAnnotation]
  remove: [annotation: TextAnnotation]
  accept: [annotation: TextAnnotation]
  reject: [annotation: TextAnnotation]
}>()

const t = useLocale()
const format = useFormat()
const uid = useId()
const helpId = `${uid}-help`

const rootEl = ref<HTMLElement | null>(null)
/** What the overlay (handles, caret, the panels' anchor) is placed against */
const boxEl = ref<HTMLElement | null>(null)
const textEl = ref<HTMLElement | null>(null)
const anchorEl = ref<HTMLElement | null>(null)
const caretEl = ref<HTMLElement | null>(null)
const startEl = ref<HTMLElement | null>(null)
const endEl = ref<HTMLElement | null>(null)
const popupEl = ref<HTMLElement | null>(null)

const editable = computed(() => !props.disabled && !props.readonly)

// ── Labels and annotations ─────────────────────────────────────────────────────────────────────

const labelViews = computed(() => props.labels.map((l, i) => ({
  id: l.id,
  name: l.label ?? l.id,
  color: l.color ?? segmentColor(undefined, i),
  key: l.shortcut ?? (i < 9 ? String(i + 1) : undefined),
  description: l.description,
})))
const labelOf = (id: string) => labelViews.value.find((l) => l.id === id) ?? { id, name: id, color: 'outline', key: undefined, description: undefined }

/** The range being dragged by a handle, not in the model yet */
const draft = ref<{ id: string; start: number; end: number } | null>(null)
const items = computed(() => {
  const one = (suggested: boolean) => (a: TextAnnotation) => ({
    a: draft.value?.id === a.id ? { ...a, start: draft.value.start, end: draft.value.end } : a,
    suggested,
    label: labelOf(a.label),
  })
  // Offsets of another text (one that just changed) would draw nonsense
  return [...(annotations.value ?? []).map(one(false)), ...(suggestions.value ?? []).map(one(true))]
    .filter(({ a }) => a.start >= 0 && a.start < a.end && a.end <= props.text.length)
})
type Item = (typeof items.value)[number]
const selectedItem = computed(() => (selected.value == null ? undefined : items.value.find((x) => x.a.id === selected.value)))
const textOf = (a: { start: number; end: number }) => props.text.slice(a.start, a.end)
/** For a message: long quotes cut short */
const quote = (a: { start: number; end: number }) => {
  const s = textOf(a).replace(/\s+/g, ' ')
  return s.length > 80 ? `${s.slice(0, 79)}…` : s
}

let seq = 0
const newId = () => `a${Date.now().toString(36)}${(seq++).toString(36)}`

const blocked = (r: { start: number; end: number }, id?: string) => {
  if (props.overlap || !(annotations.value ?? []).some((a) => a.id !== id && a.start < r.end && a.end > r.start)) return false
  announce(t.textAnnotatorOverlap)
  return true
}

function annotate(label: string, range: { start: number; end: number } | null = pending.value ?? currentRange()): TextAnnotation | null {
  if (!editable.value || !range) return null
  const { start, end } = range
  const same = annotations.value.find((a) => a.start === start && a.end === end && a.label === label)
  if (!same && blocked(range)) return null
  const a = same ?? { id: newId(), start, end, label }
  if (!same) {
    annotations.value = [...annotations.value, a]
    emit('create', a)
    announce(t.textAnnotatorAdded.replace('{label}', labelOf(label).name).replace('{text}', quote(a)))
  }
  backToText()
  dropSelection()
  caret.value = { anchor: end, focus: end }
  return a
}

/** Changes an annotation, or a suggestion before it's accepted */
function patch(id: string, change: Partial<Omit<TextAnnotation, 'id'>>) {
  if (!editable.value) return
  const swap = (list: TextAnnotation[]) => list.map((a) => (a.id === id ? { ...a, ...change } : a))
  const was = annotations.value.find((a) => a.id === id)
  if (!was) {
    if (suggestions.value.some((a) => a.id === id)) suggestions.value = swap(suggestions.value)
    return
  }
  if ((Object.keys(change) as (keyof typeof change)[]).every((k) => was[k] === change[k])) return
  if ('start' in change || 'end' in change) if (blocked({ ...was, ...change }, id)) return
  annotations.value = swap(annotations.value)
  emit('change', { ...was, ...change })
}

function remove(id: string) {
  if (!editable.value) return
  const a = annotations.value.find((x) => x.id === id)
  if (!a) return reject(id)
  if (selected.value === id) { backToText(); selected.value = null }
  annotations.value = annotations.value.filter((x) => x.id !== id)
  emit('remove', a)
  announce(t.textAnnotatorRemoved.replace('{text}', quote(a)))
}

function settleSuggestion(id: string, accepted: boolean) {
  const s = editable.value && suggestions.value.find((x) => x.id === id)
  if (!s || (accepted && blocked(s))) return
  if (selected.value === id) { backToText(); selected.value = null }
  suggestions.value = suggestions.value.filter((x) => x.id !== id)
  if (accepted) {
    annotations.value = [...annotations.value, s]
    emit('accept', s)
    announce(t.textAnnotatorAdded.replace('{label}', labelOf(s.label).name).replace('{text}', quote(s)))
  } else {
    emit('reject', s)
    announce(t.textAnnotatorRemoved.replace('{text}', quote(s)))
  }
}
const accept = (id: string) => settleSuggestion(id, true)
const reject = (id: string) => settleSuggestion(id, false)

// ── Drawing ────────────────────────────────────────────────────────────────────────────────────

const LANE = 4
/** More lines than this under a word stop helping (and push the lines of text apart) */
const MAX_LANES = 6
const layout = computed(() => layoutAnnotations(props.text.length, items.value.map((x) => x.a)))
const hasLine = (i: number) => props.variant === 'underline' || layout.value.overlapping[i] || items.value[i]!.suggested || items.value[i]!.a.id === selected.value
/** Room under the words for the lines, the same all over so the lanes line up along the text */
const linesPad = computed(() => {
  const lanes = items.value.map((_, i) => (hasLine(i) ? layout.value.lanes[i]! + 1 : 0))
  return Math.min(MAX_LANES, lanes.reduce((a, b) => Math.max(a, b), 0)) * LANE
})

interface Drawn { key: number; text: string; items: Item[]; style?: Record<string, string>; title?: string; tags: Item[] }
const drawn = computed<Drawn[]>(() => {
  const pad = linesPad.value
  const { segments, lanes } = layout.value
  return segments.map((seg: AnnotationSegment, n) => {
    const text = props.text.slice(seg.start, seg.end)
    if (!seg.items.length) return { key: seg.start, text, items: [], tags: [] }
    const tints: string[] = []
    const lines: string[] = []
    for (const i of seg.items) {
      const { a, suggested, label } = items.value[i]!
      const c = colorOf(label.color)!
      const on = a.id === selected.value
      if (props.variant !== 'underline' || on) {
        const tint = `color-mix(in srgb, ${c} ${(suggested ? 10 : 24) + (on ? 16 : 0)}%, transparent)`
        tints.push(`linear-gradient(${tint}, ${tint}) 0 0 / 100% calc(100% - ${pad}px) no-repeat`)
      }
      if (hasLine(i) && lanes[i]! < MAX_LANES) {
        const line = suggested ? `repeating-linear-gradient(90deg, ${c} 0 4px, transparent 4px 7px)` : `linear-gradient(${c}, ${c})`
        const up = pad - (lanes[i]! + 1) * LANE
        lines.push(`${line} 0 ${up ? `calc(100% - ${up}px)` : '100%'} / 100% ${on ? 3 : 2}px no-repeat`)
      }
    }
    // Rounded where the color starts or ends, not where one annotation starts inside another
    const shares = (s?: AnnotationSegment) => !!s && s.items.some((i) => seg.items.includes(i))
    const all = seg.items.map((i) => items.value[i]!)
    const from = shares(segments[n - 1]) ? '0' : '4px'
    const to = shares(segments[n + 1]) ? '0' : '4px'
    return {
      key: seg.start,
      text,
      items: all,
      style: {
        background: [...lines, ...tints].join(', '),
        paddingBottom: `${pad}px`,
        borderStartStartRadius: from, borderEndStartRadius: from, borderStartEndRadius: to, borderEndEndRadius: to,
      },
      title: all.map((x) => (x.a.note ? `${x.label.name}: ${x.a.note}` : x.label.name)).join('\n'),
      tags: props.variant === 'tag' ? all.filter((x) => x.a.end === seg.end) : [],
    }
  })
})

// ── Between the DOM and offsets ────────────────────────────────────────────────────────────────
// The text element holds the text and nothing else: tags are drawn by CSS from an attribute, so they have no
// characters to count or copy

function offsetOf(node: Node, offset: number): number {
  const root = textEl.value!
  if (!root.contains(node)) return root.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING ? 0 : props.text.length
  const host = node.nodeType === 3 ? node.parentElement?.closest<HTMLElement>('[data-s]') : null
  // Only its text: Vue keeps empty text nodes after it, around the tags
  if (host?.firstChild === node) return Number(host.dataset.s) + offset
  const range = document.createRange()
  range.setStart(root, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

/** Where an offset is in the DOM. Between two pieces: the start of the next, or with `end`, the end of the one before */
function locate(offset: number, end = false): [Node, number] | null {
  const parts = textEl.value?.querySelectorAll<HTMLElement>('[data-s]')
  if (!parts?.length) return null
  let lo = 0
  let hi = parts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    const s = Number(parts[mid]!.dataset.s)
    if (end ? s < offset : s <= offset) lo = mid
    else hi = mid - 1
  }
  const node = parts[lo]!.firstChild
  return node && [node, Math.min(offset - Number(parts[lo]!.dataset.s), node.textContent!.length)]
}

function rangeRects(start: number, end: number): DOMRect[] {
  const a = locate(start, start === end && start === props.text.length)
  const b = locate(end, true)
  if (!a || !b) return []
  const range = document.createRange()
  range.setStart(...a)
  range.setEnd(...(start === end ? a : b))
  return [...range.getClientRects()].filter((r) => r.height > 0)
}

/** The offset under a point of the window, or null outside the text */
function offsetAt(x: number, y: number): number | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => globalThis.Range | null }
  let node: Node | undefined
  let offset = 0
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    if (p) { node = p.offsetNode; offset = p.offset }
  } else {
    const r = doc.caretRangeFromPoint?.(x, y)
    if (r) { node = r.startContainer; offset = r.startOffset }
  }
  return node && textEl.value?.contains(node) ? offsetOf(node, offset) : null
}

const rtlAt = (offset: number) => paragraphRtl(props.text, offset) ?? isRtl(textEl.value)

// ── Selecting text ─────────────────────────────────────────────────────────────────────────────

/** A selection waiting for its label */
const pending = ref<{ start: number; end: number } | null>(null)
/** The keyboard's place in the text; the browser's own selection wins while there is one */
const caret = ref({ anchor: 0, focus: 0 })
const caretShown = ref(false)
let input: 'mouse' | 'touch' | 'keyboard' = 'mouse'
let pressing = false
let inPopup = false
let settleTimer: ReturnType<typeof setTimeout> | undefined

function readSelection(): { anchor: number; focus: number } | null {
  const sel = document.getSelection()
  const root = textEl.value
  if (!sel?.rangeCount || !sel.anchorNode || !sel.focusNode || !root) return null
  if (!root.contains(sel.anchorNode) && !root.contains(sel.focusNode)) return null
  return { anchor: offsetOf(sel.anchorNode, sel.anchorOffset), focus: offsetOf(sel.focusNode, sel.focusOffset) }
}
function writeSelection(anchor: number, focus: number) {
  const a = locate(anchor, anchor > focus)
  const f = locate(focus, focus > anchor)
  if (a && f) document.getSelection()?.setBaseAndExtent(...a, ...f)
}
/** The browser's selection, tidied up */
function currentRange() {
  const s = readSelection() ?? caret.value
  return snapTextRange(props.text, s.anchor, s.focus, props.snap, t.lang)
}
function dropSelection() {
  clearTimeout(settleTimer)
  pending.value = null
  if (readSelection()) document.getSelection()?.removeAllRanges()
}

/** The selection stopped changing */
function settle() {
  clearTimeout(settleTimer)
  const s = readSelection()
  // Gone somewhere else (a field of the panel): the range waiting for its label stays
  if (!s || !editable.value) return
  caret.value = s
  const range = s.anchor === s.focus ? null : currentRange()
  if (!range) { pending.value = null; return }
  if (input === 'mouse') {
    if (activeLabel.value) { annotate(activeLabel.value, range); return }
    // Shows what will be annotated. Not on touch, where it would move the handles under the finger, nor with the
    // keyboard, which goes on from where it was
    if (s.anchor < s.focus) writeSelection(range.start, range.end)
    else writeSelection(range.end, range.start)
  }
  selected.value = null
  placeAnchor(range)
  pending.value = range
}
function settleSoon() {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(settle, 250)
}

function onSelectionchange() {
  if (pressing || inPopup) return
  const s = readSelection()
  if (!s) return
  if (s.anchor === s.focus) { clearTimeout(settleTimer); pending.value = null }
  else settleSoon()
}
function onPointerdown(e: PointerEvent) {
  input = e.pointerType === 'touch' ? 'touch' : 'mouse'
  caretShown.value = false
  // A finger's selection grows with its handles, after the press: selectionchange follows it
  if (input !== 'mouse' || e.button !== 0) return
  pressing = true
  pending.value = null
  window.addEventListener('pointerup', onPointerup)
  window.addEventListener('pointercancel', onPointerup)
}
function onPointerup() {
  pressing = false
  window.removeEventListener('pointerup', onPointerup)
  window.removeEventListener('pointercancel', onPointerup)
  // A press on a selection only drops it once the button is up
  clearTimeout(settleTimer)
  settleTimer = setTimeout(settle, 0)
}

/** The annotations at an offset, the shortest first */
const itemsAt = (offset: number) => items.value
  .filter(({ a }) => a.start <= offset && offset < a.end)
  .sort((x, y) => x.a.end - x.a.start - (y.a.end - y.a.start))

function onClick(e: MouseEvent) {
  if (props.disabled) return
  const s = readSelection()
  if (s && s.anchor !== s.focus) return
  const el = (e.target as Element).closest<HTMLElement>('[data-tag-of], [data-s]')
  if (el?.dataset.tagOf) { choose(el.dataset.tagOf); return }
  const at = el ? itemsAt(Number(el.dataset.s)) : []
  // Again on the same words: the annotation around it
  const i = at.findIndex((x) => x.a.id === selected.value)
  choose(at.length ? at[(i + 1) % at.length]!.a.id : null)
}

function choose(id: string | null) {
  pending.value = null
  selected.value = id
}

// ── The keyboard ───────────────────────────────────────────────────────────────────────────────

function move(e: KeyboardEvent) {
  const s = readSelection() ?? caret.value
  const extend = e.shiftKey
  const byWord = e.ctrlKey || e.altKey
  const { text } = props
  let to = s.focus
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const dir = (e.key === 'ArrowRight') !== rtlAt(s.focus) ? 1 : -1
    if (!extend && s.anchor !== s.focus) to = dir > 0 ? Math.max(s.anchor, s.focus) : Math.min(s.anchor, s.focus)
    else to = byWord ? stepWord(text, s.focus, dir, dir > 0 ? 'end' : 'start', t.lang) : stepCharacter(text, s.focus, dir)
  } else if ((e.key === 'Home' || e.key === 'End') && byWord) to = e.key === 'Home' ? 0 : text.length
  else {
    // Lines are where the browser broke them: it knows how to go up, down and to their ends
    const back = e.key === 'ArrowUp' || e.key === 'Home'
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown'
    const sel = document.getSelection() as (Selection & { modify?: (alter: string, direction: string, by: string) => void }) | null
    writeSelection(s.anchor, s.focus)
    if (sel?.modify) {
      sel.modify(extend ? 'extend' : 'move', back ? 'backward' : 'forward', vertical ? 'line' : 'lineboundary')
      to = readSelection()?.focus ?? s.focus
    } else {
      const start = text.lastIndexOf('\n', s.focus - 1) + 1
      const end = text.indexOf('\n', s.focus)
      if (vertical) to = back ? Math.max(0, start - 1) : end < 0 ? text.length : end + 1
      else to = back ? start : end < 0 ? text.length : end
    }
  }
  const next = { anchor: extend ? s.anchor : to, focus: to }
  caret.value = next
  writeSelection(next.anchor, next.focus)
  pending.value = null
  if (next.anchor !== next.focus) settleSoon()
  showCaret()
}

function showCaret() {
  const c = caret.value
  caretShown.value = c.anchor === c.focus
  nextTick(() => {
    placeCaret()
    caretEl.value?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  })
}

/** Moves an end of the chosen annotation by a word (or a character) */
function nudge(a: TextAnnotation, dir: 1 | -1, edge: 'start' | 'end') {
  const to = props.snap === 'word' ? stepWord(props.text, a[edge], dir, edge, t.lang) : stepCharacter(props.text, a[edge], dir)
  const next = { start: a.start, end: a.end, [edge]: to }
  if (next.start < next.end) patch(a.id, next)
}

function step(dir: 1 | -1) {
  const list = [...items.value].sort((x, y) => x.a.start - y.a.start || y.a.end - x.a.end)
  if (!list.length) return
  const i = list.findIndex((x) => x.a.id === selected.value)
  // With none chosen: the next one from the caret
  const from = i >= 0 ? i + dir : dir > 0
    ? list.findIndex((x) => x.a.start >= caret.value.focus)
    : list.filter((x) => x.a.start < caret.value.focus).length - 1
  const x = list[(from + list.length) % list.length] ?? list[0]!
  dropSelection()
  caret.value = { anchor: x.a.start, focus: x.a.start }
  caretShown.value = false
  choose(x.a.id)
  announce(`${x.suggested ? `${t.textAnnotatorSuggested}: ` : ''}${x.label.name}: ${quote(x.a)}`)
}

/** A label's key: annotates the selection, relabels the chosen annotation, or presses the label */
function applyKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || !editable.value) return false
  const l = labelViews.value.find((x) => x.key?.toLowerCase() === e.key.toLowerCase())
  if (!l) return false
  e.preventDefault()
  pickLabel(l.id)
  return true
}
function pickLabel(id: string) {
  const s = readSelection()
  if (pending.value || (s && s.anchor !== s.focus)) annotate(id)
  else if (selectedItem.value) patch(selectedItem.value.a.id, { label: id })
  else activeLabel.value = activeLabel.value === id ? null : id
}

function onKeydown(e: KeyboardEvent) {
  if (props.disabled || drag) return
  input = 'keyboard'
  const chosen = selectedItem.value?.a
  if (e.altKey && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) step(e.key === 'ArrowDown' ? 1 : -1)
  else if (chosen && editable.value && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    nudge(chosen, (e.key === 'ArrowRight') !== rtlAt(chosen.start) ? 1 : -1, e.altKey ? 'start' : 'end')
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) && !e.metaKey) {
    if (chosen) selected.value = null
    move(e)
  } else if (chosen && (e.key === 'Delete' || e.key === 'Backspace')) remove(chosen.id)
  else if (e.key === 'Escape' && !popupOpen.value && (chosen || pending.value)) { e.stopPropagation(); close() }
  else if (e.key === 'Enter' || e.key === ' ') {
    if (popupOpen.value) focusables()[0]?.focus()
    else {
      const s = readSelection() ?? caret.value
      if (s.anchor !== s.focus) settle()
      else choose(itemsAt(s.focus)[0]?.a.id ?? null)
    }
  } else if (e.key === 'Tab' && !e.shiftKey && popupOpen.value && focusables().length) focusables()[0]!.focus()
  else { applyKey(e); return }
  e.preventDefault()
}

const onFocus = () => { if (textEl.value?.matches(':focus-visible') && !selectedItem.value) showCaret() }
const onBlur = () => { caretShown.value = false }

// ── The panels ─────────────────────────────────────────────────────────────────────────────────

const mode = computed(() => (props.disabled || draft.value ? null : pending.value ? 'pick' : selectedItem.value ? 'edit' : null))
const popupOpen = computed(() => props.popover && mode.value !== null)

function close() {
  backToText()
  dropSelection()
  selected.value = null
}
const popup = useDropdownPopup({
  open: () => popupOpen.value,
  anchor: anchorEl,
  popup: popupEl,
  close,
  inside: () => [popupEl.value, rootEl.value],
  gap: 10,
})

const focusables = () => [...(popupEl.value?.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, select, a[href], [tabindex="0"]') ?? [])]
/** The focus was in a panel about to go */
function backToText() {
  if (popupEl.value?.contains(document.activeElement)) textEl.value?.focus({ preventScroll: true })
}
function onPopupKeydown(e: KeyboardEvent) {
  const typing = (e.target as Element).closest('input, textarea, [contenteditable]')
  if (e.key === 'Tab') {
    // The panel sits at the end of the page: its ends lead back to the text it's about
    const all = focusables()
    if (document.activeElement === (e.shiftKey ? all[0] : all[all.length - 1])) {
      e.preventDefault()
      textEl.value?.focus({ preventScroll: true })
    }
  } else if (!typing) applyKey(e)
}
function onPopupPointerdown() {
  // Some touch browsers drop the selection as another element is pressed: the range is kept
  inPopup = true
  window.addEventListener('pointerup', onPopupRelease)
  window.addEventListener('pointercancel', onPopupRelease)
}
let releaseTimer: ReturnType<typeof setTimeout> | undefined
function onPopupRelease() {
  window.removeEventListener('pointerup', onPopupRelease)
  window.removeEventListener('pointercancel', onPopupRelease)
  clearTimeout(releaseTimer)
  releaseTimer = setTimeout(() => { inPopup = false }, 300)
}
/** Pressing a panel or a label keeps the selection, except in its fields */
function keepSelection(e: MouseEvent) {
  if (!(e.target as Element).closest('input, textarea, select, [contenteditable]')) e.preventDefault()
}

// ── The overlay: panels' anchor, handles and caret, placed from the text's own boxes ───────────

const put = (el: HTMLElement, left: number, top: number, width: number | null, height: number) => {
  const box = boxEl.value!.getBoundingClientRect()
  el.style.left = `${left - box.left}px`
  el.style.top = `${top - box.top}px`
  if (width !== null) el.style.width = `${width}px`
  el.style.height = `${height}px`
}
function placeAnchor(range: { start: number; end: number }) {
  const rects = rangeRects(range.start, range.end)
  if (!anchorEl.value || !boxEl.value || !rects.length) return
  const left = Math.min(...rects.map((r) => r.left))
  const top = Math.min(...rects.map((r) => r.top))
  put(anchorEl.value, left, top, Math.max(...rects.map((r) => r.right)) - left, Math.max(...rects.map((r) => r.bottom)) - top)
}
function placeCaret() {
  if (!caretEl.value || !boxEl.value) return
  const at = caret.value.focus
  let rect = rangeRects(at, at)[0]
  let left = rect?.left
  if (!rect) {
    // No box for a caret there (after a line break): the edge of the character next to it
    const next = stepCharacter(props.text, at, 1)
    rect = rangeRects(at, next)[0]
    left = rect && (rtlAt(at) ? rect.right : rect.left)
  }
  if (rect) put(caretEl.value, left!, rect.top, null, rect.height)
}
function placeHandles() {
  const a = selectedItem.value?.a
  if (!a || !startEl.value || !endEl.value || !boxEl.value) return
  const rects = rangeRects(a.start, a.end)
  const first = rects[0]
  const last = rects[rects.length - 1]
  if (!first || !last) return
  put(startEl.value, rtlAt(a.start) ? first.right : first.left, first.top, null, first.height)
  put(endEl.value, rtlAt(a.end - 1) ? last.left : last.right, last.top, null, last.height)
}
function place() {
  const range = pending.value ?? selectedItem.value?.a
  if (range) placeAnchor(range)
  placeHandles()
  if (caretShown.value) placeCaret()
  if (popupOpen.value) popup.follow()
}
watch([pending, selectedItem, linesPad, () => props.variant, () => props.text, popupOpen], place, { flush: 'post' })

let observer: ResizeObserver | undefined
onMounted(() => {
  document.addEventListener('selectionchange', onSelectionchange)
  if (typeof ResizeObserver !== 'undefined' && boxEl.value) {
    observer = new ResizeObserver(place)
    observer.observe(boxEl.value)
  }
  place()
})
onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', onSelectionchange)
  observer?.disconnect()
  clearTimeout(settleTimer)
  clearTimeout(releaseTimer)
  onPointerupCleanup()
  endDrag(false)
})
function onPointerupCleanup() {
  for (const f of [onPointerup, onPopupRelease]) {
    window.removeEventListener('pointerup', f)
    window.removeEventListener('pointercancel', f)
  }
}

// ── Dragging an end ────────────────────────────────────────────────────────────────────────────

let drag: { edge: 'start' | 'end'; pointer: number; dx: number; dy: number; from: TextAnnotation } | null = null

function onHandleDown(e: PointerEvent, edge: 'start' | 'end') {
  const a = selectedItem.value?.a
  if (!a || drag || !editable.value || e.button !== 0) return
  e.preventDefault()
  const r = (edge === 'start' ? startEl : endEl).value!.getBoundingClientRect()
  // From where it was taken: the finger is on the knob, the text it means is on the line
  drag = { edge, pointer: e.pointerId, dx: r.left - e.clientX, dy: r.top + r.height / 2 - e.clientY, from: a }
  draft.value = { id: a.id, start: a.start, end: a.end }
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragUp)
  window.addEventListener('pointercancel', onDragCancel)
  window.addEventListener('keydown', onDragKey, true)
}
function onDragMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointer) return
  const at = offsetAt(e.clientX + drag.dx, e.clientY + drag.dy)
  if (at === null) return
  const { edge, from } = drag
  const raw = edge === 'start' ? [at, from.end] : [from.start, at]
  if (raw[0]! >= raw[1]!) return
  const snapped = snapTextRange(props.text, raw[0]!, raw[1]!, props.snap, t.lang)
  // The other end stays where it is, even in the middle of a word
  if (snapped) draft.value = { id: from.id, start: edge === 'start' ? snapped.start : from.start, end: edge === 'end' ? snapped.end : from.end }
}
function onDragUp(e: PointerEvent) { if (e.pointerId === drag?.pointer) endDrag(true) }
function onDragCancel(e: PointerEvent) { if (e.pointerId === drag?.pointer) endDrag(false) }
function onDragKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  endDrag(false)
}
function endDrag(commit: boolean) {
  if (!drag) return
  const d = draft.value
  drag = null
  draft.value = null
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragUp)
  window.removeEventListener('pointercancel', onDragCancel)
  window.removeEventListener('keydown', onDragKey, true)
  if (commit && d) patch(d.id, { start: d.start, end: d.end })
}

function scrollTo(id: string) {
  const a = items.value.find((x) => x.a.id === id)?.a
  const at = a && locate(a.start)
  // At once: a panel hanging from something out of sight closes
  at?.[0].parentElement?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}
// Chosen from the keyboard or by the app (a list of annotations beside the text): it may be out of view
watch(selected, (id) => { if (id != null) scrollTo(id) }, { flush: 'post' })

defineExpose({
  /** Annotates the current selection, or a range of the text; returns the annotation (null when there's nothing to) */
  annotate: (label: string, range?: { start: number; end: number }) => annotate(label, range),
  /** Deletes an annotation (or rejects a suggestion) */
  remove,
  /** Accepts a suggestion */
  accept,
  /** Rejects a suggestion */
  reject,
  /** Accepts every suggestion (with `overlap` off, those that fit) */
  acceptAll: () => { for (const s of [...suggestions.value]) accept(s.id) },
  /** Rejects every suggestion */
  rejectAll: () => { for (const s of [...suggestions.value]) reject(s.id) },
  /** Scrolls an annotation into view */
  scrollTo,
  /** Focuses the text */
  focus: (options?: FocusOptions) => textEl.value?.focus(options),
})
</script>

<template>
  <div ref="rootEl" class="m3-text-annotator" :class="{ 'opacity-38': disabled }" :aria-disabled="disabled || undefined">
    <MAnnotationLabels
      v-if="showLabels && labels.length"
      role="group"
      class="mb-4"
      :aria-label="t.textAnnotatorLabels"
      :labels="labelViews"
      :active="selectedItem?.a.label ?? activeLabel"
      :still="!editable"
      @mousedown="keepSelection"
      @pointerdown="onPopupPointerdown"
      @pick="pickLabel"
    />
    <div ref="boxEl" class="relative">
      <!-- One line on purpose: a space between tags would be part of the text -->
      <div ref="textEl" class="m3-annotated-text rounded-xs outline-offset-4 focus-visible:outline-2 focus-visible:outline-secondary" :style="{ '--m3-ta-pad': `${linesPad}px` }" role="textbox" aria-readonly="true" aria-multiline="true" :tabindex="disabled ? undefined : 0" :aria-label="label ?? t.textAnnotatorText" :aria-describedby="editable ? helpId : undefined" @pointerdown="onPointerdown" @click="onClick" @keydown="onKeydown" @focus="onFocus" @blur="onBlur"><component :is="d.items.length ? 'mark' : 'span'" v-for="d in drawn" :key="d.key" :data-s="d.key" :style="d.style" :title="d.title">{{ d.text }}<span v-for="x in d.tags" :key="x.a.id" class="m3-annotation-tag" :class="{ 'm3-annotation-tag-suggested': x.suggested }" aria-hidden="true" :data-tag-of="x.a.id" :data-tag="x.label.name" :style="{ '--m3-ta-color': colorOf(x.label.color) }" /></component></div>
      <span :id="helpId" class="sr-only">{{ t.textAnnotatorHelp }}</span>

      <span ref="anchorEl" class="pointer-events-none absolute top-0 left-0 -z-1" aria-hidden="true" />
      <span v-show="caretShown" ref="caretEl" class="m3-annotator-caret pointer-events-none absolute w-0.5 bg-primary" aria-hidden="true" />
      <template v-if="selectedItem && editable">
        <span
          v-for="edge in (['start', 'end'] as const)"
          :key="edge"
          :ref="(el) => { if (edge === 'start') startEl = el as HTMLElement | null; else endEl = el as HTMLElement | null }"
          class="m3-annotation-handle absolute"
          :class="[`m3-annotation-handle-${edge}`, draft ? 'pointer-events-none' : 'cursor-col-resize']"
          :style="{ '--m3-ta-color': colorOf(selectedItem.label.color) }"
          aria-hidden="true"
          @pointerdown="onHandleDown($event, edge)"
        />
      </template>
    </div>

    <MPortal>
      <Transition v-bind="DROPDOWN_TRANSITION">
        <div
          v-if="popupOpen"
          ref="popupEl"
          role="dialog"
          :aria-label="mode === 'pick' ? t.textAnnotatorPick : selectedItem?.label.name"
          class="fixed z-500 max-h-[60vh] max-w-80 overflow-auto p-3 shadow-elevation-2"
          :class="SELECT_PANEL_EXPRESSIVE"
          :style="popup.style.value"
          @mousedown="keepSelection"
          @pointerdown="onPopupPointerdown"
          @keydown="onPopupKeydown"
        >
          <slot v-if="pending" name="picker" :start="pending.start" :end="pending.end" :text="textOf(pending)" :annotate="(id: string) => annotate(id)" :close="close">
            <MAnnotationLabels :labels="labelViews" :active="activeLabel" @pick="(id: string) => annotate(id)" />
          </slot>
          <slot
            v-else-if="selectedItem"
            name="popover"
            :annotation="selectedItem.a"
            :label="selectedItem.label"
            :text="textOf(selectedItem.a)"
            :suggested="selectedItem.suggested"
            :update="(change: Partial<Omit<TextAnnotation, 'id'>>) => selectedItem && patch(selectedItem.a.id, change)"
            :remove="() => selectedItem && remove(selectedItem.a.id)"
            :accept="() => selectedItem && accept(selectedItem.a.id)"
            :reject="() => selectedItem && reject(selectedItem.a.id)"
            :close="close"
          >
            <div class="flex min-w-56 flex-col gap-3">
              <div v-if="selectedItem.suggested || !editable" class="flex items-center gap-2 px-1 text-body-medium text-on-surface">
                <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: colorOf(selectedItem.label.color) }" />
                <span class="font-medium">{{ selectedItem.label.name }}</span>
                <span v-if="selectedItem.suggested" class="text-on-surface-variant">
                  {{ t.textAnnotatorSuggested }}<template v-if="selectedItem.a.score != null"> · {{ format.percent(selectedItem.a.score) }}</template>
                </span>
              </div>
              <div v-if="selectedItem.suggested && editable" class="flex flex-wrap gap-2">
                <MButton icon="check" size="xs" @click="accept(selectedItem.a.id)">{{ t.textAnnotatorAccept }}</MButton>
                <MButton icon="close" size="xs" variant="outlined" @click="reject(selectedItem.a.id)">{{ t.textAnnotatorReject }}</MButton>
              </div>
              <template v-if="editable">
                <MAnnotationLabels :labels="labelViews" :active="selectedItem.a.label" @pick="(id: string) => selectedItem && patch(selectedItem.a.id, { label: id })" />
                <div v-if="!selectedItem.suggested" class="flex items-center gap-1">
                  <MTextField
                    v-if="notes"
                    class="min-w-0 flex-1"
                    :model-value="selectedItem.a.note ?? ''"
                    :label="t.textAnnotatorNote"
                    density="compact"
                    multiline
                    :rows="1"
                    auto-grow
                    :max-rows="5"
                    @update:model-value="(v: string | number) => selectedItem && patch(selectedItem.a.id, { note: String(v) || undefined })"
                  />
                  <MIconButton icon="delete" :label="t.textAnnotatorDelete" @click="remove(selectedItem.a.id)" />
                </div>
              </template>
              <p v-else-if="selectedItem.a.note" class="px-1 text-body-medium whitespace-pre-wrap text-on-surface-variant">{{ selectedItem.a.note }}</p>
            </div>
          </slot>
        </div>
      </Transition>
    </MPortal>
  </div>
</template>

<style>
/* The text's size and color in the base layer, so a consumer's text-* on the component wins */
@layer base {
  .m3-text-annotator {
    font-size: var(--text-body-large);
    color: var(--color-on-surface);
  }
}

.m3-annotated-text {
  /* Room between lines for the ones drawn under the words */
  line-height: calc(1.75em + var(--m3-ta-pad, 0px));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  -webkit-user-select: text;
  /* Each paragraph in the direction of its own text */
  unicode-bidi: plaintext;
  text-align: start;
  cursor: text;
}
.m3-annotated-text mark {
  color: inherit;
  background: none;
  cursor: pointer;
  /* Every line of a wrapped annotation is drawn whole */
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

/* The label's name comes from an attribute: generated content isn't in the text, so it's neither counted nor copied */
.m3-annotation-tag {
  margin-inline: 0.3em 0.15em;
  padding: 0.15em 0.45em;
  border-radius: 4px;
  font-size: 0.7em;
  font-weight: 500;
  white-space: nowrap;
  unicode-bidi: isolate;
  color: color-mix(in srgb, var(--m3-ta-color) 55%, var(--color-on-surface));
  background-color: color-mix(in srgb, var(--m3-ta-color) 24%, var(--color-surface));
  user-select: none;
  -webkit-user-select: none;
}
.m3-annotation-tag::after { content: attr(data-tag); }
.m3-annotation-tag-suggested {
  background-color: transparent;
  outline: 1px dashed var(--m3-ta-color);
  outline-offset: -1px;
}

.m3-annotator-caret { animation: m3-annotator-blink 1.1s steps(1) infinite; }
@keyframes m3-annotator-blink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .m3-annotator-caret { animation: none; }
}

/* A bar at the edge of the words with a knob, at the top of the start and the bottom of the end */
.m3-annotation-handle {
  --m3-ta-target: 28px;
  width: 0;
  touch-action: none;
}
.m3-annotation-handle::before {
  content: '';
  position: absolute;
  inset-block: 0;
  left: -1px;
  width: 2px;
  background-color: var(--m3-ta-color);
}
/* The knob, with a clear area around it that takes the press too */
.m3-annotation-handle::after {
  content: '';
  position: absolute;
  left: calc(var(--m3-ta-target) / -2);
  width: var(--m3-ta-target);
  height: var(--m3-ta-target);
  background: radial-gradient(circle, var(--m3-ta-color) 5.5px, var(--color-surface) 6px 7.5px, transparent 8px);
}
.m3-annotation-handle-start::after { top: calc(var(--m3-ta-target) / -2 - 4px); }
.m3-annotation-handle-end::after { bottom: calc(var(--m3-ta-target) / -2 - 4px); }
@media (pointer: coarse) {
  .m3-annotation-handle { --m3-ta-target: 48px; }
}
</style>

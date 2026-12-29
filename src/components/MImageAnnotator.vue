<script lang="ts">
import type { ImageAnnotation, ImageAnnotationLabel, ImageAnnotationType } from '../composables/imageAnnotations'

export type {
  ImageAnnotation, ImageAnnotationLabel, ImageAnnotationType, ImageBoxAnnotation, ImagePolygonAnnotation, ImagePointAnnotation, ImageFreehandAnnotation,
} from '../composables/imageAnnotations'

/** What a press on the image does: select and edit, pan, or draw one kind of annotation */
export type ImageAnnotationTool = 'select' | 'pan' | ImageAnnotationType
</script>

<script setup lang="ts">
/**
 * MImageAnnotator — marks things on an image: boxes (that can turn), polygons, points and freehand lines, each with a
 * label (class) and its color. For labeling datasets, reviewing photos and designs, marking damage or defects. Not an
 * M3 component; a plus built from M3 pieces (toolbar of icon toggles, filter chips, the theme's roles as class colors).
 * Physical like the other canvases: the image never mirrors in right-to-left pages.
 *
 * The `v-model` is an array of annotations in 0–1 coordinates over the image, so it doesn't depend on how large it's
 * shown. `annotationToPixels()`, `annotationsToYolo()`, `annotationsToCoco()` and their opposites convert it. It's
 * written once per finished change, not while dragging, and every change can be undone (Ctrl/⌘ + Z).
 *
 * - Box and freehand: drag. Point: click. Polygon: click each corner, then the first one, Enter or a double click.
 * - Select: click one (the smallest under the pointer), drag to move it, use its handles. On a polygon drag a corner,
 *   drag the dot between two to add one, double click or Alt + click one to remove it. On touch, tap one first.
 * - Ctrl/⌘ + wheel, a pinch or the buttons zoom; dragging the image, Space + drag or the middle button pan.
 * - Keyboard on the image: V, H, B, P, K, F pick a tool and 1 to 9 a label. With a drawing tool, arrows move a
 *   crosshair (Shift: further) and Enter marks: both corners of a box, each corner of a polygon (again in the same
 *   place to close it), the point, the start and end of a line. Tab goes through the annotations: Enter selects,
 *   arrows move, Ctrl/⌘ + arrows resize, [ and ] rotate, Delete deletes. Handles are focusable.
 * - `readonly` keeps selection, zoom and the popover: a viewer with notes.
 *
 * It's as tall as the image needs at its width, up to 70% of the window; give it a height to change that.
 *
 * @slot popover About the selected annotation, next to it: a comment, a form. Slot props: `annotation`, `update` (takes a patch), `remove`, `close`
 * @slot toolbar Replaces the toolbar's content. Slot props: `tool`, `setTool`, `tools`, `labels`, `activeLabel`, `setLabel`, `selected`, `remove`, `undo`, `redo`, `canUndo`, `canRedo`, `zoomIn`, `zoomOut`, `resetZoom`
 * @slot toolbar-end Added at the end of the built-in toolbar (a save button)
 * @slot list Replaces the list's content. Slot props: `annotations`, `selected`, `select`, `update`, `remove`, `labelOf`
 * @slot list-item The text of a row in the list. Slot props: `annotation`, `index`, `label`, `selected`
 * @slot tag The tag by an annotation. Slot props: `annotation`, `label`
 * @event update:modelValue The annotations, after each finished change
 * @event update:selected The selected annotation's id, or null
 * @event update:tool The tool changed
 * @event update:activeLabel The label new annotations get changed
 * @event create An annotation was drawn (after `update:modelValue`)
 * @event change One was moved, reshaped, relabeled or otherwise changed (after `update:modelValue`)
 * @event delete One was deleted (after `update:modelValue`)
 * @event load The image loaded: `{ width, height }`, its own size in px
 * @event error The image didn't load
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useSlots, watch } from 'vue'
import MChip from './MChip.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MButton from './MButton.vue'
import MTransformHandle from './_MTransformHandle.vue'
import { segmentColor } from '../composables/_colorRole'
import { onToolbarKey } from '../composables/_toolbarKeys'
import { useZoomPan, type ZoomPanViewport } from '../composables/_useZoomPan'
import {
  annotationAt, annotationBounds, annotationFromPixels, annotationId, annotationToPixels, toPoints,
  type ImageAnnotationInput, type ImageSize,
} from '../composables/imageAnnotations'
import {
  angleBetween, boxBounds, boxCenter, HANDLE_ANGLE, handleDirection, keepInside, limitResize, normalizeAngle, pointsBounds, resizeBox,
  resizeCursorAt, rotatePoint, simplifyPath, snapAngle, TRANSFORM_HANDLES, type Point2D, type TransformHandle, type TransformRect,
} from '../composables/transformGeometry'
import { vTooltip } from '../directives/vTooltip'
import { announce } from '../composables/useAnnounce'
import { formatMessage, useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The image: a URL, a File or a Blob */
    src?: string | Blob | null
    /** Text for people who can't see the image */
    alt?: string
    /** The annotations, in 0–1 coordinates (v-model) */
    modelValue?: ImageAnnotation[]
    /** The labels (classes) to choose from: `{ id, name?, color? }` */
    labels?: ImageAnnotationLabel[]
    /** The drawing tools offered */
    tools?: ImageAnnotationType[]
    /** Boxes can be turned */
    rotatable?: boolean
    /** Stay in the drawing tool after each annotation, to draw many in a row. Otherwise it goes back to `select` */
    keepTool?: boolean
    /** The smallest side of a box, in px of the image */
    minSize?: number
    /** How far it zooms in, as a multiple of the size that fits */
    maxZoom?: number
    /** What a plain wheel does (Ctrl/⌘ + wheel always zooms): zoom, pan while there's something to pan to, or scroll the page */
    wheel?: 'pan' | 'zoom' | 'page'
    /** Tags with the label's name: on every annotation, only the hovered and selected ones, or none */
    showTags?: 'always' | 'active' | 'never'
    /** The toolbar: tools, labels, undo, delete and zoom (only zoom when `readonly`) */
    toolbar?: boolean
    /** A list of the annotations, beside the image or under it where it's narrow */
    list?: boolean
    /** The image's width in px, when known: the space is right before it loads (and in server-rendered pages) */
    imageWidth?: number
    /** The image's height in px, when known */
    imageHeight?: number
    /** Accessible name of the annotator */
    label?: string
    /** Annotations can be selected but not drawn or changed */
    readonly?: boolean
    /** Only shows them */
    disabled?: boolean
  }>(),
  {
    src: null,
    alt: '',
    modelValue: undefined,
    labels: () => [],
    tools: () => ['box', 'polygon', 'point', 'freehand'],
    rotatable: false,
    keepTool: false,
    minSize: 4,
    maxZoom: 12,
    wheel: 'pan',
    showTags: 'always',
    toolbar: true,
    list: false,
    imageWidth: undefined,
    imageHeight: undefined,
    label: undefined,
    readonly: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [annotations: ImageAnnotation[]]
  create: [annotation: ImageAnnotation]
  change: [annotation: ImageAnnotation]
  delete: [annotation: ImageAnnotation]
  load: [size: ImageSize]
  error: []
}>()
/** The tool in use */
const tool = defineModel<ImageAnnotationTool>('tool', { default: 'select' })
/** The selected annotation's id */
const selected = defineModel<string | null>('selected', { default: null })
/** The label new annotations get (default: the first one) */
const activeLabel = defineModel<string | null>('activeLabel', { default: null })

const slots = useSlots()
const t = useLocale()
const root = ref<HTMLElement>()
const stage = ref<HTMLElement>()
const content = ref<HTMLElement>()

const editable = computed(() => !props.readonly && !props.disabled)
const mode = computed<ImageAnnotationTool>(() => (editable.value || tool.value === 'pan' ? tool.value : 'select'))
const drawing = computed(() => mode.value !== 'select' && mode.value !== 'pan')

// ── The image ──
const objectUrl = ref('')
const url = computed(() => (typeof props.src === 'string' ? props.src : objectUrl.value))
const loaded = shallowRef<ImageSize | null>(null)
const failed = ref(false)
const size = computed<ImageSize | null>(() =>
  loaded.value ?? (props.imageWidth && props.imageHeight ? { width: props.imageWidth, height: props.imageHeight } : null))
function revoke() {
  if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
  objectUrl.value = ''
}
function readBlob() {
  revoke()
  if (props.src && typeof props.src !== 'string') objectUrl.value = URL.createObjectURL(props.src)
}
watch(() => props.src, () => {
  loaded.value = null
  failed.value = false
  readBlob()
})
function onLoad(e: Event | { target: HTMLImageElement }) {
  const im = e.target as HTMLImageElement
  // An SVG without a size of its own reports 0
  loaded.value = im.naturalWidth && im.naturalHeight ? { width: im.naturalWidth, height: im.naturalHeight } : { width: 1000, height: 750 }
  failed.value = false
  emit('load', { ...loaded.value })
}
function onError() {
  failed.value = true
  emit('error')
}

// ── The view: zoom is screen px per px of the image ──
const view = shallowRef<ZoomPanViewport>({ x: 0, y: 0, zoom: 1 })
const stageSize = shallowRef<ImageSize>({ width: 0, height: 0 })
const panning = ref(false)
const spaceHeld = ref(false)
/** The pointer a drawing or a drag has taken from panning */
let taken = -1
function fitZoom() {
  const s = size.value
  const v = zp.viewSize()
  return s && v.width && v.height ? Math.min(v.width / s.width, v.height / s.height) : 1
}
const zp = useZoomPan({
  el: stage,
  content,
  minZoom: () => fitZoom(),
  maxZoom: () => fitZoom() * Math.max(1, props.maxZoom),
  wheel: () => props.wheel,
  bounds: () => 'contain',
  contentRect: () => (size.value ? { x: 0, y: 0, ...size.value } : null),
  home: () => 'fit',
  enabled: () => !props.disabled,
  doubleTap: () => !drawing.value,
  panPointer: (e, space) => e.button === 1 || (e.button === 0 && (space || !drawing.value)),
  canStart: (e) => e.pointerId !== taken,
  onSpaceHeld: (h) => { spaceHeld.value = h },
  onChange: (v) => { view.value = v },
  onPanning: (p) => { panning.value = p },
})
watch(size, () => nextTick(() => zp.refresh()))
let ro: ResizeObserver | null = null
onMounted(() => {
  readBlob()
  stageSize.value = zp.viewSize()
  // Loaded before hydration, so there was nobody to hear it
  const im = content.value?.querySelector('img')
  if (im?.complete && im.naturalWidth && !loaded.value) onLoad({ target: im })
  if (typeof ResizeObserver !== 'undefined' && stage.value) {
    ro = new ResizeObserver(() => {
      stageSize.value = zp.viewSize()
      // The size that fits changed: never smaller than it
      if (zp.viewport.zoom < fitZoom()) zp.setViewport(zp.viewport, { animate: false, source: 'resize' })
    })
    ro.observe(stage.value)
  }
})

const toImage = (clientX: number, clientY: number): Point2D => zp.toContent(clientX, clientY)
const toScreen = (p: Point2D): Point2D => ({ x: p.x * view.value.zoom + view.value.x, y: p.y * view.value.zoom + view.value.y })
const inImage = (p: Point2D): Point2D => {
  const s = size.value!
  return { x: Math.min(s.width, Math.max(0, p.x)), y: Math.min(s.height, Math.max(0, p.y)) }
}
const imageArea = (): TransformRect => ({ x: 0, y: 0, ...size.value! })

// ── The annotations ──
// Kept here too, so it works without a v-model and several changes in one tick add up
const annotations = shallowRef<readonly ImageAnnotation[]>(props.modelValue ?? [])
watch(() => props.modelValue, (v) => { if (v) annotations.value = v })
const byId = (id: string | null | undefined) => (id == null ? undefined : annotations.value.find((a) => a.id === id))
const current = computed(() => byId(selected.value) ?? null)

const labelOf = (a: ImageAnnotation) => props.labels.find((l) => l.id === a.label)
const labelName = (l?: ImageAnnotationLabel) => l?.name ?? l?.id ?? ''
function colorFor(labelId?: string) {
  const i = props.labels.findIndex((l) => l.id === labelId)
  return segmentColor(props.labels[i]?.color, Math.max(0, i))
}
const usedLabel = computed(() => activeLabel.value ?? props.labels[0]?.id)
const typeName = (type: ImageAnnotationType) => ({
  box: t.imageAnnotatorBox, polygon: t.imageAnnotatorPolygon, point: t.imageAnnotatorPoint, freehand: t.imageAnnotatorFreehand,
})[type]
const nameOf = (a: ImageAnnotation, index = annotations.value.findIndex((x) => x.id === a.id)) =>
  [labelName(labelOf(a)), index < 0 ? typeName(a.type) : `${typeName(a.type)} ${index + 1}`].filter(Boolean).join(', ')

// ── Changes and their history: by annotation, so undoing one leaves alone what the app changed on the others ──
interface Change { before: ImageAnnotation | null; after: ImageAnnotation | null; index: number }
interface Step { changes: Change[]; key: string; time: number }
const past = shallowRef<Step[]>([])
const future = shallowRef<Step[]>([])
const HISTORY = 100
/** Small changes of the same kind closer together than this are one step: held arrows, typing a note */
const MERGE_MS = 800

function applyChanges(changes: Change[], back: boolean) {
  const next = [...annotations.value]
  for (const c of back ? [...changes].reverse() : changes) {
    const to = back ? c.before : c.after
    const at = next.findIndex((a) => a.id === (c.before ?? c.after)!.id)
    if (!to) {
      if (at >= 0) next.splice(at, 1)
    } else if (at >= 0) next[at] = to
    else next.splice(Math.min(c.index, next.length), 0, to)
  }
  const focused = !!root.value?.contains(document.activeElement)
  annotations.value = next
  emit('update:modelValue', next)
  // What had the focus may be gone with it: the next Ctrl + Z still has to land here
  if (focused) nextTick(() => { if (root.value && !root.value.contains(document.activeElement)) stage.value?.focus({ preventScroll: true }) })
}
function commit(changes: Change[], key = '') {
  const now = Date.now()
  const last = past.value[past.value.length - 1]
  if (key && last?.key === key && now - last.time < MERGE_MS && last.changes.length === 1 && changes.length === 1) {
    past.value = [...past.value.slice(0, -1), { key, time: now, changes: [{ ...last.changes[0]!, after: changes[0]!.after }] }]
  } else {
    past.value = [...past.value, { changes, key, time: now }].slice(-HISTORY)
  }
  future.value = []
  applyChanges(changes, false)
}
const canUndo = computed(() => editable.value && past.value.length > 0)
const canRedo = computed(() => editable.value && future.value.length > 0)
function undo() {
  if (points.value) return void stepBack()
  const s = past.value[past.value.length - 1]
  if (!s || !editable.value) return
  past.value = past.value.slice(0, -1)
  future.value = [...future.value, s]
  applyChanges(s.changes, true)
}
function redo() {
  const s = future.value[future.value.length - 1]
  if (!s || !editable.value) return
  future.value = future.value.slice(0, -1)
  // Without its key: what comes next is a step of its own
  past.value = [...past.value, { ...s, key: '' }]
  applyChanges(s.changes, false)
}

/** Adds an annotation (0–1 coordinates; an id is made up without one) and returns its id */
function add(a: ImageAnnotationInput): string {
  const full = { ...a, id: a.id ?? annotationId() } as ImageAnnotation
  commit([{ before: null, after: full, index: annotations.value.length }])
  emit('create', full)
  return full.id
}
/** Changes some of an annotation's fields, e.g. `{ note }` or `{ label }` */
function update(id: string, patch: Partial<ImageAnnotation>) {
  const before = byId(id)
  if (!before) return
  replace(before, { ...before, ...patch, id } as ImageAnnotation, `${id}:${Object.keys(patch).sort().join()}`)
}
function replace(before: ImageAnnotation, after: ImageAnnotation, key = '') {
  commit([{ before, after, index: annotations.value.indexOf(before) }], key)
  emit('change', after)
}
/** Deletes an annotation */
function remove(id: string) {
  const before = byId(id)
  if (!before) return
  const name = nameOf(before)
  if (selected.value === id) selected.value = null
  commit([{ before, after: null, index: annotations.value.indexOf(before) }])
  emit('delete', before)
  announce(formatMessage(t.imageAnnotatorDeleted, { name }))
}
/** Deletes them all, as one undoable step */
function clear() {
  if (!annotations.value.length) return
  const all = [...annotations.value]
  selected.value = null
  commit(all.map((before, i) => ({ before, after: null, index: i })).reverse())
}
const canEdit = (a: ImageAnnotation | null | undefined): a is ImageAnnotation => !!a && editable.value && !a.locked

function removeSelected() {
  const a = current.value
  if (!canEdit(a)) return
  remove(a.id)
  stage.value?.focus({ preventScroll: true })
}
function select(id: string | null) {
  if (selected.value !== id) selected.value = id
}
function setLabel(id: string) {
  activeLabel.value = id
  const a = current.value
  if (canEdit(a) && a.label !== id) update(a.id, { label: id })
}
function setTool(next: ImageAnnotationTool) {
  tool.value = next
}
watch(mode, () => {
  cancelDrag()
  dropDraft()
})

// ── Drawing and editing, in px of the image ──
type Px = ImageAnnotation
/** What's shown instead of the annotation being changed, or on top while a new one is drawn */
const draft = shallowRef<Px | null>(null)
/** The corners of the polygon being drawn */
const points = shallowRef<Point2D[] | null>(null)
/** Where the next corner would go: the pointer, or the keyboard's crosshair */
const aim = shallowRef<Point2D | null>(null)
/** The keyboard's crosshair, and what it has started */
const crosshair = shallowRef<Point2D | null>(null)
let kbStart: Point2D | null = null
let kbLine: Point2D[] | null = null

function dropDraft() {
  draft.value = null
  points.value = null
  aim.value = null
  crosshair.value = null
  kbStart = null
  kbLine = null
}
const NEW = '\u0000new'
const base = () => ({ id: NEW, ...(usedLabel.value ? { label: usedLabel.value } : {}) })

function boxFrom(a: Point2D, b: Point2D, square = false): Px {
  let w = b.x - a.x
  let h = b.y - a.y
  if (square) {
    const s = size.value!
    const room = (d: number, from: number, len: number) => (d < 0 ? from : len - from)
    const side = Math.min(Math.max(Math.abs(w), Math.abs(h)), room(w, a.x, s.width), room(h, a.y, s.height))
    w = (w < 0 ? -1 : 1) * side
    h = (h < 0 ? -1 : 1) * side
  }
  return { ...base(), type: 'box', x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), width: Math.abs(w), height: Math.abs(h) }
}
/** Back to 0–1, without the noise of the divisions (0.35000000000000003): six decimals are far below a pixel */
function fromPx(px: Px): ImageAnnotation {
  const a = annotationFromPixels(px, size.value!)
  const r = (v: number) => Math.round(v * 1e6) / 1e6
  if (a.type === 'box') return { ...a, x: r(a.x), y: r(a.y), width: r(a.width), height: r(a.height), ...(a.rotation === undefined ? {} : { rotation: r(a.rotation) }) }
  if (a.type === 'point') return { ...a, x: r(a.x), y: r(a.y) }
  return { ...a, points: a.points.map(([x, y]) => [r(x), r(y)] as [number, number]) }
}
/** Keeps what was drawn, unless it's too small to be meant */
function create(px: Px) {
  if (px.type === 'box' && (px.width < props.minSize || px.height < props.minSize)) return
  const id = add({ ...fromPx(px), id: annotationId() })
  announce(formatMessage(t.imageAnnotatorCreated, { name: nameOf(byId(id)!) }))
  selected.value = id
  if (!props.keepTool) {
    tool.value = 'select'
    focusShape(id)
  }
}
function focusShape(id: string) {
  nextTick(() => {
    const el = [...(stage.value?.querySelectorAll<SVGElement>('[data-annotation]') ?? [])].find((n) => n.dataset.annotation === id)
    el?.focus({ preventScroll: true })
  })
}

const NEAR = 10
function addCorner(p: Point2D, touch = false) {
  const list = points.value ?? []
  const near = (q: Point2D, px: number) => Math.hypot(q.x - p.x, q.y - p.y) * view.value.zoom <= px
  if (list.length >= 3 && (near(list[0]!, touch ? 22 : NEAR) || near(list[list.length - 1]!, 3))) return closePolygon()
  if (list.length && near(list[list.length - 1]!, 3)) return
  points.value = [...list, p]
}
function closePolygon() {
  const list = points.value
  if (!list || list.length < 3) return
  dropDraft()
  create({ ...base(), type: 'polygon', points: list.map((p) => [p.x, p.y]) })
}
function stepBack() {
  const list = points.value
  if (!list) return
  points.value = list.length > 1 ? list.slice(0, -1) : null
}

function movedBy(a: Px, dx: number, dy: number): Px {
  const s = size.value!
  const b = annotationBoundsPx(a)
  const inside = keepInside({ ...b, x: b.x + dx, y: b.y + dy }, { x: 0, y: 0, ...s })
  const x = inside.x - b.x
  const y = inside.y - b.y
  if (a.type === 'box' || a.type === 'point') return { ...a, x: a.x + x, y: a.y + y }
  return { ...a, points: a.points.map(([px, py]) => [px + x, py + y] as [number, number]) }
}
function annotationBoundsPx(a: Px): TransformRect {
  if (a.type === 'box') return boxBounds(a)
  if (a.type === 'point') return { x: a.x, y: a.y, width: 0, height: 0 }
  return pointsBounds(toPoints(a.points))
}
function sizedBy(a: Px, h: TransformHandle, dx: number, dy: number, o: { lock?: boolean; center?: boolean } = {}): Px {
  if (a.type !== 'box') return a
  const opts = { minWidth: props.minSize, minHeight: props.minSize, ratio: o.lock ? a.width / a.height : null, fromCenter: o.center }
  return { ...a, ...limitResize(a, resizeBox(a, h, dx, dy, opts), h, imageArea(), { fromCenter: o.center, locked: o.lock }) }
}
function turnedTo(a: Px, rotation: number): Px {
  return a.type === 'box' ? keepInside({ ...a, rotation: normalizeAngle(rotation) }, imageArea()) : a
}
function withCorner(a: Px, i: number, p: Point2D): Px {
  if (a.type !== 'polygon') return a
  const q = inImage(p)
  return { ...a, points: a.points.map((v, j) => (j === i ? [q.x, q.y] : v)) }
}
function insertCorner(a: Px, after: number, p?: Point2D): Px {
  if (a.type !== 'polygon') return a
  const u = a.points[after]!
  const v = a.points[(after + 1) % a.points.length]!
  const q: [number, number] = p ? [p.x, p.y] : [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]
  return { ...a, points: [...a.points.slice(0, after + 1), q, ...a.points.slice(after + 1)] }
}
/** Saves an edit made in px */
function save(before: ImageAnnotation, px: Px, key = '') {
  const after = fromPx(px)
  if (JSON.stringify(after) !== JSON.stringify(fromPx(annotationToPixels(before, size.value!)))) replace(before, after, key)
}
function removeCorner(i: number) {
  const a = current.value
  if (!canEdit(a) || a.type !== 'polygon' || a.points.length <= 3) return
  replace(a, { ...a, points: a.points.filter((_, j) => j !== i) })
  const next = Math.min(i, a.points.length - 2)
  nextTick(() => stage.value?.querySelector<HTMLElement>(`[data-vertex="${next}"]`)?.focus({ preventScroll: true }))
}

// ── Pointers ──
interface Drag {
  kind: 'box' | 'freehand' | 'point' | 'corner' | 'move' | 'resize' | 'rotate' | 'vertex'
  pointerId: number
  type: string
  from: Point2D
  at: Point2D
  start: Point2D
  moved: boolean
  annotation?: ImageAnnotation
  px?: Px
  handle?: TransformHandle
  index?: number
  /** The corner was there before this press (a dot between two becomes one) */
  existing?: boolean
  line?: Point2D[]
}
let drag: Drag | null = null
const dragging = ref<Drag['kind'] | null>(null)
const hovered = ref<string | null>(null)
let ignoreClick = false
let lastCornerTap = { index: -1, time: 0 }
const tolerance = (touch: boolean) => (touch ? 14 : 5) / view.value.zoom
const ui = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-zoom-pan-ignore]')
const hit = (e: { clientX: number; clientY: number }, touch = false) =>
  (size.value ? annotationAt(annotations.value, toImage(e.clientX, e.clientY), size.value, tolerance(touch)) : null)

function onDown(e: PointerEvent) {
  taken = -1
  if (props.disabled || ui(e)) return
  const touch = e.pointerType === 'touch'
  if (drag) {
    if (touch && drag.type === 'touch') {
      // Two fingers: a zoom, whatever the first one had begun
      const { pointerId, at } = drag
      cancelDrag()
      zp.adoptTouch({ pointerId, clientX: at.x, clientY: at.y })
    } else taken = e.pointerId
    return
  }
  // The second finger of a pan
  if (touch && !e.isPrimary) return
  if (!size.value || !editable.value || mode.value === 'pan' || (!touch && (e.button !== 0 || spaceHeld.value))) return

  const p = toImage(e.clientX, e.clientY)
  crosshair.value = null
  kbStart = null
  kbLine = null
  const begin = (d: Partial<Drag> & { kind: Drag['kind'] }) => {
    taken = e.pointerId
    drag = {
      pointerId: e.pointerId, type: e.pointerType, from: { x: e.clientX, y: e.clientY }, at: { x: e.clientX, y: e.clientY },
      start: p, moved: false, ...d,
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancelled)
    window.addEventListener('keydown', onDragKey, true)
  }
  if (drawing.value) {
    const at = inImage(p)
    if (mode.value === 'polygon') {
      begin({ kind: 'corner' })
      aim.value = at
    } else if (mode.value === 'freehand') begin({ kind: 'freehand', start: at, line: [at] })
    else begin({ kind: mode.value as 'box' | 'point', start: at })
    return
  }
  const a = current.value
  const grip = (e.target as Element | null)?.closest?.<HTMLElement>('[data-grip]')
  if (grip && canEdit(a)) {
    const px = annotationToPixels(a, size.value)
    const name = grip.dataset.grip!
    if (name === 'rotate') return begin({ kind: 'rotate', annotation: a, px })
    if (name === 'vertex' || name === 'edge') {
      const i = Number(grip.dataset.vertex ?? grip.dataset.after)
      if (name === 'vertex') {
        if (e.altKey) {
          taken = e.pointerId
          skipClick()
          return removeCorner(i)
        }
        return begin({ kind: 'vertex', annotation: a, px, index: i, existing: true })
      }
      return begin({ kind: 'vertex', annotation: a, px: insertCorner(px, i, inImage(p)), index: i + 1 })
    }
    return begin({ kind: 'resize', annotation: a, px, handle: name as TransformHandle })
  }
  const under = hit(e, touch)
  // A finger on one that isn't selected may be panning; a tap selects it (onClick)
  if (!under || (touch && under.id !== selected.value)) return
  if (!touch) select(under.id)
  if (canEdit(under)) begin({ kind: 'move', annotation: under, px: annotationToPixels(under, size.value) })
}

function onMove(e: PointerEvent) {
  const d = drag
  if (!d || e.pointerId !== d.pointerId || !size.value) return
  d.at = { x: e.clientX, y: e.clientY }
  const p = toImage(e.clientX, e.clientY)
  if (!d.moved) {
    if (Math.hypot(d.at.x - d.from.x, d.at.y - d.from.y) < (d.type === 'touch' ? 6 : 3)) return
    d.moved = true
    dragging.value = d.kind
    document.body.style.userSelect = 'none'
  }
  const dx = p.x - d.start.x
  const dy = p.y - d.start.y
  if (d.kind === 'box') draft.value = boxFrom(d.start, inImage(p), e.shiftKey)
  else if (d.kind === 'corner') aim.value = inImage(p)
  else if (d.kind === 'point') draft.value = { ...base(), type: 'point', ...inImage(p) }
  else if (d.kind === 'freehand') {
    d.line!.push(inImage(p))
    draft.value = { ...base(), type: 'freehand', points: d.line!.map((q) => [q.x, q.y]) }
  } else if (d.kind === 'move') draft.value = movedBy(d.px!, dx, dy)
  else if (d.kind === 'resize') draft.value = sizedBy(d.px!, d.handle!, dx, dy, { lock: e.shiftKey, center: e.altKey })
  else if (d.kind === 'vertex') draft.value = withCorner(d.px!, d.index!, p)
  else if (d.kind === 'rotate' && d.px!.type === 'box') {
    const c = boxCenter(d.px!)
    const a = (d.px!.rotation ?? 0) + angleBetween(c, p) - angleBetween(c, d.start)
    draft.value = turnedTo(d.px!, e.shiftKey ? snapAngle(a, 15) : snapAngle(a, 45, 3))
  }
}
function onUp(e: PointerEvent) {
  const d = drag
  if (!d || e.pointerId !== d.pointerId) return
  const px = draft.value
  const touch = d.type === 'touch'
  endDrag()
  if (d.moved || (drawing.value && d.kind !== 'move')) skipClick()
  if (d.kind === 'corner') {
    addCorner(aim.value ?? d.start, touch)
    if (touch) aim.value = null
    return
  }
  draft.value = null
  if (d.kind === 'point') return create(px ?? { ...base(), type: 'point', ...d.start })
  if (d.kind === 'box') {
    // A click with the box tool picks what's there: nothing was drawn
    if (!d.moved) return select(hit(e, touch)?.id ?? null)
    if (px) create(px)
  } else if (d.kind === 'freehand') {
    if (!d.moved || !d.line) return
    const line = simplifyPath(d.line, 0.75 / view.value.zoom)
    create({ ...base(), type: 'freehand', points: line.map((q) => [q.x, q.y]) })
  } else if (d.annotation) {
    // Now, not on the press: the browser gives the focus to the image itself right after that
    if (d.kind === 'move') focusShape(d.annotation.id)
    if (d.kind === 'vertex' && !d.moved) {
      skipClick()
      if (d.existing) {
        const now = Date.now()
        if (lastCornerTap.index === d.index && now - lastCornerTap.time < 350) {
          lastCornerTap = { index: -1, time: 0 }
          removeCorner(d.index!)
        } else lastCornerTap = { index: d.index!, time: now }
        return
      }
      return save(d.annotation, d.px!)
    }
    if (px) save(d.annotation, px)
  }
}
function onCancelled(e: PointerEvent) {
  if (drag && e.pointerId === drag.pointerId) cancelDrag()
}
function onDragKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  cancelDrag()
}
function endDrag() {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancelled)
  window.removeEventListener('keydown', onDragKey, true)
  if (drag?.moved) document.body.style.userSelect = ''
  drag = null
  dragging.value = null
}
/** Drops the drag in progress; what it was changing goes back to how it was */
function cancelDrag() {
  if (!drag) return
  endDrag()
  draft.value = null
  aim.value = null
}
/** The click a drawing ends with isn't one on whatever lies there */
function skipClick() {
  ignoreClick = true
  setTimeout(() => { ignoreClick = false })
}
function onClick(e: MouseEvent) {
  if (ignoreClick || props.disabled || ui(e) || mode.value !== 'select' || (e.target as Element).closest?.('[data-grip]')) return
  // A screen reader's click lands on the annotation itself, the pointer's never does
  const own = (e.target as Element).closest('[data-annotation]') as SVGElement | null
  const a = own ? byId(own.dataset.annotation) : hit(e, (e as PointerEvent).pointerType === 'touch')
  select(a?.id ?? null)
  if (a) focusShape(a.id)
}
function onHover(e: PointerEvent) {
  if (props.disabled || e.pointerType === 'touch') return
  if (points.value && size.value && !drag) aim.value = inImage(toImage(e.clientX, e.clientY))
  if (!drag) hovered.value = mode.value === 'select' && !ui(e) ? hit(e)?.id ?? null : null
}
function onLeave() {
  hovered.value = null
  if (!drag && !crosshair.value) aim.value = null
}

// Chrome ignores touch-action on SVG shapes: hold the page still ourselves while a finger draws
const onTouchMove = (e: TouchEvent) => { if (drag && e.cancelable) e.preventDefault() }
let touchEl: HTMLElement | undefined
onMounted(() => {
  touchEl = stage.value
  touchEl?.addEventListener('touchmove', onTouchMove, { passive: false })
})
onBeforeUnmount(() => {
  touchEl?.removeEventListener('touchmove', onTouchMove)
  ro?.disconnect()
  popRo?.disconnect()
  endDrag()
  revoke()
})

// ── Keyboard ──
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const TOOL_KEYS: Record<string, ImageAnnotationTool> = { v: 'select', h: 'pan', b: 'box', p: 'polygon', k: 'point', f: 'freehand' }
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

function onRootKey(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !editable.value || (e.target as Element).closest?.(TYPING)) return
  const k = e.key.toLowerCase()
  if (k === 'z') {
    if (e.shiftKey) redo()
    else undo()
  } else if (k === 'y') redo()
  else return
  e.preventDefault()
  // An app-wide undo mustn't also run
  e.stopPropagation()
}

function onStageKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  if (props.disabled) return
  if (el.closest('[data-annotator-popover]')) {
    // Back from the popover to what it's about
    if (e.key === 'Escape' && selected.value) {
      used(e)
      focusShape(selected.value)
    }
    return
  }
  if (ui(e) || !size.value || el.closest(TYPING)) return
  if (stageKey(e, el)) used(e)
}
function used(e: KeyboardEvent) {
  e.preventDefault()
  // useZoomPan listens on the same element, after this: the arrow it moved with mustn't pan too
  e.stopImmediatePropagation()
}
function stageKey(e: KeyboardEvent, el: HTMLElement): boolean {
  const arrow = ARROWS[e.key]
  const ctrl = e.ctrlKey || e.metaKey
  /** One px on screen, but never less than the image can show; Shift, ten */
  const k = Math.max(1 / view.value.zoom, 0.5) * (e.shiftKey ? 10 : 1)

  if (drawing.value && el === stage.value && !ctrl && !e.altKey && drawKey(e, arrow)) return true

  const grip = el.dataset.grip
  const a = current.value
  if (grip && canEdit(a)) return gripKey(e, a, grip, el, arrow, k)

  const own = el.dataset.annotation
  if (own !== undefined) {
    if (e.key === 'Enter' || (e.key === ' ' && !drawing.value)) {
      if (own === selected.value) {
        popEl.value?.querySelector<HTMLElement>('input, textarea, select, button, a[href], [tabindex]:not([tabindex="-1"])')?.focus()
      } else {
        select(own)
        announceSelected(own)
      }
      return true
    }
    if (a && own === a.id && canEdit(a)) {
      const px = annotationToPixels(a, size.value!)
      if (arrow && !e.altKey) {
        if (!ctrl) save(a, movedBy(px, arrow[0] * k, arrow[1] * k), `${a.id}:move`)
        else if (px.type === 'box') resizeByKey(a, px, arrow[0] ? 'right' : 'bottom', arrow, k)
        else return false
        return true
      }
      if (!ctrl && !e.altKey && props.rotatable && px.type === 'box' && '[]{}'.includes(e.key)) {
        save(a, turnedTo(px, (px.rotation ?? 0) + ('[{'.includes(e.key) ? -1 : 1) * (e.shiftKey ? 15 : 1)), `${a.id}:rotate`)
        return true
      }
    }
  }
  if (ctrl || e.altKey) return false
  if (e.key === 'Escape') {
    if (points.value || kbStart || kbLine) dropDraft()
    else if (drawing.value) tool.value = 'select'
    else if (selected.value != null) {
      select(null)
      if (own === undefined) stage.value?.focus({ preventScroll: true })
    } else return false
    return true
  }
  if (!editable.value) return false
  if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit(a)) {
    removeSelected()
    return true
  }
  const next = TOOL_KEYS[e.key.toLowerCase()]
  if (next && (next === 'select' || next === 'pan' || props.tools.includes(next))) {
    tool.value = next
    // The crosshair is the image's own: from an annotation, go there
    if (next !== 'select' && next !== 'pan') stage.value?.focus({ preventScroll: true })
    return true
  }
  const label = /^[1-9]$/.test(e.key) ? props.labels[Number(e.key) - 1] : undefined
  if (!label) return false
  setLabel(label.id)
  announce(labelName(label))
  return true
}
function announceSelected(id: string) {
  const a = byId(id)
  if (a) announce([nameOf(a), a.note].filter(Boolean).join('. '))
}
/** Arrows along the box's own axes, as it's turned */
function resizeByKey(a: ImageAnnotation, px: Px, h: TransformHandle, arrow: [number, number], k: number, center = false) {
  const d = rotatePoint({ x: arrow[0] * k, y: arrow[1] * k }, px.type === 'box' ? px.rotation ?? 0 : 0)
  save(a, sizedBy(px, h, d.x, d.y, { center }), `${a.id}:${h}`)
}
function gripKey(e: KeyboardEvent, a: ImageAnnotation, grip: string, el: HTMLElement, arrow: [number, number] | undefined, k: number): boolean {
  const px = annotationToPixels(a, size.value!)
  if (e.key === 'Escape') {
    focusShape(a.id)
    return true
  }
  if (e.ctrlKey || e.metaKey) return false
  if (grip === 'vertex' && px.type === 'polygon') {
    const i = Number(el.dataset.vertex)
    const v = px.points[i]
    if (arrow && v) save(a, withCorner(px, i, { x: v[0] + arrow[0] * k, y: v[1] + arrow[1] * k }), `${a.id}:v${i}`)
    else if (e.key === 'Delete' || e.key === 'Backspace') removeCorner(i)
    else return false
    return true
  }
  if (grip === 'edge') {
    if (e.key !== 'Enter' && e.key !== ' ') return false
    const i = Number(el.dataset.after)
    save(a, insertCorner(px, i))
    nextTick(() => stage.value?.querySelector<HTMLElement>(`[data-vertex="${i + 1}"]`)?.focus({ preventScroll: true }))
    return true
  }
  if (!arrow || px.type !== 'box') return false
  if (grip === 'rotate') {
    save(a, turnedTo(px, (px.rotation ?? 0) + (arrow[0] || -arrow[1]) * (e.shiftKey ? 15 : 1)), `${a.id}:rotate`)
    return true
  }
  const h = grip as TransformHandle
  const { sx, sy } = handleDirection(h)
  if (arrow[0] ? !sx : !sy) return false
  resizeByKey(a, px, h, arrow, k, e.altKey)
  return true
}
/** Drawing several in a row, the crosshair goes on from where it was */
function again(at: Point2D) {
  if (props.keepTool) crosshair.value = at
}
/** Drawing without a pointer: arrows aim, Enter or Space marks */
function drawKey(e: KeyboardEvent, arrow?: [number, number]): boolean {
  const s = zp.viewSize()
  const now = crosshair.value ?? inImage({ x: (s.width / 2 - view.value.x) / view.value.zoom, y: (s.height / 2 - view.value.y) / view.value.zoom })
  if (arrow) {
    const k = (e.shiftKey ? 40 : 8) / view.value.zoom
    // The first arrow only shows it, in the middle of what's in view
    const p = crosshair.value ? inImage({ x: now.x + arrow[0] * k, y: now.y + arrow[1] * k }) : now
    crosshair.value = p
    if (points.value) aim.value = p
    if (kbStart) draft.value = boxFrom(kbStart, p)
    if (kbLine) {
      kbLine.push(p)
      draft.value = { ...base(), type: 'freehand', points: kbLine.map((q) => [q.x, q.y]) }
    }
    const at = toScreen(p)
    // Keep it in view when zoomed in
    const dx = at.x < 24 ? 24 - at.x : at.x > s.width - 24 ? s.width - 24 - at.x : 0
    const dy = at.y < 24 ? 24 - at.y : at.y > s.height - 24 ? s.height - 24 - at.y : 0
    if (dx || dy) zp.panBy(dx, dy, { animate: false, source: 'keyboard' })
    announce(`${Math.round((p.x / size.value!.width) * 100)}%, ${Math.round((p.y / size.value!.height) * 100)}%`)
    return true
  }
  // Without the crosshair, Space is held to pan
  if (e.key === 'Enter' || (e.key === ' ' && crosshair.value)) {
    if (e.repeat) return true
    if (!crosshair.value) {
      crosshair.value = now
      // Enter also closes a polygon drawn with the pointer
      if (points.value && points.value.length >= 3) closePolygon()
      return true
    }
    if (mode.value === 'point') {
      dropDraft()
      create({ ...base(), type: 'point', ...now })
      again(now)
    } else if (mode.value === 'polygon') {
      addCorner(now)
      if (!points.value) again(now)
      else announce(formatMessage(t.imageAnnotatorCorners, { count: points.value.length }))
    } else if (mode.value === 'box') {
      if (!kbStart) kbStart = now
      else {
        const px = boxFrom(kbStart, now)
        dropDraft()
        create(px)
        again(now)
      }
    } else if (!kbLine) kbLine = [now]
    else {
      const line = simplifyPath(kbLine, 0.5 / view.value.zoom)
      dropDraft()
      if (line.length > 1) create({ ...base(), type: 'freehand', points: line.map((q) => [q.x, q.y]) })
    }
    return true
  }
  if (e.key === 'Backspace' && points.value) {
    stepBack()
    return true
  }
  return false
}
// Tabbing to an annotation out of view brings it into view
function onShapeFocus(e: FocusEvent, id: string) {
  let keyboard = true
  try { keyboard = (e.target as Element).matches(':focus-visible') } catch { /* old engines */ }
  if (keyboard) reveal(id)
}

// ── View methods ──
const zoomIn = () => zp.zoomIn()
const zoomOut = () => zp.zoomOut()
const resetZoom = () => zp.reset()
/** Pans to an annotation if it isn't all in view */
function reveal(id: string) {
  const a = byId(id)
  const s = size.value
  const v = stageSize.value
  if (!a || !s || !v.width) return
  const b = annotationBounds(a, s)
  const p = toScreen(b)
  const q = toScreen({ x: b.x + b.width, y: b.y + b.height })
  if (p.x < 0 || p.y < 0 || q.x > v.width || q.y > v.height) zp.panTo(boxCenter(b))
}
/** Zooms to an annotation */
function zoomTo(id: string) {
  const a = byId(id)
  if (!a || !size.value) return
  const b = annotationBounds(a, size.value)
  const pad = Math.max(b.width, b.height, Math.min(size.value.width, size.value.height) * 0.1) * 0.25
  zp.fit({ rect: { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad } })
}
defineExpose({
  undo, redo, add, update, remove, clear, zoomIn, zoomOut, resetZoom, zoomTo, reveal,
  /** Drops what's being drawn or dragged */
  cancel: () => { cancelDrag(); dropDraft() },
  focus: () => stage.value?.focus(),
  /** The image's own size in px, null until it loads */
  getImageSize: () => size.value,
})

// ── Drawing the shapes ──
const pixels = computed(() => (size.value ? annotations.value.map((a) => annotationToPixels(a, size.value!)) : []))
const pathOf = (pts: readonly (readonly [number, number])[], close: boolean) => (pts.length ? `M${pts.map(([x, y]) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}` : '')
const outlineOf = (a: Px): string => {
  if (a.type === 'point') return ''
  if (a.type !== 'box') return pathOf(a.points, a.type === 'polygon')
  const { x, y, width: w, height: h } = a
  return pathOf([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true)
}
const turnOf = (a: Px) => {
  if (a.type !== 'box' || !a.rotation) return undefined
  const c = boxCenter(a)
  return `rotate(${a.rotation} ${c.x} ${c.y})`
}
const shapes = computed(() => pixels.value.map((px, index) => {
  const a = draft.value?.id === px.id ? draft.value : px
  return { a, index, color: colorFor(a.label), d: outlineOf(a), turn: turnOf(a) }
}).filter((s) => !s.a.hidden))
const fresh = computed(() => {
  const a = draft.value?.id === NEW ? draft.value : null
  return a && { a, color: colorFor(a.label), d: outlineOf(a) }
})
const polygonDraft = computed(() => {
  const pts = points.value
  if (!pts) return null
  const next = aim.value
  return { d: pathOf([...pts, ...(next ? [next] : [])].map((p) => [p.x, p.y] as const), false), pts, color: colorFor(usedLabel.value), first: pts.length >= 3 }
})
const groupTransform = computed(() => `translate(${view.value.x} ${view.value.y}) scale(${view.value.zoom})`)
const pinTransform = (p: Point2D) => `translate(${p.x} ${p.y}) scale(${1 / view.value.zoom})`

const tags = computed(() => {
  if (props.showTags === 'never') return []
  const v = stageSize.value
  return shapes.value.flatMap(({ a, color }) => {
    const label = labelOf(a)
    if ((!label && !slots.tag) || (props.showTags === 'active' && a.id !== hovered.value && a.id !== selected.value)) return []
    const b = annotationBoundsPx(a)
    const p = toScreen(b)
    const q = toScreen({ x: b.x + b.width, y: b.y + b.height })
    if (v.width && (q.x < 0 || q.y < 0 || p.x > v.width || p.y > v.height)) return []
    const pin = a.type === 'point'
    // Over the shape, or just inside when that's past the top
    const y = pin ? p.y - 12 : p.y < 28 ? Math.max(p.y, 0) + 4 : p.y - 26
    return [{ a, label, color, style: { transform: `translate(${Math.max(p.x + (pin ? 14 : 0), 2)}px, ${y}px)` } }]
  })
})

const grips = computed(() => {
  const a = current.value
  if (!a || !canEdit(a) || a.hidden || mode.value !== 'select' || !size.value) return []
  const px = draft.value?.id === a.id ? draft.value : annotationToPixels(a, size.value)
  const at = (p: Point2D) => {
    const s = toScreen(p)
    return { left: `${s.x}px`, top: `${s.y}px` }
  }
  if (px.type === 'box') {
    const c = boxCenter(px)
    const rot = px.rotation ?? 0
    const w = px.width * view.value.zoom
    const h = px.height * view.value.zoom
    const spot = (sx: number, sy: number, out = 0) =>
      at(rotatePoint({ x: c.x + (sx * px.width) / 2, y: c.y + (sy * px.height) / 2 + (sy * out) / view.value.zoom }, rot, c))
    const list = TRANSFORM_HANDLES.flatMap((name) => {
      const { sx, sy } = handleDirection(name)
      if ((!sx && w < 48) || (!sy && h < 48)) return []
      const angle = HANDLE_ANGLE[name] + rot
      const sideways = Math.abs(Math.cos((angle * Math.PI) / 180))
      return [{
        key: name, grip: name, label: GRIP_LABEL[name](), cursor: resizeCursorAt(angle), style: spot(sx, sy),
        // The pills only come upright: on a box turned to a slant its sides get dots
        kind: sx && sy ? 'corner' as const : sideways > 0.95 ? 'down' as const : sideways < 0.3 ? 'across' as const : 'corner' as const,
        room: (sx && sy ? Math.min(w, h) : sx ? h : w) / (sx && sy ? 2 : 3), aria: { role: 'button' },
      }]
    })
    if (!props.rotatable) return list
    // Over its top, or under its bottom when that's out of view
    const v = stageSize.value
    const above = spot(0, -1, 28)
    const outside = !!v.width && (parseFloat(above.left) < 8 || parseFloat(above.top) < 8 || parseFloat(above.left) > v.width - 8 || parseFloat(above.top) > v.height - 8)
    return [...list, {
      key: 'rotate', grip: 'rotate', label: t.transformBoxRotate, cursor: 'grab', style: outside ? spot(0, 1, 28) : above, kind: 'turn' as const, room: 48,
      aria: { role: 'slider', 'aria-valuemin': -180, 'aria-valuemax': 180, 'aria-valuenow': Math.round(rot), 'aria-valuetext': `${Math.round(rot)}°` },
    }]
  }
  if (px.type !== 'polygon') return []
  const n = px.points.length
  return [
    ...px.points.flatMap((p, i) => {
      const q = px.points[(i + 1) % n]!
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) * view.value.zoom
      return len < 40 ? [] : [{
        key: `e${i}`, grip: 'edge', after: i, label: formatMessage(t.imageAnnotatorAddCorner, { n: i + 1 }), cursor: 'copy', kind: 'add' as const, room: len / 3,
        style: at({ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }), aria: { role: 'button' },
      }]
    }),
    ...px.points.map((p, i) => ({
      key: `v${i}`, grip: 'vertex', vertex: i, label: formatMessage(t.imageAnnotatorCorner, { n: i + 1 }), cursor: 'move', kind: 'corner' as const, room: 28,
      style: at({ x: p[0], y: p[1] }), aria: { role: 'button' },
    })),
  ] as { key: string; grip: string; label: string; cursor: string; kind: 'corner' | 'add'; room: number; style: { left: string; top: string }; after?: number; vertex?: number; aria: Record<string, string | number> }[]
})
const GRIP_LABEL: Record<TransformHandle, () => string> = {
  top: () => t.transformBoxTop, right: () => t.transformBoxRight, bottom: () => t.transformBoxBottom, left: () => t.transformBoxLeft,
  'top-left': () => t.transformBoxTopLeft, 'top-right': () => t.transformBoxTopRight,
  'bottom-right': () => t.transformBoxBottomRight, 'bottom-left': () => t.transformBoxBottomLeft,
}

// ── The popover: under the annotation, over it, or beside it, always inside the image's frame ──
const popEl = ref<HTMLElement>()
const popSize = shallowRef<ImageSize>({ width: 0, height: 0 })
let popRo: ResizeObserver | null = null
watch(popEl, (el) => {
  popRo?.disconnect()
  if (!el) return
  const measure = () => { popSize.value = { width: el.offsetWidth, height: el.offsetHeight } }
  measure()
  if (typeof ResizeObserver === 'undefined') return
  popRo = new ResizeObserver(measure)
  popRo.observe(el)
}, { flush: 'post' })
const popStyle = computed(() => {
  const a = current.value
  if (!a || a.hidden || !size.value) return null
  const v = stageSize.value
  const b = annotationBounds(a, size.value)
  const p = toScreen(b)
  const q = toScreen({ x: b.x + b.width, y: b.y + b.height })
  if (v.width && (q.x < 0 || q.y < 0 || p.x > v.width || p.y > v.height)) return null
  const { width: w, height: h } = popSize.value
  const fit = (x: number, len: number, room: number) => Math.max(8, Math.min(x, room - len - 8))
  let x = fit((p.x + q.x) / 2 - w / 2, w, v.width)
  let y = q.y + 16
  if (y + h > v.height - 8) {
    if (p.y - 16 - h >= 8) y = p.y - 16 - h
    else {
      y = fit((p.y + q.y) / 2 - h / 2, h, v.height)
      if (q.x + 16 + w <= v.width - 8) x = q.x + 16
      else if (p.x - 16 - w >= 8) x = p.x - 16 - w
      else y = fit(q.y + 16, h, v.height)
    }
  }
  return { transform: `translate(${x}px, ${y}px)` }
})

// ── Toolbar and list ──
const ICONS: Record<ImageAnnotationTool, string> = {
  select: 'arrow_selector_tool', pan: 'pan_tool', box: 'crop_square', polygon: 'pentagon', point: 'location_on', freehand: 'draw',
}
const toolList = computed<ImageAnnotationTool[]>(() => (editable.value ? ['select', 'pan', ...props.tools] : []))
const toolLabel = (x: ImageAnnotationTool) => (x === 'select' ? t.imageAnnotatorSelect : x === 'pan' ? t.imageAnnotatorPan : typeName(x))
const canZoomOut = computed(() => view.value.zoom > fitScale.value * 1.001)
const canZoomIn = computed(() => view.value.zoom < fitScale.value * Math.max(1, props.maxZoom) * 0.999)
const fitScale = computed(() => {
  const s = size.value
  const v = stageSize.value
  return s && v.width && v.height ? Math.min(v.width / s.width, v.height / s.height) : 1
})
/** The label the chips show as chosen: the selected annotation's, else the one new annotations get */
const shownLabel = computed(() => (current.value ? current.value.label : usedLabel.value))
const toolbarEl = ref<HTMLElement>()
const onToolbarKeydown = (e: KeyboardEvent) => { onToolbarKey(e, toolbarEl.value) }
function pickFromList(id: string) {
  select(id)
  reveal(id)
}
function removeFromList(id: string) {
  remove(id)
  // The row that had the focus is gone
  nextTick(() => root.value?.querySelector<HTMLElement>('[data-annotator-list] button')?.focus())
}
const frame = computed(() => (size.value ? `${size.value.width} / ${size.value.height}` : '4 / 3'))
</script>

<template>
  <div
    ref="root"
    class="m3-image-annotator"
    :data-readonly="readonly ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
    @keydown="onRootKey"
  >
    <div
      v-if="toolbar && !disabled"
      ref="toolbarEl"
      role="toolbar"
      :aria-label="t.imageAnnotatorTools"
      class="flex flex-wrap items-center gap-x-1 gap-y-2"
      @keydown="onToolbarKeydown"
    >
      <slot
        name="toolbar"
        :tool="mode" :set-tool="setTool" :tools="toolList" :labels="labels" :active-label="shownLabel" :set-label="setLabel" :selected="current"
        :remove="removeSelected" :undo="undo" :redo="redo" :can-undo="canUndo" :can-redo="canRedo" :zoom-in="zoomIn" :zoom-out="zoomOut" :reset-zoom="resetZoom"
      >
        <MIconButton
          v-for="x in toolList"
          :key="x"
          :icon="ICONS[x]"
          :label="toolLabel(x)"
          v-tooltip="toolLabel(x)"
          variant="standard"
          :checked="mode === x"
          :data-tool="x"
          @click="setTool(x)"
        />
        <template v-if="editable">
          <span class="mx-1 h-6 w-px bg-outline-variant" aria-hidden="true" />
          <MIconButton icon="undo" :label="t.undo" v-tooltip="t.undo" :disabled="!canUndo && !points" @click="undo" />
          <MIconButton icon="redo" :label="t.redo" v-tooltip="t.redo" :disabled="!canRedo" @click="redo" />
          <MIconButton icon="delete" :label="t.imageAnnotatorDelete" v-tooltip="t.imageAnnotatorDelete" :disabled="!canEdit(current)" @click="removeSelected" />
        </template>
        <span v-if="editable" class="mx-1 h-6 w-px bg-outline-variant" aria-hidden="true" />
        <MIconButton icon="zoom_out" :label="t.zoomOut" v-tooltip="t.zoomOut" :disabled="!canZoomOut" @click="zoomOut" />
        <MIconButton icon="zoom_in" :label="t.zoomIn" v-tooltip="t.zoomIn" :disabled="!canZoomIn" @click="zoomIn" />
        <MIconButton icon="fit_screen" :label="t.zoomReset" v-tooltip="t.zoomReset" :disabled="!canZoomOut" @click="resetZoom" />
        <slot name="toolbar-end" />
        <div v-if="editable && labels.length" role="group" :aria-label="t.imageAnnotatorLabels" class="flex basis-full flex-wrap gap-2">
          <MChip
            v-for="l in labels"
            :key="l.id"
            type="filter"
            :selected="shownLabel === l.id"
            :data-label="l.id"
            @click="setLabel(l.id)"
          >
            <span class="inline-flex items-center gap-2">
              <span class="size-3 shrink-0 rounded-full" :style="{ background: colorFor(l.id) }" aria-hidden="true" />
              {{ labelName(l) }}
            </span>
          </MChip>
        </div>
      </slot>
    </div>

    <div class="m3-image-annotator-main">
      <div
        ref="stage"
        class="m3-image-annotator-stage"
        role="group"
        :aria-label="label ?? t.imageAnnotatorLabel"
        :aria-description="editable ? t.imageAnnotatorHelp : undefined"
        :tabindex="disabled ? undefined : 0"
        data-m3-focus-ring=""
        :data-mode="mode"
        :data-over="hovered && editable && !drawing ? '' : undefined"
        :data-hand="spaceHeld || mode === 'pan' || (mode === 'select' && canZoomOut) ? '' : undefined"
        :data-panning="panning ? '' : undefined"
        :style="{ aspectRatio: frame }"
        @pointerdown="onDown"
        @pointermove="onHover"
        @pointerleave="onLeave"
        @click="onClick"
        @keydown="onStageKey"
      >
        <div ref="content" class="m3-image-annotator-content" :style="size ? { width: `${size.width}px`, height: `${size.height}px` } : undefined">
          <img v-if="url" v-show="!failed" :src="url" :alt="alt" draggable="false" @load="onLoad" @error="onError">
        </div>

        <svg v-if="size" class="m3-image-annotator-shapes">
          <g :transform="groupTransform">
            <g v-bind="shapes.length ? { role: 'listbox', 'aria-label': t.imageAnnotatorList } : {}">
              <g
                v-for="s in shapes"
                :key="s.a.id"
                class="m3-image-annotator-shape"
                role="option"
                :tabindex="disabled ? undefined : 0"
                :aria-selected="s.a.id === selected"
                :aria-label="[nameOf(s.a, s.index), s.a.note].filter(Boolean).join('. ')"
                :data-annotation="s.a.id"
                :data-type="s.a.type"
                :data-selected="s.a.id === selected ? '' : undefined"
                :data-hovered="s.a.id === hovered ? '' : undefined"
                :style="{ '--m3-ia-color': s.color }"
                @focus="onShapeFocus($event, s.a.id)"
              >
                <g v-if="s.a.type === 'point'" :transform="pinTransform(s.a)">
                  <circle class="m3-image-annotator-halo" r="8" />
                  <circle class="m3-image-annotator-pin" r="7" />
                </g>
                <template v-else>
                  <path class="m3-image-annotator-halo" :d="s.d" :transform="s.turn" />
                  <path class="m3-image-annotator-line" :d="s.d" :transform="s.turn" />
                </template>
              </g>
            </g>
            <g v-if="fresh" class="m3-image-annotator-shape" data-selected data-draft :data-type="fresh.a.type" :style="{ '--m3-ia-color': fresh.color }" aria-hidden="true">
              <circle v-if="fresh.a.type === 'point'" class="m3-image-annotator-pin" r="7" :transform="pinTransform(fresh.a)" />
              <template v-else>
                <path class="m3-image-annotator-halo" :d="fresh.d" />
                <path class="m3-image-annotator-line" :d="fresh.d" />
              </template>
            </g>
            <g v-if="polygonDraft" class="m3-image-annotator-shape" data-selected data-draft data-type="polygon" :style="{ '--m3-ia-color': polygonDraft.color }" aria-hidden="true">
              <path class="m3-image-annotator-halo" :d="polygonDraft.d" />
              <path class="m3-image-annotator-line" :d="polygonDraft.d" />
              <circle
                v-for="(p, i) in polygonDraft.pts"
                :key="i"
                class="m3-image-annotator-corner"
                :data-first="i === 0 && polygonDraft.first ? '' : undefined"
                :r="i === 0 && polygonDraft.first ? 7 : 4"
                :transform="pinTransform(p)"
              />
            </g>
            <g v-if="crosshair" class="m3-image-annotator-crosshair" :transform="pinTransform(crosshair)" aria-hidden="true">
              <path d="M-14 0H14M0 -14V14" />
              <path d="M-14 0H14M0 -14V14" />
            </g>
          </g>
        </svg>

        <div class="m3-image-annotator-over" aria-hidden="true">
          <div v-for="g in tags" :key="g.a.id" class="m3-image-annotator-tag" :style="g.style">
            <slot name="tag" :annotation="g.a" :label="g.label">
              <span dir="auto" class="inline-flex h-[22px] max-w-40 items-center gap-1.5 rounded-sm bg-inverse-surface px-1.5 text-label-small text-inverse-on-surface">
                <span class="size-2 shrink-0 rounded-full" :style="{ background: g.color }" />
                <span class="truncate">{{ labelName(g.label) }}</span>
              </span>
            </slot>
          </div>
        </div>

        <div v-if="grips.length" class="m3-image-annotator-over">
          <MTransformHandle
            v-for="g in grips"
            :key="g.key"
            v-bind="g.aria"
            :kind="g.kind"
            :cursor="g.cursor"
            :room="g.room"
            :color="current ? colorFor(current.label) : undefined"
            :style="g.style"
            :aria-label="g.label"
            :data-grip="g.grip"
            :data-vertex="'vertex' in g ? g.vertex : undefined"
            :data-after="'after' in g ? g.after : undefined"
            tabindex="0"
          />
        </div>

        <div
          v-if="slots.popover && current && popStyle && !dragging && !drawing"
          ref="popEl"
          class="m3-image-annotator-popover max-w-[min(20rem,calc(100%-16px))] overflow-auto rounded-md bg-surface-container p-3 text-on-surface shadow-elevation-2"
          data-annotator-popover
          data-zoom-pan-ignore
          role="group"
          :aria-label="nameOf(current)"
          :style="popStyle"
        >
          <slot
            name="popover"
            :annotation="current"
            :update="(patch: Partial<ImageAnnotation>) => update(current!.id, patch)"
            :remove="removeSelected"
            :close="() => select(null)"
          />
        </div>

        <div v-if="points" class="absolute start-2 bottom-2 flex gap-2" data-zoom-pan-ignore>
          <MButton variant="filled" size="xs" :disabled="points.length < 3" data-finish @click="closePolygon">{{ t.imageAnnotatorFinish }}</MButton>
          <MButton variant="tonal" size="xs" @click="dropDraft">{{ t.cancel }}</MButton>
        </div>

        <div v-if="failed" role="alert" class="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-body-medium text-on-surface-variant">
          <MIcon name="broken_image" :size="32" />
          {{ t.imageAnnotatorError }}
        </div>
      </div>

      <div v-if="list" class="m3-image-annotator-list" data-annotator-list>
        <div class="m3-image-annotator-list-in">
          <slot name="list" :annotations="annotations" :selected="selected" :select="pickFromList" :update="update" :remove="remove" :label-of="labelOf">
            <p v-if="!annotations.length" class="p-4 text-body-medium text-on-surface-variant">{{ t.imageAnnotatorEmpty }}</p>
            <ul v-else :aria-label="t.imageAnnotatorList" class="flex flex-col gap-0.5 p-1">
              <li
                v-for="(a, i) in annotations"
                :key="a.id"
                class="flex items-center rounded-md"
                :class="a.id === selected ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface'"
              >
                <button
                  type="button"
                  data-m3-state-layer=""
                  class="relative flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-start outline-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:opacity-0 hover:before:opacity-[0.08] focus-visible:outline-3 focus-visible:outline-secondary focus-visible:before:opacity-[0.1] disabled:cursor-default"
                  :aria-current="a.id === selected ? 'true' : undefined"
                  :disabled="disabled"
                  @click="pickFromList(a.id)"
                >
                  <MIcon :name="ICONS[a.type]" :size="20" :style="{ color: a.id === selected ? undefined : colorFor(a.label) }" />
                  <span class="min-w-0 flex-1" :class="a.hidden ? 'opacity-60' : ''">
                    <slot name="list-item" :annotation="a" :index="i" :label="labelOf(a)" :selected="a.id === selected">
                      <span class="block truncate text-body-medium">{{ labelName(labelOf(a)) || typeName(a.type) }}</span>
                      <span v-if="a.note" class="block truncate text-body-small opacity-80">{{ a.note }}</span>
                    </slot>
                  </span>
                </button>
                <template v-if="editable">
                  <MIconButton
                    :icon="a.hidden ? 'visibility_off' : 'visibility'"
                    size="xs"
                    :label="`${a.hidden ? t.imageAnnotatorShow : t.imageAnnotatorHide}: ${nameOf(a, i)}`"
                    @click="update(a.id, { hidden: !a.hidden })"
                  />
                  <MIconButton icon="delete" size="xs" :disabled="a.locked" :label="`${t.imageAnnotatorDelete}: ${nameOf(a, i)}`" @click="removeFromList(a.id)" />
                </template>
              </li>
            </ul>
          </slot>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-image-annotator {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    container-type: inline-size;
  }
  .m3-image-annotator-main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
  }
  .m3-image-annotator-stage {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 200px;
    max-height: 70vh;
    overflow: hidden;
    border-radius: var(--radius-md, 12px);
    background: var(--color-surface-container-highest);
    /* Every finger gesture is ours; a non-passive touchmove covers the SVG, which Chrome exempts */
    touch-action: none;
    user-select: none;
    -webkit-touch-callout: none;
  }
  .m3-image-annotator[data-disabled] .m3-image-annotator-stage {
    touch-action: auto;
  }
  .m3-image-annotator-stage[data-hand] {
    cursor: grab;
  }
  .m3-image-annotator-stage[data-over] {
    cursor: move;
  }
  .m3-image-annotator-stage:is([data-mode='box'], [data-mode='polygon'], [data-mode='point'], [data-mode='freehand']):not([data-hand]) {
    cursor: crosshair;
  }
  .m3-image-annotator-stage[data-panning] {
    cursor: grabbing;
  }
  /* Physical on purpose: the image's origin is its top-left corner in any direction */
  .m3-image-annotator-content {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }
  .m3-image-annotator-content > img {
    display: block;
    width: 100%;
    height: 100%;
    max-width: none;
    pointer-events: none;
  }
  .m3-image-annotator-shapes,
  .m3-image-annotator-over {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .m3-image-annotator-shape {
    outline: none;
  }
  .m3-image-annotator-shape path,
  .m3-image-annotator-shape circle {
    vector-effect: non-scaling-stroke;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  /* Under each line, a wider one in the surface color, so it shows on a picture of any color */
  .m3-image-annotator-halo {
    fill: none;
    stroke: var(--color-surface);
    stroke-opacity: 0.7;
    stroke-width: 4px;
  }
  .m3-image-annotator-line {
    fill: var(--m3-ia-color);
    fill-opacity: 0.12;
    stroke: var(--m3-ia-color);
    stroke-width: 2px;
    transition: fill-opacity 150ms;
  }
  .m3-image-annotator-shape[data-hovered] > .m3-image-annotator-line {
    fill-opacity: 0.24;
  }
  .m3-image-annotator-shape[data-selected] > .m3-image-annotator-line {
    fill-opacity: 0.2;
    stroke-width: 3px;
  }
  .m3-image-annotator-shape[data-type='freehand'] > .m3-image-annotator-line {
    fill: none;
  }
  .m3-image-annotator-pin {
    fill: var(--m3-ia-color);
    stroke: var(--color-surface);
    stroke-width: 2px;
  }
  .m3-image-annotator-shape[data-type='point']:is([data-selected], [data-hovered]) .m3-image-annotator-halo {
    stroke: var(--m3-ia-color);
    stroke-opacity: 0.4;
    stroke-width: 12px;
  }
  .m3-image-annotator-corner {
    fill: var(--color-surface);
    stroke: var(--m3-ia-color);
    stroke-width: 2px;
  }
  .m3-image-annotator-corner[data-first] {
    fill: var(--m3-ia-color);
    stroke: var(--color-surface);
  }
  .m3-image-annotator-shape:focus-visible .m3-image-annotator-halo {
    /* The focus ring: an SVG group has no box for an outline */
    stroke: var(--color-secondary);
    stroke-opacity: 1;
    stroke-width: 9px;
  }
  .m3-image-annotator-crosshair path {
    fill: none;
    stroke: var(--color-surface);
    stroke-width: 5px;
    stroke-linecap: round;
  }
  .m3-image-annotator-crosshair path + path {
    stroke: var(--color-primary);
    stroke-width: 2px;
  }
  .m3-image-annotator-tag {
    position: absolute;
    left: 0;
    top: 0;
    width: max-content;
  }
  .m3-image-annotator-popover {
    position: absolute;
    left: 0;
    top: 0;
    width: max-content;
    max-height: calc(100% - 16px);
    touch-action: auto;
    user-select: text;
    cursor: auto;
  }
  .m3-image-annotator-list {
    flex: none;
    border-radius: var(--radius-md, 12px);
    background: var(--color-surface-container-low);
  }
  .m3-image-annotator-list-in {
    max-height: 240px;
    overflow-y: auto;
  }
  /* Beside the image, as tall as it: the list scrolls, it doesn't stretch it */
  @container (min-width: 40rem) {
    .m3-image-annotator-main {
      flex-direction: row;
    }
    .m3-image-annotator-list {
      position: relative;
      width: 256px;
    }
    .m3-image-annotator-list-in {
      position: absolute;
      inset: 0;
      max-height: none;
    }
  }
}
</style>

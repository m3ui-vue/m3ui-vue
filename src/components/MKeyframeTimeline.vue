<script lang="ts">
import type { KeyframeId, TimelineClip, TimelineKeyframe, KeyframeEasing as Easing, TimelineTrack as Track } from '../composables/keyframes'

export interface KeyframeTimelineRange {
  start: number
  end: number
}

/** One keyframe or clip that moved: its track and its time (a clip's start) before and after */
export interface KeyframeTimelineMove {
  id: KeyframeId
  kind: 'keyframe' | 'clip'
  from: { track: KeyframeId; time: number }
  to: { track: KeyframeId; time: number }
}

/** What was added to a track */
export interface KeyframeTimelineAdded {
  track: KeyframeId
  keyframes: TimelineKeyframe[]
  clips: TimelineClip[]
}

export interface KeyframeTimelineResize {
  id: KeyframeId
  track: KeyframeId
  start: number
  duration: number
}

/** A keyframe or clip and the track it's on */
export type KeyframeTimelineItem =
  | { kind: 'keyframe'; item: TimelineKeyframe; track: Track }
  | { kind: 'clip'; item: TimelineClip; track: Track }

export interface KeyframeTimelineTrackChange {
  track: KeyframeId
  /** Only what changed: `{ locked: true }` */
  patch: Partial<Pick<Track, 'collapsed' | 'locked' | 'muted' | 'hidden'>>
}

export interface KeyframeTimelineEasingChange {
  ids: KeyframeId[]
  easing: Easing
}
</script>

<script setup lang="ts">
/**
 * An animation or video editor's timeline: tracks of keyframes and clips on a ruler in seconds or frames, with a
 * playhead, play controls, a loop range, zoom, and track headers that stay put. Tracks are data (`v-model:tracks`)
 * and never changed in place; a track with `children` is a group that folds. `trackValueAt(track, time)`, exported
 * next to it, gives a track's value at any time with the keyframes' easing, so the preview is yours to draw.
 *
 * It keeps its own time while `playing`; set `advance` to false when a media element or an engine does, and write
 * `currentTime` from there.
 *
 * Mouse: drag keyframes and clips to move them (Alt copies, Ctrl / Cmd doesn't snap), a clip to another track that
 * has `clips`, its edges to resize it; drag over empty space to select, Shift adds and Ctrl / Cmd toggles;
 * double-click a lane to add a keyframe. Ctrl + wheel or a pinch zooms. Touch: hold an item, or empty space, before
 * dragging; a swipe scrolls.
 *
 * Keyboard: Tab reaches the playhead (arrows move it a frame, or 0.1 s, ten with Shift; Home, End, Space plays) and
 * the items: arrows go from one to the next and to the tracks above and below (Shift extends the selection), Space
 * selects, Enter opens, Alt + arrows move the selection (ten steps with Shift, clips also up and down), `[` and `]`
 * shorten and lengthen clips, Delete removes. Anywhere in it: Ctrl / Cmd + A, C, X, V (at the playhead) and D
 * (duplicate), K adds a keyframe to the active track, `+` / `-` / `0` zoom.
 *
 * Time runs left to right in right-to-left pages too, with the headers on the left, like every editor. Not an M3
 * component.
 *
 * @slot header A track's header: `{ track, depth, active, locked, toggle }`; `toggle('collapsed' | 'locked' | 'muted' | 'hidden')`
 * @slot clip A clip's content: `{ clip, track, selected, width }` (px)
 * @slot keyframe A keyframe's shape, centered on its time: `{ keyframe, track, selected }`
 * @slot toolbar More controls, at the end of the toolbar
 * @slot empty Shown instead of the tracks when there are none
 * @event move Keyframes or clips were moved, once let go: one entry per item
 * @event resize A clip was resized, once let go
 * @event add Keyframes or clips were added: a new keyframe, a paste, a duplicate, a drag with Alt
 * @event remove Keyframes or clips were deleted (their ids)
 * @event easing An easing was picked for the selected keyframes
 * @event track-change A track was folded, locked, muted or hidden from its header
 * @event open A keyframe or clip was double-clicked, or Enter pressed on it: open its editor
 * @event seek The user moved the playhead
 * @event ended Playback got to the end (it doesn't with `loop`)
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useModel, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MMenu from './MMenu.vue'
import MKeyframeRow, { type KeyframeRowActions } from './_MKeyframeRow.vue'
import type { MenuItemData } from '../composables/_menuItemData'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useDragPress, type DragPress } from '../composables/_useDragPress'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { useMarquee, type MarqueeItem } from '../composables/_useMarquee'
import { formatClock, formatTimecode, roundTime, snapDelta, timeTicks, toFrame, type TimeUnitFormat } from '../composables/_timeRuler'
import { useTimeRuler } from '../composables/_useTimeRuler'
import { trackValueAt, type KeyframeEasing, type TimelineTrack } from '../composables/keyframes'
import {
  cloneItems, contentEnd, insertItems, itemsSpan, moveItems, patchTrack, pickItems, removeItems, resizeClip, rowItems, setEasing, trackRows,
  type AddedItems, type TimelineItem, type TrackRow,
} from '../composables/_keyframeEdit'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** The tracks, top to bottom (v-model:tracks). Every edit gives a new array */
    tracks?: TimelineTrack[]
    /** Length in seconds. Default: enough for what's on it, in whole fives */
    duration?: number
    /** The playhead, in seconds (v-model:currentTime) */
    currentTime?: number
    /** v-model:playing */
    playing?: boolean
    /** Speed of its own clock */
    playbackRate?: number
    /** Move `currentTime` itself while playing. False when something else keeps the time */
    advance?: boolean
    /** Play over and over (v-model:loop) */
    loop?: boolean
    /** The part to repeat (v-model:loopRange); null for all of it */
    loopRange?: KeyframeTimelineRange | null
    /** Frames per second: everything snaps to whole frames */
    fps?: number
    /** What the ruler counts: `seconds`, `frames`, or `timecode` (m:ss:ff, the default with `fps`) */
    unit?: TimeUnitFormat
    /** Snap to other items, the playhead and the loop (v-model:snap). Frames are kept to either way */
    snap?: boolean
    /** Ids of the selected keyframes and clips (v-model:selection) */
    selection?: KeyframeId[]
    /** The track that gets new keyframes (v-model:activeTrack), by default the one last clicked */
    activeTrack?: KeyframeId | null
    /** Zoom (v-model:zoom): 1 fits the whole duration in the width */
    zoom?: number
    /** Closest zoom, in px per second. Default 40px per frame, or 1000 */
    maxPxPerSecond?: number
    /** Keep the playhead in sight while it plays: turn the page (true), or keep it in the middle (`center`) */
    follow?: boolean | 'center'
    /** The toolbar: play controls, time, editing and zoom */
    toolbar?: boolean
    /** The buttons in each track's header */
    trackControls?: ('mute' | 'hide' | 'lock')[]
    /** Width of the track headers, px (at most 120 on a narrow timeline) */
    headerWidth?: number
    /** Height of a track, px (at least 56 on a narrow timeline) */
    rowHeight?: number
    /** Clips can go to other tracks */
    crossTrack?: boolean
    /** Shortest clip, in seconds. Default one frame, or 0.1 */
    minClip?: number
    /** Ids for new keyframes and clips; by default a short unique one */
    createId?: (kind: 'keyframe' | 'clip') => KeyframeId
    /** Update `tracks` continuously while dragging, not only on release */
    live?: boolean
    /** Formats a time in seconds, instead of `unit` */
    format?: (seconds: number) => string
    /** Play, seek and select, but change nothing */
    readonly?: boolean
    /** No interaction at all */
    disabled?: boolean
    /** Accessible name; default "Animation timeline" in the app's language */
    label?: string
  }>(),
  {
    tracks: () => [],
    playbackRate: 1,
    advance: true,
    loopRange: null,
    snap: true,
    selection: () => [],
    activeTrack: null,
    follow: true,
    toolbar: true,
    trackControls: () => ['hide', 'lock'],
    headerWidth: 200,
    rowHeight: 40,
    crossTrack: true,
  },
)

const emit = defineEmits<{
  'update:tracks': [tracks: TimelineTrack[]]
  'update:currentTime': [seconds: number]
  'update:playing': [playing: boolean]
  'update:loop': [loop: boolean]
  'update:loopRange': [range: KeyframeTimelineRange | null]
  'update:snap': [snap: boolean]
  'update:selection': [ids: KeyframeId[]]
  'update:activeTrack': [id: KeyframeId | null]
  'update:zoom': [zoom: number]
  move: [items: KeyframeTimelineMove[]]
  resize: [clip: KeyframeTimelineResize]
  add: [added: KeyframeTimelineAdded[]]
  remove: [ids: KeyframeId[]]
  easing: [change: KeyframeTimelineEasingChange]
  'track-change': [change: KeyframeTimelineTrackChange]
  open: [item: KeyframeTimelineItem]
  seek: [seconds: number]
  ended: []
}>()

defineSlots<{
  header?: (scope: { track: TimelineTrack; depth: number; active: boolean; locked: boolean; toggle: (field: 'collapsed' | 'locked' | 'muted' | 'hidden') => void }) => any
  clip?: (scope: { clip: TimelineClip; track: TimelineTrack; selected: boolean; width: number }) => any
  keyframe?: (scope: { keyframe: TimelineKeyframe; track: TimelineTrack; selected: boolean }) => any
  toolbar?: () => any
  empty?: () => any
}>()

const t = useLocale()
const scroller = ref<HTMLElement>()

const tracksModel = useModel(props, 'tracks')
const playingModel = useModel(props, 'playing')
const loopModel = useModel(props, 'loop')
const loopRangeModel = useModel(props, 'loopRange')
const snapModel = useModel(props, 'snap')
const selectionModel = useModel(props, 'selection')
const activeModel = useModel(props, 'activeTrack')

// ─── Tracks ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The tracks as they will be when what's being dragged is let go */
const draft = shallowRef<TimelineTrack[] | null>(null)
const shown = computed(() => draft.value ?? tracksModel.value ?? [])
const rows = computed(() => trackRows(shown.value))
const itemsByRow = computed(() => rows.value.map(rowItems))
const index = computed(() => {
  const map = new Map<KeyframeId, TimelineItem & { at: number }>()
  itemsByRow.value.forEach((list, at) => { for (const i of list) map.set(i.item.id, { ...i, at }) })
  return map
})
const selected = computed(() => new Set(selectionModel.value ?? []))
const editable = computed(() => !props.readonly && !props.disabled)
/** What an edit applies to: selected, on show, and not locked */
const editableIds = computed(() => {
  const out = new Set<KeyframeId>()
  if (editable.value) for (const id of selected.value) if (canEdit(id)) out.add(id)
  return out
})
function canEdit(id: KeyframeId) {
  const i = index.value.get(id)
  return !!i && editable.value && !i.row.locked && !i.item.locked
}
function select(ids: Iterable<KeyframeId>) {
  const next = [...new Set(ids)]
  const now = selectionModel.value ?? []
  if (next.length !== now.length || next.some((id, i) => id !== now[i])) selectionModel.value = next
}

const total = computed(() => {
  if (props.duration && props.duration > 0) return props.duration
  return Math.max(5, Math.ceil(contentEnd(tracksModel.value ?? []) / 5 - 1e-9) * 5)
})
const step = computed(() => (props.fps && props.fps > 0 ? 1 / props.fps : 0.1))
const unit = computed(() => (props.fps ? props.unit ?? 'timecode' : 'seconds'))
const timeText = (s: number) => {
  if (props.format) return props.format(s)
  if (unit.value === 'frames') return String(Math.round(s * props.fps!))
  return unit.value === 'timecode' ? formatTimecode(s, props.fps!) : formatClock(s, 2, total.value >= 3600)
}
// A new function when the format changes, so the rows (which only render when a prop does) read it again
const rowTime = computed(() => { void [props.format, unit.value, props.fps, total.value]; return (s: number) => timeText(s) })

// ─── Layout ─────────────────────────────────────────────────────────────────────────────────────────────────────
const RULER_H = 32
const PAD = 14
const NARROW = 480
const axis = useTimeRuler({
  scroller,
  duration: () => total.value,
  inset: (width) => (width && width < NARROW ? Math.min(120, props.headerWidth) : props.headerWidth),
  pad: PAD,
  zoom: () => props.zoom,
  onZoom: (z) => emit('update:zoom', z),
  maxPxPerSecond: () => props.maxPxPerSecond ?? (props.fps ? props.fps * 40 : 1000),
  onPinch: () => { press.cancel(); cancelMarquee() },
})
const { xOf, pps, view } = axis
const narrow = computed(() => view.value.width > 0 && view.value.width < NARROW)
const inset = computed(() => (narrow.value ? Math.min(120, props.headerWidth) : props.headerWidth))
const rowH = computed(() => (narrow.value ? Math.max(56, props.rowHeight) : props.rowHeight))
const rowTop = (i: number) => RULER_H + i * rowH.value
const contentHeight = computed(() => rowTop(rows.value.length))

const span = computed(() => {
  const { from, to } = axis.windowPx.value
  // Not measured yet (the server, a hidden panel): everything
  return to ? { from: axis.timeAt(from), to: axis.timeAt(to) } : { from: -Infinity, to: Infinity }
})
const visibleRows = computed(() => {
  const { top, height } = view.value
  return rows.value
    .map((row, i) => ({ row, i, top: rowTop(i) }))
    .filter(({ i, top: y }) => !height || (y + rowH.value >= top - rowH.value && y <= top + height + rowH.value) || i === index.value.get(currentId.value!)?.at)
})
const ticks = computed(() => {
  if (!pps.value || !axis.windowPx.value.to) return []
  return timeTicks({ ...span.value, duration: total.value, pxPerSecond: pps.value, unit: unit.value, fps: props.fps, format: props.format })
})

// ─── Playhead ───────────────────────────────────────────────────────────────────────────────────────────────────
const now = ref(props.currentTime ?? 0)
watch(() => props.currentTime, (v) => {
  if (v === undefined || v === now.value) return
  const prev = now.value
  now.value = v
  if (!press.isActive()) axis.followTime(prev, v, props.follow)
})
function setTime(time: number) {
  if (time === now.value) return
  now.value = time
  emit('update:currentTime', time)
}
const clampTime = (s: number) => Math.min(total.value, Math.max(0, s))
/** The user moves the playhead */
function seek(time: number, done = true) {
  setTime(clampTime(toFrame(clampTime(time), props.fps)))
  if (done) emit('seek', now.value)
}

const loopNow = computed(() => {
  const r = loopRangeModel.value
  const start = clampTime(r?.start ?? 0)
  return { start, end: Math.max(start, clampTime(r?.end ?? total.value)) }
})

let raf = 0
let lastFrame = 0
function run() {
  cancelAnimationFrame(raf)
  raf = 0
  if (!playingModel.value || !props.advance || props.disabled) return
  // Play at the end starts over
  if (now.value >= total.value - 1e-6) setTime(loopModel.value ? loopNow.value.start : 0)
  lastFrame = performance.now()
  raf = requestAnimationFrame(tick)
}
function tick(at: number) {
  // Coming back to a tab that was in the background isn't a jump
  const dt = Math.min(0.25, Math.max(0, (at - lastFrame) / 1000)) * props.playbackRate
  lastFrame = at
  raf = requestAnimationFrame(tick)
  // While the user holds the playhead, it waits
  if (press.current()?.data.kind === 'scrub') return
  const prev = now.value
  let next = prev + dt
  const { start, end } = loopNow.value
  if (loopModel.value && end > start && prev < end + 1e-6 && next >= end) next = start + ((next - end) % (end - start))
  else if (next >= total.value) {
    setTime(total.value)
    cancelAnimationFrame(raf)
    raf = 0
    playingModel.value = false
    emit('ended')
    return
  }
  setTime(roundTime(next))
  if (!press.isActive()) axis.followTime(prev, next, props.follow)
}
watch([playingModel, () => props.advance, () => props.disabled], run)
onMounted(run)
onBeforeUnmount(() => cancelAnimationFrame(raf))
const togglePlay = () => { if (!props.disabled) playingModel.value = !playingModel.value }

/** Every keyframe's time on show, for the previous / next buttons (the active track's when it has some) */
function jump(dir: 1 | -1) {
  const active = rows.value.findIndex((r) => r.track.id === activeModel.value)
  const lists = active >= 0 && itemsByRow.value[active]!.some((i) => i.kind === 'keyframe') ? [itemsByRow.value[active]!] : itemsByRow.value
  const times = lists.flat().filter((i) => i.kind === 'keyframe').map((i) => i.start)
  const next = dir > 0 ? Math.min(...times.filter((x) => x > now.value + 1e-4)) : Math.max(...times.filter((x) => x < now.value - 1e-4))
  if (!Number.isFinite(next)) return
  seek(next)
  axis.reveal(next)
}

// ─── Edits ──────────────────────────────────────────────────────────────────────────────────────────────────────
const announcement = ref('')
let made = 0
const newId = (kind: 'keyframe' | 'clip') => props.createId?.(kind) ?? `${kind}-${Date.now().toString(36)}${(made++).toString(36)}`

const addedEvent = (items: AddedItems[]): KeyframeTimelineAdded[] => items.map((a) => ({ ...a }))
function add(items: AddedItems[]) {
  if (!items.length) return
  tracksModel.value = insertItems(tracksModel.value ?? [], items)
  select(items.flatMap((a) => [...a.keyframes, ...a.clips].map((x) => x.id)))
  emit('add', addedEvent(items))
}
function remove(ids: ReadonlySet<KeyframeId> = editableIds.value) {
  if (!ids.size) return
  const list = [...ids]
  tracksModel.value = removeItems(tracksModel.value ?? [], ids)
  select([...selected.value].filter((id) => !ids.has(id)))
  announcement.value = formatMessage(t.keyframesDeleted, { count: list.length }, t.lang)
  emit('remove', list)
}

const rowOf = (id: KeyframeId | null | undefined) => (id == null ? undefined : rows.value.find((r) => r.track.id === id))
const takesKeys = (row: TrackRow | undefined): row is TrackRow => !!row && editable.value && !row.locked && (!!row.track.keyframes || (!row.track.clips && !row.track.children))
const addTarget = computed(() => {
  const active = rowOf(activeModel.value)
  if (active) return takesKeys(active) ? active : undefined
  // With a single track there's nothing to choose
  const all = rows.value.filter(takesKeys)
  return all.length === 1 ? all[0] : undefined
})
function addKeyframe(row = addTarget.value, time = now.value) {
  if (!takesKeys(row)) return
  time = clampTime(toFrame(time, props.fps))
  const there = row.track.keyframes?.find((k) => Math.abs(k.time - time) < 1e-4)
  if (there) return select([there.id])
  // On the curve as it is, going on with the easing of the stretch it splits
  const value = trackValueAt(row.track, time)
  const easing = row.track.keyframes?.filter((k) => k.time < time).sort((a, b) => b.time - a.time)[0]?.easing
  const key: TimelineKeyframe = { id: newId('keyframe'), time, ...(value !== undefined && { value }), ...(easing !== undefined && { easing }) }
  add([{ track: row.track.id, keyframes: [key], clips: [] }])
}

let clipboard: AddedItems[] = []
function copy() {
  const ids = new Set([...selected.value].filter((id) => index.value.has(id)))
  if (ids.size) clipboard = pickItems(shown.value, ids)
  return ids.size > 0
}
function cut() {
  if (editable.value && copy()) remove()
}
function paste(items = clipboard, at = now.value) {
  const range = itemsSpan(items)
  if (!range || !editable.value) return
  const all = trackRows(tracksModel.value ?? [], true)
  const accepts = (id: KeyframeId, a: AddedItems) => {
    const row = all.find((r) => r.track.id === id)
    return !!row && !row.locked && (!a.keyframes.length || !!row.track.keyframes) && (!a.clips.length || !!row.track.clips)
  }
  // Copied from one track, it goes to the active one if that takes it; otherwise each back to its own
  const only = items.length === 1 ? items[0]! : null
  const active = activeModel.value
  const list = only && active != null && accepts(active, only) ? [{ ...only, track: active }] : items.filter((a) => accepts(a.track, a))
  const delta = Math.max(0, Math.min(at, total.value - (range.end - range.start))) - range.start
  add(cloneItems(list, toFrame(delta, props.fps), newId))
}
/** Copies right after what's selected */
function duplicate() {
  const items = pickItems(tracksModel.value ?? [], editableIds.value)
  const range = itemsSpan(items)
  if (range) add(cloneItems(items, Math.min(total.value - range.end, Math.max(range.end - range.start, step.value)), newId))
}

const EASINGS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'hold'] as const
const selectedKeys = computed(() => [...editableIds.value].filter((id) => index.value.get(id)?.kind === 'keyframe'))
const easingItems = computed<MenuItemData[]>(() => {
  const names = { linear: t.keyframesLinear, ease: t.keyframesEase, 'ease-in': t.keyframesEaseIn, 'ease-out': t.keyframesEaseOut, 'ease-in-out': t.keyframesEaseInOut, hold: t.keyframesHold }
  const used = new Set(selectedKeys.value.map((id) => {
    const i = index.value.get(id)!
    const e = (i.item as TimelineKeyframe).easing ?? i.track.easing ?? 'linear'
    return e === 'step-end' ? 'hold' : e
  }))
  const one = used.size === 1 ? [...used][0] : null
  const items: MenuItemData[] = EASINGS.map((e) => ({ label: names[e], selected: one === e, onSelect: () => pickEasing(e) }))
  // A curve or a function of the consumer's: shown, but there's nothing to type here
  if (one && !(EASINGS as readonly unknown[]).includes(one)) items.push({ label: t.keyframesCustom, selected: true, disabled: true })
  return items
})
function pickEasing(easing: KeyframeEasing) {
  const ids = selectedKeys.value
  if (!ids.length) return
  tracksModel.value = setEasing(tracksModel.value ?? [], new Set(ids), easing)
  emit('easing', { ids, easing })
}

/** The most a set of items can move each way */
function clampDelta(range: { start: number; end: number }, delta: number) {
  return Math.min(Math.max(delta, -range.start), Math.max(0, total.value - range.end))
}
function movesOf(ids: ReadonlySet<KeyframeId>, before: Map<KeyframeId, TimelineItem>, after: readonly TimelineTrack[]): KeyframeTimelineMove[] {
  const out: KeyframeTimelineMove[] = []
  for (const row of trackRows(after, true)) {
    for (const i of rowItems(row)) {
      const old = ids.has(i.item.id) && before.get(i.item.id)
      if (old) out.push({ id: i.item.id, kind: i.kind, from: { track: old.track.id, time: old.start }, to: { track: i.track.id, time: i.start } })
    }
  }
  return out
}
function moveSelection(delta: number, toTrack?: KeyframeId) {
  const ids = editableIds.value
  const base = tracksModel.value ?? []
  const range = itemsSpan(pickItems(base, ids))
  if (!range) return
  const by = clampDelta(range, delta)
  if (!by && toTrack == null) return
  const before = new Map(index.value)
  const next = moveItems(base, ids, by, toTrack)
  tracksModel.value = next
  announcement.value = formatMessage(t.keyframesMoved, { time: timeText(range.start + by) })
  emit('move', movesOf(ids, before, next))
}
/** The next track up or down that takes these clips (all of them from the same one) */
function clipTrack(ids: Iterable<KeyframeId>, dir: 1 | -1): KeyframeId | undefined {
  const items = [...ids].map((id) => index.value.get(id)!)
  if (!props.crossTrack || !items.length || items.some((i) => i.kind !== 'clip' || i.at !== items[0]!.at)) return
  for (let i = items[0]!.at + dir; rows.value[i]; i += dir) if (takesClips(rows.value[i])) return rows.value[i]!.track.id
}
const takesClips = (row: TrackRow | undefined) => !!row && !row.locked && !!row.track.clips
const minClip = computed(() => Math.min(total.value, props.minClip ?? step.value))
function resizeSelection(delta: number) {
  let next = tracksModel.value ?? []
  const changed: KeyframeTimelineResize[] = []
  for (const id of editableIds.value) {
    const i = index.value.get(id)!
    if (i.kind !== 'clip') continue
    const duration = roundTime(Math.max(minClip.value, Math.min(total.value - i.start, i.item.duration + delta)))
    if (duration === i.item.duration) continue
    next = resizeClip(next, id, i.start, duration)
    changed.push({ id, track: i.track.id, start: i.start, duration })
  }
  if (!changed.length) return
  tracksModel.value = next
  for (const c of changed) emit('resize', c)
}

// ─── Dragging ───────────────────────────────────────────────────────────────────────────────────────────────────
interface ItemsDrag {
  kind: 'items'
  id: KeyframeId
  grab: number
  copy: boolean
  ids: ReadonlySet<KeyframeId>
  base: TimelineTrack[]
  before: Map<KeyframeId, TimelineItem>
  copies: AddedItems[]
}
type Drag =
  | ItemsDrag
  | { kind: 'edge'; id: KeyframeId; edge: 'start' | 'end'; grab: number; clip: TimelineClip; track: KeyframeId; base: TimelineTrack[] }
  | { kind: 'loop'; part: 'start' | 'end' | 'move'; grab: number; from: KeyframeTimelineRange | null; range: KeyframeTimelineRange }
  | { kind: 'scrub'; from: number }

const dragging = ref(false)
/** Where what's dragged has snapped */
const guide = ref<number | null>(null)
let targets: number[] = []
let free = false
let dragged = false

const press = useDragPress<Drag>(scroller, {
  activate(p) {
    const d = p.data
    dragging.value = true
    if (d.kind === 'items') {
      if (!selected.value.has(d.id)) select([d.id])
      // The selection's v-model may only answer later: what's being dragged is always in
      d.ids = new Set([...editableIds.value].concat(canEdit(d.id) ? [d.id] : []))
      if (!d.ids.size) { dragging.value = false; return false }
      d.before = new Map(index.value)
      d.base = tracksModel.value ?? []
      if (d.copy) {
        d.copies = cloneItems(pickItems(d.base, d.ids), 0, newId)
        d.base = insertItems(d.base, d.copies)
        d.ids = new Set(d.copies.flatMap((a) => [...a.keyframes, ...a.clips].map((x) => x.id)))
      }
      collectTargets(d.ids, d.copy)
    } else if (d.kind === 'edge') collectTargets(new Set([d.id]))
    else collectTargets(new Set(), false, d.kind !== 'scrub')
    apply(p)
  },
  move(p, e) {
    free = e.ctrlKey || e.metaKey
    apply(p)
    axis.edgeScroll(p.x, () => apply(p))
  },
  end(p, commit) {
    const d = p.data
    const next = draft.value
    if (commit) {
      if (d.kind === 'scrub') emit('seek', now.value)
      else if (d.kind === 'items' && next) {
        const moves = movesOf(d.ids, d.copy ? new Map() : d.before, next)
        if (d.copy) {
          tracksModel.value = next
          select(d.ids)
          emit('add', addedEvent(pickItems(next, d.ids)))
        } else if (moves.some((m) => m.from.time !== m.to.time || m.from.track !== m.to.track)) {
          tracksModel.value = next
          emit('move', moves)
        }
      } else if (d.kind === 'edge' && next) {
        const clip = trackRows(next, true).flatMap((r) => r.track.clips ?? []).find((c) => c.id === d.id)
        if (clip && (clip.start !== d.clip.start || clip.duration !== d.clip.duration)) {
          tracksModel.value = next
          emit('resize', { id: d.id, track: d.track, start: clip.start, duration: clip.duration })
        }
      }
    } else if (d.kind === 'scrub') setTime(d.from)
    else if (d.kind === 'loop') loopRangeModel.value = d.from
    else if (props.live) tracksModel.value = d.kind === 'items' && d.copy ? removeItems(d.base, d.ids) : d.base
    axis.stopEdgeScroll()
    draft.value = null
    guide.value = null
    dragging.value = false
    free = false
    // The click that follows a drag isn't one
    dragged = true
    setTimeout(() => { dragged = false })
  },
})
useEscapeStack(dragging, () => press.cancel())

function collectTargets(moving: ReadonlySet<KeyframeId>, keepSelf = false, playhead = true) {
  const set = new Set<number>([0, total.value])
  if (playhead) set.add(now.value)
  if (loopModel.value) { set.add(loopNow.value.start); set.add(loopNow.value.end) }
  for (const list of itemsByRow.value) {
    for (const i of list) if (keepSelf || !moving.has(i.item.id)) { set.add(i.start); set.add(i.end) }
  }
  targets = [...set]
}
/** `times` moved by `delta`, put on what's near them or else on a frame: the delta that does it */
function snapped(times: number[], delta: number): number {
  guide.value = null
  // Held, not moved: something close by mustn't pull it over
  if (!delta) return 0
  if (snapModel.value && !free && pps.value) {
    const hit = snapDelta(times.map((x) => x + delta), targets, 8 / pps.value)
    if (hit) {
      guide.value = hit.target
      return delta + hit.delta
    }
  }
  if (!props.fps) return Math.round(delta * 1000) / 1000
  return toFrame(times[0]! + delta, props.fps) - times[0]!
}
const rowAt = (clientY: number) => {
  const el = scroller.value!
  return rows.value[Math.floor((clientY - el.getBoundingClientRect().top + el.scrollTop - RULER_H) / rowH.value)]
}

function apply(p: DragPress<Drag>) {
  const d = p.data
  const time = axis.timeAtClient(p.x)
  if (d.kind === 'scrub') {
    // `snapped` works on a move: from 0, the move is the time itself
    seek(snapped([0], time), false)
  } else if (d.kind === 'loop') {
    const { start, end } = d.range
    let next: KeyframeTimelineRange
    if (d.part === 'move') {
      const by = clampDelta(d.range, snapped([start, end], time - d.grab))
      next = { start: start + by, end: end + by }
    } else if (d.part === 'start') next = { start: Math.max(0, Math.min(end - step.value, start + snapped([start], time - d.grab))), end }
    else next = { start, end: Math.min(total.value, Math.max(start + step.value, end + snapped([end], time - d.grab))) }
    loopRangeModel.value = { start: roundTime(next.start), end: roundTime(next.end) }
  } else if (d.kind === 'edge') {
    const end = d.clip.start + d.clip.duration
    let start = d.clip.start
    let duration = d.clip.duration
    if (d.edge === 'start') {
      start = Math.max(0, Math.min(end - minClip.value, start + snapped([start], time - d.grab)))
      duration = end - start
    } else duration = Math.max(minClip.value, Math.min(total.value, end + snapped([end], time - d.grab)) - start)
    draft.value = resizeClip(d.base, d.id, start, duration)
    if (props.live) tracksModel.value = draft.value
  } else {
    const items = pickItems(d.base, d.ids)
    const range = itemsSpan(items)
    if (!range) return
    // The one under the pointer first: it's the one put on a frame
    const grabbed = d.before.get(d.id)!
    const edges = [grabbed.start, grabbed.end, ...items.flatMap((a) => [...a.keyframes.map((k) => k.time), ...a.clips.flatMap((c) => [c.start, c.start + c.duration])])]
    const by = clampDelta(range, snapped(edges, time - d.grab))
    const over = props.crossTrack && items.length === 1 && !items[0]!.keyframes.length ? rowAt(p.y) : undefined
    draft.value = moveItems(d.base, d.ids, by, takesClips(over) ? over!.track.id : null)
    if (props.live) tracksModel.value = draft.value
  }
}

const mainButton = (e: PointerEvent) => !props.disabled && (e.button === 0 || e.pointerType === 'touch')
function onRulerDown(e: PointerEvent) {
  if (!mainButton(e)) return
  press.start(e, { kind: 'scrub', from: now.value }, { now: true })
}
function onLoopDown(e: PointerEvent, part: 'start' | 'end' | 'move') {
  if (!mainButton(e) || !editable.value) return
  press.start(e, { kind: 'loop', part, grab: axis.timeAtClient(e.clientX), from: loopRangeModel.value ?? null, range: loopNow.value }, { instant: true })
}
function onLoopKey(e: KeyboardEvent, part: 'start' | 'end') {
  const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (!dir || !editable.value) return
  e.preventDefault()
  const by = dir * step.value * (e.shiftKey ? 10 : 1)
  const { start, end } = loopNow.value
  loopRangeModel.value = part === 'start'
    ? { start: roundTime(Math.max(0, Math.min(end - step.value, start + by))), end }
    : { start, end: roundTime(Math.min(total.value, Math.max(start + step.value, end + by))) }
}

// ─── Selecting ──────────────────────────────────────────────────────────────────────────────────────────────────
const { rect: marquee, cancel: cancelMarquee } = useMarquee<KeyframeId>({
  container: scroller,
  selection: computed({ get: () => selectionModel.value ?? [], set: (v) => select(v) }),
  // Only a lane's empty space: not the headers, the ruler, or the scroller's own scrollbar
  canStart: (e) => {
    const el = e.target as Element | null
    return !props.disabled && !!el?.closest('[data-kf-lane]') && !el.closest('[data-kf-item]')
  },
  items: function* (): Iterable<MarqueeItem<KeyframeId>> {
    for (const [id, i] of index.value) {
      if (i.row.locked) continue
      const x = inset.value + xOf(i.start)
      const y = rowTop(i.at)
      yield i.kind === 'clip'
        ? { key: id, rect: { x, y: y + 4, width: i.item.duration * pps.value, height: rowH.value - 8 } }
        : { key: id, rect: { x: x - 6, y: y + rowH.value / 2 - 6, width: 12, height: 12 } }
    }
  },
  scrollContainer: () => scroller.value ?? null,
  disabled: () => props.disabled,
  onClick: (e) => {
    const row = rowAt(e.clientY)
    if (row) activeModel.value = row.track.id
  },
})

// ─── Items: pointer, focus and keys ─────────────────────────────────────────────────────────────────────────────
const current = ref<KeyframeId | null>(null)
/** The one item in the Tab order: the last focused, or the first there is */
const currentId = computed(() => (current.value !== null && index.value.has(current.value) ? current.value : itemsByRow.value.find((l) => l.length)?.[0]?.item.id ?? null))

const actions: KeyframeRowActions = {
  itemDown(e, id) {
    if (!mainButton(e)) return
    dragged = false
    const i = index.value.get(id)
    if (!i) return
    // A finger may be about to scroll: it selects when it lets go. Ctrl toggles then too
    if (e.pointerType !== 'touch' && !e.ctrlKey && !e.metaKey && !selected.value.has(id)) select(e.shiftKey ? [...selected.value, id] : [id])
    if (!canEdit(id)) return
    press.start(e, { kind: 'items', id, grab: axis.timeAtClient(e.clientX), copy: e.altKey, ids: new Set(), base: [], before: new Map(), copies: [] })
  },
  itemClick(e, id) {
    if (dragged || props.disabled) return
    const row = index.value.get(id)?.row
    if (row) activeModel.value = row.track.id
    if (e.ctrlKey || e.metaKey) toggleItem(id)
    else if (e.shiftKey) select([...selected.value, id])
    else select([id])
  },
  itemOpen(id) {
    const i = index.value.get(id)
    if (!i || props.disabled) return
    emit('open', { kind: i.kind, item: i.item, track: i.track } as KeyframeTimelineItem)
  },
  itemFocus(id) { current.value = id },
  itemKey,
  edgeDown(e, id, edge) {
    const i = index.value.get(id)
    if (!mainButton(e) || i?.kind !== 'clip' || !canEdit(id)) return
    if (!selected.value.has(id)) select([id])
    press.start(e, { kind: 'edge', id, edge, grab: axis.timeAtClient(e.clientX), clip: i.item, track: i.track.id, base: tracksModel.value ?? [] }, { instant: true })
  },
  laneOpen(e, row) {
    if (!props.disabled) addKeyframe(row, axis.timeAtClient(e.clientX))
  },
  pick(row) { activeModel.value = row.track.id },
  toggle(row, field) {
    // Folding only changes what's seen
    if (props.disabled || (props.readonly && field !== 'collapsed')) return
    const patch = { [field]: !row.track[field] }
    tracksModel.value = patchTrack(tracksModel.value ?? [], row.track.id, patch)
    emit('track-change', { track: row.track.id, patch })
  },
}
function toggleItem(id: KeyframeId) {
  select(selected.value.has(id) ? [...selected.value].filter((x) => x !== id) : [...selected.value, id])
}

function focusItem(id: KeyframeId) {
  current.value = id
  const i = index.value.get(id)
  if (!i) return
  axis.reveal(i.start)
  const el = scroller.value
  if (el) {
    // Under the sticky ruler doesn't count as in view
    const top = rowTop(i.at)
    if (top - RULER_H < el.scrollTop) el.scrollTop = top - RULER_H
    else if (top + rowH.value > el.scrollTop + el.clientHeight) el.scrollTop = top + rowH.value - el.clientHeight
    axis.readView()
  }
  nextTick(() => {
    for (const n of scroller.value?.querySelectorAll<HTMLElement>('[data-kf-item]') ?? []) {
      if (n.dataset.kfItem === String(id)) return n.focus({ preventScroll: true })
    }
  })
}
/** The item an arrow key goes to: the next in the row, or the nearest in time in the next row that has any */
function neighbor(id: KeyframeId, key: string): KeyframeId | undefined {
  const i = index.value.get(id)
  if (!i) return
  const row = itemsByRow.value[i.at]!
  const at = row.findIndex((x) => x.item.id === id)
  if (key === 'ArrowRight') return row[at + 1]?.item.id
  if (key === 'ArrowLeft') return row[at - 1]?.item.id
  if (key === 'Home') return row[0]?.item.id
  if (key === 'End') return row[row.length - 1]?.item.id
  const dir = key === 'ArrowDown' ? 1 : -1
  for (let r = i.at + dir; itemsByRow.value[r]; r += dir) {
    const list = itemsByRow.value[r]!
    if (list.length) return list.reduce((a, b) => (Math.abs(b.start - i.start) < Math.abs(a.start - i.start) ? b : a)).item.id
  }
}
function itemKey(e: KeyboardEvent, id: KeyframeId) {
  if (props.disabled || press.isActive() || e.ctrlKey || e.metaKey) return
  const arrow = e.key.startsWith('Arrow')
  if (e.altKey) {
    if (!arrow) return
    e.preventDefault()
    if (!selected.value.has(id)) {
      // With a selection elsewhere, the keys act on what has the focus
      select([id])
      return void nextTick(() => nudge(e, id))
    }
    nudge(e, id)
  } else if (arrow || e.key === 'Home' || e.key === 'End') {
    const next = neighbor(id, e.key)
    if (next !== undefined) {
      if (e.shiftKey) select([...selected.value, id, next])
      focusItem(next)
    }
  } else if (e.key === ' ') toggleItem(id)
  else if (e.key === 'Enter') actions.itemOpen(id)
  else if (e.key === '[' || e.key === ']') resizeSelection(e.key === ']' ? step.value : -step.value)
  else return
  e.preventDefault()
  e.stopPropagation()
}
function nudge(e: KeyboardEvent, id: KeyframeId) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const to = clipTrack(editableIds.value, e.key === 'ArrowDown' ? 1 : -1)
    if (to !== undefined) moveSelection(0, to)
  } else moveSelection((e.key === 'ArrowRight' ? 1 : -1) * step.value * (e.shiftKey ? 10 : 1))
  // Its element may be a new one, in another row
  nextTick(() => focusItem(id))
}

// ─── The playhead's keys, and the ones that work anywhere ───────────────────────────────────────────────────────
function onPlayheadKey(e: KeyboardEvent) {
  if (props.disabled || e.ctrlKey || e.metaKey || e.altKey) return
  const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
  if (dir) seek(now.value + dir * step.value * (e.shiftKey ? 10 : 1))
  else if (e.key === 'PageUp') seek(now.value + total.value / 10)
  else if (e.key === 'PageDown') seek(now.value - total.value / 10)
  else if (e.key === 'Home') seek(0)
  else if (e.key === 'End') seek(total.value)
  else if (e.key === ' ') togglePlay()
  else return
  e.preventDefault()
  axis.reveal(now.value)
}
function onKeydown(e: KeyboardEvent) {
  if (props.disabled || press.isActive() || e.defaultPrevented) return
  if ((e.target as Element).closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
  // Clicking an empty lane or the ruler leaves the focus here: the arrows are the playhead's, not the scroller's
  if (e.target === scroller.value) {
    onPlayheadKey(e)
    if (e.defaultPrevented) return
  }
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (e.altKey || e.shiftKey) return
    if (key === 'a') select([...index.value.values()].filter((i) => !i.row.locked).map((i) => i.item.id))
    // Text selected on the page is what the user means to copy
    else if (key === 'c' && !window.getSelection?.()?.toString()) copy()
    else if (key === 'x') cut()
    else if (key === 'v') paste()
    else if (key === 'd') duplicate()
    else return
  } else if (e.altKey) return
  else if (key === 'delete' || key === 'backspace') {
    if (!editableIds.value.size) return
    remove()
    // The focused item is gone: the focus goes to the one that takes its place in the Tab order
    nextTick(() => {
      if (currentId.value !== null) focusItem(currentId.value)
      else playhead.value?.focus()
    })
  } else if (key === 'escape' && selected.value.size) {
    select([])
    e.stopPropagation()
  } else if (key === 'k') addKeyframe()
  else if (key === '+' || key === '=') zoomBy(1.6)
  else if (key === '-') zoomBy(1 / 1.6)
  else if (key === '0') axis.fit()
  else return
  e.preventDefault()
}
const playhead = ref<HTMLElement>()
function zoomBy(factor: number) {
  axis.zoomTo(axis.target.value * factor, axis.inView(now.value) ? { px: xOf(now.value) - view.value.left, time: now.value } : {})
}

defineExpose({
  /** Moves the playhead to a time in seconds */
  seek: (seconds: number) => seek(seconds),
  play: () => { playingModel.value = true },
  pause: () => { playingModel.value = false },
  /** Zooms in a step, around the playhead when it's in view */
  zoomIn: () => zoomBy(1.6),
  /** Zooms out a step */
  zoomOut: () => zoomBy(1 / 1.6),
  /** Back to the whole duration in the width */
  fit: axis.fit,
  /** Zooms so a range fills the view */
  zoomToRange: (start: number, end: number) => axis.zoomToRange(start, end),
  /** Scrolls a time into the view */
  reveal: (seconds: number) => axis.reveal(seconds, 'center'),
  /** Adds a keyframe to the active track (or the given one) at the playhead (or the given time), on its curve */
  addKeyframe: (track?: KeyframeId, seconds?: number) => addKeyframe(track === undefined ? undefined : rowOf(track), seconds),
  /** Deletes the selection */
  removeSelection: () => remove(),
  /** Copies the selection, for `paste` */
  copy: () => void copy(),
  cut,
  /** Pastes at the playhead */
  paste: () => paste(),
  /** Copies the selection right after itself */
  duplicate,
})
</script>

<template>
  <div v-bind="$attrs" class="m3-keyframes" :class="disabled && 'opacity-38'" role="group" :aria-label="label ?? t.keyframesLabel" :aria-disabled="disabled || undefined">
    <div v-if="toolbar" class="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-0.5 border-b border-outline-variant px-2 py-1" data-kf-toolbar>
      <div class="flex items-center" dir="ltr">
        <MIconButton icon="skip_previous" size="xs" :aria-label="t.keyframesToStart" :disabled="disabled" @click="seek(0), axis.reveal(0)" />
        <MIconButton icon="keyboard_arrow_left" size="xs" :aria-label="t.keyframesPrevious" :disabled="disabled" @click="jump(-1)" />
        <MIconButton :icon="playingModel ? 'pause' : 'play_arrow'" size="xs" variant="tonal" icon-filled :aria-label="playingModel ? t.keyframesPause : t.keyframesPlay" :disabled="disabled" @click="togglePlay" />
        <MIconButton icon="keyboard_arrow_right" size="xs" :aria-label="t.keyframesNext" :disabled="disabled" @click="jump(1)" />
        <MIconButton icon="skip_next" size="xs" :aria-label="t.keyframesToEnd" :disabled="disabled" @click="seek(total), axis.reveal(total)" />
      </div>
      <span class="mx-1 whitespace-nowrap font-mono text-label-large tabular-nums text-on-surface" dir="ltr">{{ timeText(now) }} <span class="text-on-surface-variant">/ {{ timeText(total) }}</span></span>
      <div class="ms-auto flex flex-wrap items-center">
        <template v-if="!readonly">
          <MIconButton icon="add_diamond" size="xs" :aria-label="t.keyframesAdd" :title="t.keyframesAdd" :disabled="disabled || !addTarget" @click="addKeyframe()" />
          <MMenu :items="easingItems" :disabled="!selectedKeys.length">
            <template #trigger>
              <MIconButton icon="line_curve" size="xs" :aria-label="t.keyframesEasing" :title="t.keyframesEasing" :disabled="disabled || !selectedKeys.length" />
            </template>
          </MMenu>
          <MIconButton icon="delete" size="xs" :aria-label="t.keyframesDelete" :title="t.keyframesDelete" :disabled="disabled || !editableIds.size" @click="remove()" />
          <MIconButton v-model:checked="snapModel" icon="align_horizontal_center" size="xs" :aria-label="t.keyframesSnap" :title="t.keyframesSnap" :disabled="disabled" />
        </template>
        <MIconButton v-model:checked="loopModel" icon="repeat" size="xs" :aria-label="t.keyframesLoop" :title="t.keyframesLoop" :disabled="disabled" />
        <MIconButton icon="zoom_out" size="xs" :aria-label="t.zoomOut" :disabled="disabled || !axis.canZoomOut.value" @click="zoomBy(1 / 1.6)" />
        <MIconButton icon="zoom_in" size="xs" :aria-label="t.zoomIn" :disabled="disabled || !axis.canZoomIn.value" @click="zoomBy(1.6)" />
        <MIconButton icon="fit_width" size="xs" :aria-label="t.keyframesFit" :title="t.keyframesFit" :disabled="disabled || !axis.canZoomOut.value" @click="axis.fit()" />
        <slot name="toolbar" />
      </div>
    </div>

    <div
      ref="scroller"
      class="min-h-0 flex-auto overflow-auto"
      dir="ltr"
      tabindex="-1"
      style="touch-action: pan-x pan-y; outline: none"
      data-kf-scroller
      @keydown="onKeydown"
    >
      <div class="relative min-w-full select-none" :style="{ width: `${inset + axis.width.value}px`, height: `${contentHeight}px` }">
        <!-- Ruler -->
        <div class="sticky top-0 z-3 flex bg-surface-container" :style="{ height: `${RULER_H}px` }">
          <div class="sticky start-0 z-1 shrink-0 border-b border-e border-outline-variant bg-surface-container" :style="{ width: `${inset}px` }" />
          <div class="relative min-w-0 flex-1 touch-none overflow-hidden border-b border-outline-variant" :class="!disabled && 'cursor-ew-resize'" data-kf-ruler @pointerdown="onRulerDown">
            <div v-for="tick in ticks" :key="tick.time" class="pointer-events-none absolute bottom-0 border-s border-outline-variant" :class="tick.major ? 'h-3' : 'h-1.5'" :style="{ left: `${xOf(tick.time)}px` }">
              <span v-if="tick.major" class="absolute bottom-0.5 start-1 whitespace-nowrap font-mono text-label-small leading-none text-on-surface-variant">{{ tick.label }}</span>
            </div>
            <template v-if="loopModel">
              <div class="absolute top-0 h-2 bg-tertiary/60" :class="loopRangeModel && editable && 'cursor-grab'" :style="{ left: `${xOf(loopNow.start)}px`, width: `${(loopNow.end - loopNow.start) * pps}px` }" data-kf-loop @pointerdown.stop="loopRangeModel ? onLoopDown($event, 'move') : onRulerDown($event)" />
              <template v-if="editable">
                <div
                  v-for="part in (['start', 'end'] as const)"
                  :key="part"
                  class="m3-kf-loop-edge absolute top-0 h-3.5 w-1.5 cursor-ew-resize rounded-b-xs bg-tertiary outline-none focus-visible:outline-2 focus-visible:outline-secondary"
                  :class="part === 'end' && '-translate-x-full'"
                  :style="{ left: `${xOf(loopNow[part])}px` }"
                  role="slider"
                  tabindex="0"
                  :aria-label="part === 'start' ? t.keyframesLoopStart : t.keyframesLoopEnd"
                  aria-valuemin="0"
                  :aria-valuemax="total"
                  :aria-valuenow="loopNow[part]"
                  :aria-valuetext="timeText(loopNow[part])"
                  :data-kf-loop-edge="part"
                  @pointerdown.stop="onLoopDown($event, part)"
                  @keydown="onLoopKey($event, part)"
                />
              </template>
            </template>
            <div
              ref="playhead"
              class="absolute bottom-0 h-4 w-3 -translate-x-1/2 rounded-t-xs rounded-b-full bg-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-secondary"
              :style="{ left: `${xOf(now)}px` }"
              role="slider"
              :tabindex="disabled ? -1 : 0"
              :aria-label="t.keyframesPlayhead"
              aria-valuemin="0"
              :aria-valuemax="total"
              :aria-valuenow="roundTime(now)"
              :aria-valuetext="timeText(now)"
              :aria-disabled="disabled || undefined"
              data-kf-playhead
              @keydown="onPlayheadKey"
            />
          </div>
        </div>

        <MKeyframeRow
          v-for="r in visibleRows"
          :key="r.row.track.id"
          :row="r.row"
          :top="r.top"
          :height="rowH"
          :inset="inset"
          :stacked="narrow"
          :pps="pps"
          :pad="PAD"
          :from="span.from"
          :to="span.to"
          :selected="selected"
          :current="currentId"
          :active="r.row.track.id === activeModel"
          :controls="trackControls"
          :readonly="readonly"
          :disabled="disabled"
          :time="rowTime"
          :actions="actions"
          :header-slot="$slots.header"
          :clip-slot="$slots.clip"
          :keyframe-slot="$slots.keyframe"
        />

        <!-- Over the lanes, under the headers -->
        <div class="pointer-events-none absolute inset-y-0 end-0 z-1 overflow-hidden" :style="{ left: `${inset}px` }">
          <div v-if="loopModel && loopRangeModel" class="absolute inset-y-0 border-x border-tertiary/60 bg-tertiary/8" :style="{ left: `${xOf(loopNow.start)}px`, width: `${(loopNow.end - loopNow.start) * pps}px` }" />
          <div v-if="guide !== null" class="absolute inset-y-0 border-s border-dashed border-tertiary" :style="{ left: `${xOf(guide)}px` }" data-kf-guide />
          <div class="absolute inset-y-0 -ms-px w-0.5 bg-primary" :style="{ left: `${xOf(now)}px` }" />
        </div>
        <div v-if="marquee" class="pointer-events-none absolute z-1 rounded-xs border border-primary bg-primary/8" :style="{ left: `${marquee.x}px`, top: `${marquee.y}px`, width: `${marquee.width}px`, height: `${marquee.height}px` }" data-kf-marquee />
      </div>
      <div v-if="!rows.length" class="sticky start-0 grid min-h-24 place-items-center p-4 text-body-medium text-on-surface-variant" dir="auto">
        <slot name="empty">
          <span class="flex items-center gap-2"><MIcon name="animation" :size="20" />{{ t.keyframesEmpty }}</span>
        </slot>
      </div>
    </div>
    <span class="sr-only" aria-live="polite">{{ announcement }}</span>
  </div>
</template>

<style>
@layer base {
  .m3-keyframes {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--color-surface-container-low);
    color: var(--color-on-surface);
  }
}
@media (pointer: coarse) {
  .m3-kf-loop-edge::after {
    content: '';
    position: absolute;
    inset: 0 -14px -8px;
  }
}
</style>

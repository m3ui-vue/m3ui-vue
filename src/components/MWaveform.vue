<script lang="ts">
export interface WaveformRegion {
  id: string | number
  /** Seconds */
  start: number
  /** Seconds */
  end: number
  /** Shown at its top left and read out */
  label?: string
  /** An M3 role (`tertiary`, the default, `error`…) or any CSS color */
  color?: string
  /** Playback that reaches its end goes back to its start */
  loop?: boolean
  /** Can't be moved, resized or removed by the user */
  locked?: boolean
}

export interface WaveformMarker {
  id?: string | number
  /** Seconds */
  time: number
  label?: string
  /** Material Symbol before the label */
  icon?: string
  /** An M3 role (`secondary`, the default) or any CSS color */
  color?: string
}

export interface WaveformRange {
  start: number
  end: number
}

export interface WaveformInfo {
  /** Seconds */
  duration: number
  channels: number
}
</script>

<script setup lang="ts">
/**
 * An audio waveform on a canvas, from a URL, a Blob or an `AudioBuffer` (decoded in the browser), or from peaks
 * computed beforehand, which show at once and suit long files. Click or drag to seek; `currentTime` is a v-model, or
 * pass the `<audio>` / `<video>` element (or a `useMediaPlayer`) as `media` and it follows and seeks that. Bars, a
 * filled wave or a line, mirrored or growing from the bottom, channels together or one under another. Ctrl + wheel, a
 * pinch, `+` / `-` or `zoomControls` zoom in; it then scrolls, with a map of the whole recording under it.
 *
 * Regions (v-model) mark stretches: with `creatable`, drag over the wave to add one; drag it to move it, its edges
 * to resize it. `trimmable` adds two handles that dim what's left out. It draws and seeks, it doesn't play: playback
 * is the media element's.
 *
 * Keyboard: on the wave, the arrow keys seek one division of the ruler (5 seconds at most), Page Up / Down 10%, Home
 * / End go to the ends, `+` / `-` / `0` zoom, and Enter adds a region at the playhead with `creatable`. On a region
 * or a handle, the arrows move it 0.1 s (a second with Shift) and Delete removes the region. Escape cancels a drag.
 *
 * Time runs left to right in right-to-left pages too, like every player. Not an M3 component.
 *
 * @slot region A region's content, over its tinted box: `{ region, selected, remove }`
 * @slot marker A marker's label: `{ marker }`
 * @slot hover The bubble at the pointer: `{ time, text }`
 * @slot loading Shown over the empty wave while the audio loads
 * @slot error Shown when it couldn't be loaded: `{ error, retry }`
 * @event ready The audio of `src` was decoded: `{ duration, channels }` (not sent for `peaks`, which need no loading)
 * @event error Loading or decoding `src` failed
 * @event seek The user moved the playhead (once, when a drag ends)
 * @event region-create The user added a region (already in the v-model)
 * @event region-change The user moved or resized a region, once it's let go
 * @event region-remove The user removed a region
 * @event region-click A region was clicked, or Enter pressed on it
 * @event marker-click A marker was clicked; playback also goes there
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useModel, watch } from 'vue'
import MButton from './MButton.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MProgressBar from './MProgressBar.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { colorOf, contentRoleFor } from '../composables/_colorRole'
import { fitCanvas, onThemeChange } from '../composables/_canvasColors'
import { useDragPress, type DragPress } from '../composables/_useDragPress'
import { useEscapeStack } from '../composables/_useEscapeStack'
import { formatClock, rulerSteps, roundTime, timeTicks } from '../composables/_timeRuler'
import { useTimeRuler } from '../composables/_useTimeRuler'
import { computePeaks, createPeakBuilder, loudest, mixPeaks, peakSources, peaksInRange, type PeakSource, type WaveformPeaksInput } from '../composables/waveform'
import type { MediaPlayer } from '../composables/useMediaPlayer'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /**
     * The audio: a URL (fetched, so another site has to allow it with CORS), a Blob or File, or a decoded
     * `AudioBuffer`. Decoding takes memory for the whole file: give `peaks` for recordings of an hour
     */
    src?: string | Blob | AudioBuffer | null
    /**
     * Peaks computed beforehand (`computePeaks`), instead of downloading and decoding `src`: numbers from 0 to 1,
     * signed samples, `{ min, max }`, or an array of those with one per channel
     */
    peaks?: WaveformPeaksInput | null
    /** Length in seconds. Needed with `peaks`, unless `media` knows it */
    duration?: number
    /** Playback position in seconds (v-model:currentTime) */
    currentTime?: number
    /** The media element that plays it, or a `useMediaPlayer`: the playhead follows it and seeking seeks it */
    media?: HTMLMediaElement | MediaPlayer | null
    /** `bars`, a filled `wave`, or its outline as a `line` */
    variant?: 'bars' | 'wave' | 'line'
    /** Draw both ways from the middle; false grows from the bottom */
    mirror?: boolean
    /** `mix` draws the channels as one; `split` one under another */
    channels?: 'mix' | 'split'
    /** Height of the wave in px (of each channel with `split`) */
    height?: number
    /** bars: width of a bar, px */
    barWidth?: number
    /** bars: space between bars, px */
    barGap?: number
    /** Scale the wave so its loudest point fills the height */
    normalize?: boolean
    /** The played part: an M3 role or any CSS color */
    color?: string
    /** What hasn't played yet: an M3 role or any CSS color */
    trackColor?: string
    /** Zoom (v-model:zoom): 1 fits it all in the width, 4 shows a quarter */
    zoom?: number
    /** Closest zoom, in px per second */
    maxPxPerSecond?: number
    /** The time ruler over the wave */
    ruler?: boolean
    /** A map of the whole recording under the wave while it's zoomed in: drag its window to scroll */
    minimap?: boolean
    /** Zoom buttons beside the map (which then always shows) */
    zoomControls?: boolean
    /** Keep the playhead in sight while it moves: turn the page (true), or keep it in the middle (`center`) */
    follow?: boolean | 'center'
    /** Marked stretches (v-model:regions) */
    regions?: WaveformRegion[]
    /** The chosen region's id (v-model:selectedRegion) */
    selectedRegion?: string | number | null
    /** Dragging over the wave adds a region (the ruler still seeks) */
    creatable?: boolean
    /** Shortest region or trim, in seconds */
    minRegion?: number
    /** Ids for new regions; by default a short random one */
    createId?: () => string | number
    /** Points in time with a line and a label; clicking one goes there */
    markers?: WaveformMarker[]
    /** Shows the trim handles */
    trimmable?: boolean
    /** The part kept (v-model:trim), null for all of it */
    trim?: WaveformRange | null
    /** Update `regions` and `trim` continuously while dragging, not only on release */
    live?: boolean
    /** A line and the time at the mouse */
    hover?: boolean
    /** Seconds the arrow keys seek; by default one small division of the ruler, 5 at most */
    keyStep?: number
    /** Formats a time in seconds; default `m:ss`, with decimals when zoomed in */
    format?: (seconds: number) => string
    /** Sample rate `src` is decoded at. Lower takes less memory; the wave looks the same */
    sampleRate?: number
    /** Seek and look, but don't touch the regions or the trim */
    readonly?: boolean
    /** No interaction at all */
    disabled?: boolean
    /** Accessible name; default "Audio waveform" in the app's language */
    label?: string
  }>(),
  {
    variant: 'bars',
    mirror: true,
    channels: 'mix',
    height: 96,
    barWidth: 3,
    barGap: 2,
    color: 'primary',
    trackColor: 'outline-variant',
    maxPxPerSecond: 2000,
    ruler: true,
    minimap: true,
    follow: true,
    regions: () => [],
    selectedRegion: null,
    minRegion: 0.1,
    markers: () => [],
    trim: null,
    hover: true,
    sampleRate: 22050,
  },
)

const emit = defineEmits<{
  'update:currentTime': [seconds: number]
  'update:zoom': [zoom: number]
  'update:regions': [regions: WaveformRegion[]]
  'update:selectedRegion': [id: string | number | null]
  'update:trim': [range: WaveformRange | null]
  ready: [info: WaveformInfo]
  error: [error: Error]
  seek: [seconds: number]
  'region-create': [region: WaveformRegion]
  'region-change': [region: WaveformRegion]
  'region-remove': [region: WaveformRegion]
  'region-click': [region: WaveformRegion, event: Event]
  'marker-click': [marker: WaveformMarker]
}>()

const t = useLocale()
const root = ref<HTMLElement>()
const scroller = ref<HTMLElement>()

// ─── Loading ────────────────────────────────────────────────────────────────────────────────────────────────────
const decoded = shallowRef<{ sources: PeakSource[]; duration: number } | null>(null)
const failure = shallowRef<Error | null>(null)
const loading = ref(!!props.src && !props.peaks)
/** Goes up as a long file's peaks come in */
const built = ref(0)
let run = 0
let abort: AbortController | undefined
let sliceTimer: ReturnType<typeof setTimeout> | undefined

const isBuffer = (s: unknown): s is AudioBuffer => !!s && typeof (s as AudioBuffer).getChannelData === 'function'

async function decode(src: string | Blob, signal: AbortSignal): Promise<AudioBuffer> {
  let data: ArrayBuffer
  if (typeof src === 'string') {
    const res = await fetch(src, { signal })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim())
    data = await res.arrayBuffer()
  } else {
    data = await src.arrayBuffer()
  }
  // An offline context decodes without a user gesture, and resamples to its own rate
  return new OfflineAudioContext(1, 1, props.sampleRate).decodeAudioData(data)
}

function cancelLoad() {
  run++
  abort?.abort()
  clearTimeout(sliceTimer)
}

async function load() {
  cancelLoad()
  const id = run
  failure.value = null
  decoded.value = null
  const src = props.src
  loading.value = !!src && !props.peaks
  if (!src || props.peaks) return
  try {
    abort = new AbortController()
    const buffer = isBuffer(src) ? src : await decode(src, abort.signal)
    if (id !== run) return
    const builders = Array.from({ length: buffer.numberOfChannels }, (_, i) => createPeakBuilder(buffer.getChannelData(i)))
    decoded.value = { sources: builders.map((b) => b.source), duration: buffer.duration }
    // Around 3ms of work at a time, so an hour of audio never holds a frame
    const slice = () => {
      const end = performance.now() + 3
      let done = false
      while (!done && performance.now() < end) done = builders.map((b) => b.step(200_000)).every(Boolean)
      built.value++
      if (!done) sliceTimer = setTimeout(slice)
    }
    slice()
    loading.value = false
    emit('ready', { duration: buffer.duration, channels: buffer.numberOfChannels })
  } catch (e) {
    if (id !== run) return
    loading.value = false
    failure.value = e instanceof Error ? e : new Error(String(e))
    emit('error', failure.value)
  }
}
watch([() => props.src, () => !!props.peaks], load)

const given = computed(() => peakSources(props.peaks))
const sources = computed(() => (props.peaks ? given.value : decoded.value?.sources ?? []))
const lanes = computed(() => (props.channels === 'split' ? Math.max(1, sources.value.length) : 1))
const stageHeight = computed(() => props.height * lanes.value)

// ─── The media ──────────────────────────────────────────────────────────────────────────────────────────────────
const player = computed(() => (props.media && 'attach' in props.media ? props.media : null))
const element = computed(() => (player.value ? player.value.media.value : (props.media as HTMLMediaElement | null | undefined) ?? null))
const mediaDuration = ref(0)
const total = computed(() => {
  const d = props.duration ?? decoded.value?.duration ?? (player.value ? player.value.duration.value : mediaDuration.value)
  return Number.isFinite(d) && d > 0 ? d : 0
})

const now = ref(props.currentTime ?? 0)
let raf = 0
function followMedia() {
  raf = 0
  const el = element.value
  if (!el) return
  // Its own timeupdate comes four times a second: read it every frame while it plays
  advance(el.currentTime)
  if (!el.paused && !el.ended) raf = requestAnimationFrame(followMedia)
}
const onMedia = () => {
  const el = element.value
  if (el) mediaDuration.value = Number.isFinite(el.duration) ? el.duration : 0
  if (!raf) followMedia()
}
const MEDIA_EVENTS = ['play', 'playing', 'pause', 'seeking', 'seeked', 'timeupdate', 'loadedmetadata', 'durationchange', 'ended', 'emptied']
/** The media's position changed by itself */
function advance(time: number) {
  if (time === now.value || press.isActive() && dragKind.value === 'scrub') return
  if (moveTo(time)) emit('update:currentTime', time)
}
function moveTo(time: number): boolean {
  const prev = now.value
  if (time === prev) return false
  // Only by playing over its end: a jump past it leaves the loop
  const loop = time > prev && time - prev < 1
    ? regionList.value.find((r) => r.loop && prev >= r.start && prev < r.end && time >= r.end)
    : undefined
  if (loop) {
    seek(loop.start, false)
    return false
  }
  now.value = time
  if (!press.isActive()) axis.followTime(prev, time, props.follow)
  return true
}
/** Moves the playhead, and the media with it */
function seek(time: number, done = true) {
  time = roundTime(Math.min(total.value, Math.max(0, time)))
  if (time !== now.value) {
    now.value = time
    if (player.value) player.value.seek(time)
    else if (element.value) element.value.currentTime = time
    emit('update:currentTime', time)
  }
  if (done) emit('seek', time)
}

// ─── Time axis ──────────────────────────────────────────────────────────────────────────────────────────────────
const axis = useTimeRuler({
  scroller,
  duration: () => total.value,
  zoom: () => props.zoom,
  onZoom: (z) => emit('update:zoom', z),
  maxPxPerSecond: () => props.maxPxPerSecond,
  onPinch: () => press.cancel(),
})
const { xOf, pps, width: contentWidth, zoom: zoomNow, timeAtClient } = axis
const ticks = computed(() => {
  if (!props.ruler || !pps.value) return []
  const { from, to } = axis.windowPx.value
  return timeTicks({ from: axis.timeAt(from), to: axis.timeAt(to), duration: total.value, pxPerSecond: pps.value, format: props.format })
})
const text = (s: number) => (props.format ? props.format(s) : formatClock(s, pps.value > 200 ? 3 : pps.value > 40 ? 2 : pps.value > 8 ? 1 : 0, total.value >= 3600))
const scrollable = computed(() => zoomNow.value > 1.001)

// ─── Drawing ────────────────────────────────────────────────────────────────────────────────────────────────────
const trackCanvas = ref<HTMLCanvasElement>()
const playedCanvas = ref<HTMLCanvasElement>()
const mapCanvas = ref<HTMLCanvasElement>()
const mapBox = ref<HTMLElement>()
const barStep = computed(() => (props.variant === 'bars' ? Math.max(1, props.barWidth + props.barGap) : 1))
// The canvas covers the rendered window, from a whole bar, so bars stay put while it scrolls
const canvasX = computed(() => Math.floor(axis.windowPx.value.from / barStep.value) * barStep.value)
const canvasW = computed(() => Math.max(0, Math.ceil(axis.windowPx.value.to - canvasX.value)))
const gain = computed(() => {
  void built.value
  const top = props.normalize ? loudest(sources.value) : 1
  return top > 0 ? 1 / top : 1
})

/** Draws `w` px of the wave from content x `x0`, at `scale` px per second */
function draw(canvas: HTMLCanvasElement | undefined, x0: number, w: number, h: number, scale: number, variant: typeof props.variant, laneCount: number) {
  const ctx = fitCanvas(canvas ?? null, w, h)
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  // The canvas has the color as CSS, so any role or color function comes out resolved for the scheme around it
  const color = getComputedStyle(canvas!).color
  ctx.fillStyle = color
  ctx.strokeStyle = color
  const step = variant === 'bars' ? barStep.value : 1
  const count = Math.ceil(w / step)
  const seconds = total.value
  const list = sources.value.map((s) => {
    const perPx = s.length / seconds / scale
    return peaksInRange(s, x0 * perPx, (x0 + count * step) * perPx, count)
  })
  const drawn = laneCount > 1 ? list : [mixPeaks(list)]
  const laneH = h / drawn.length
  drawn.forEach(({ min, max }, lane) => {
    const top = lane * laneH + (drawn.length > 1 ? 2 : 0)
    const room = laneH - (drawn.length > 1 ? 4 : 0)
    const base = props.mirror ? top + room / 2 : top + room
    const size = (props.mirror ? room / 2 : room) - (variant === 'line' ? 1 : 0)
    const k = gain.value
    const up = (i: number) => size * Math.min(1, Math.max(0, props.mirror ? max[i]! * k : Math.max(max[i]!, -min[i]!) * k))
    const down = (i: number) => (props.mirror ? size * Math.min(1, Math.max(0, -min[i]! * k)) : 0)
    ctx.beginPath()
    if (variant === 'bars') {
      const bw = Math.max(1, props.barWidth)
      for (let i = 0; i < count; i++) {
        // Silence is still a dot, so the track reads as a track
        const a = Math.max(up(i), bw / (props.mirror ? 2 : 1))
        const b = props.mirror ? Math.max(down(i), bw / 2) : 0
        if (ctx.roundRect) ctx.roundRect(i * step, base - a, bw, a + b, bw / 2)
        else ctx.rect(i * step, base - a, bw, a + b)
      }
      ctx.fill()
    } else if (variant === 'wave') {
      ctx.moveTo(0, base)
      for (let i = 0; i < count; i++) ctx.lineTo(i, base - Math.max(up(i), 0.5))
      for (let i = count - 1; i >= 0; i--) ctx.lineTo(i, base + (props.mirror ? Math.max(down(i), 0.5) : 0))
      ctx.fill()
    } else {
      ctx.lineWidth = 1.5
      ctx.lineJoin = 'round'
      // Signed, unlike the other two: close enough to tell samples apart, both lines meet in the actual curve
      const y = (v: number) => base - size * Math.min(1, Math.max(-1, v * k))
      for (let i = 0; i < count; i++) ctx.lineTo(i, props.mirror ? y(max[i]!) : base - up(i))
      if (props.mirror) {
        ctx.moveTo(0, y(min[0] ?? 0))
        for (let i = 1; i < count; i++) ctx.lineTo(i, y(min[i]!))
      }
      ctx.stroke()
    }
  })
}

let drawRaf = 0
function redraw() {
  if (drawRaf || typeof window === 'undefined') return
  drawRaf = requestAnimationFrame(() => {
    drawRaf = 0
    if (canvasW.value && pps.value) {
      for (const c of [trackCanvas.value, playedCanvas.value]) draw(c, canvasX.value, canvasW.value, stageHeight.value, pps.value, props.variant, lanes.value)
    }
    const map = mapBox.value
    if (map && total.value) draw(mapCanvas.value, 0, map.clientWidth, MAP_H, map.clientWidth / total.value, 'wave', 1)
  })
}
const MAP_H = 28
const mapShown = computed(() => props.minimap && total.value > 0 && (props.zoomControls || scrollable.value))
watch(
  [canvasX, canvasW, pps, stageHeight, lanes, sources, built, gain, mapShown, () => props.variant, () => props.mirror, () => props.barWidth, () => props.barGap, () => props.color, () => props.trackColor],
  redraw,
  { flush: 'post' },
)
onThemeChange(redraw)

const playX = computed(() => xOf(Math.min(now.value, total.value)))

// ─── Regions, trim ──────────────────────────────────────────────────────────────────────────────────────────────
const regionModel = useModel(props, 'regions')
const trimModel = useModel(props, 'trim')
const selectedModel = useModel(props, 'selectedRegion')
/** What's being dragged, as it will be on release */
const draft = shallowRef<WaveformRegion | null>(null)
const trimDraft = shallowRef<WaveformRange | null>(null)
const regionList = computed(() => {
  const list = regionModel.value ?? []
  const d = draft.value
  if (!d) return list
  return list.some((r) => r.id === d.id) ? list.map((r) => (r.id === d.id ? d : r)) : [...list, d]
})
const trimNow = computed(() => {
  const r = trimDraft.value ?? trimModel.value
  const start = Math.min(total.value, Math.max(0, r?.start ?? 0))
  return { start, end: Math.max(start, Math.min(total.value, r?.end ?? total.value)) }
})
const editable = computed(() => !props.readonly && !props.disabled)
const canEdit = (r: WaveformRegion) => editable.value && !r.locked

const visibleRegions = computed(() => {
  const { from, to } = axis.windowPx.value
  const [a, b] = [axis.timeAt(from), axis.timeAt(to)]
  return regionList.value.filter((r) => !to || (r.end >= a && r.start <= b))
})
const regionStyle = (r: WaveformRegion) => {
  const role = r.color ?? 'tertiary'
  const on = contentRoleFor(role)
  return { left: `${xOf(r.start)}px`, width: `${Math.max(2, (r.end - r.start) * pps.value)}px`, '--m3-wave-region': colorOf(role), '--m3-wave-on-region': on ? colorOf(on) : '#fff' }
}
const regionName = (r: WaveformRegion) => r.label || t.waveformRegion
const rangeText = (r: WaveformRange) => formatMessage(t.waveformRange, { start: text(r.start), end: text(r.end) })

let made = 0
const newId = () => props.createId?.() ?? `region-${Date.now().toString(36)}${(made++).toString(36)}`

function putRegion(r: WaveformRegion) {
  const list = regionModel.value ?? []
  regionModel.value = list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r]
}
function addRegion(start: number, end: number) {
  const region: WaveformRegion = { id: newId(), start: roundTime(start), end: roundTime(end) }
  putRegion(region)
  selectedModel.value = region.id
  emit('region-create', region)
}
function removeRegion(r: WaveformRegion) {
  if (!canEdit(r)) return
  regionModel.value = (regionModel.value ?? []).filter((x) => x.id !== r.id)
  if (selectedModel.value === r.id) selectedModel.value = null
  emit('region-remove', r)
}

type Part = 'move' | 'start' | 'end'
/** A range with one of its parts moved to `time`, inside the audio and never shorter than `minRegion` */
function moved<R extends WaveformRange>(r: R, part: Part, time: number): R {
  const min = Math.min(props.minRegion, total.value)
  if (part === 'start') return { ...r, start: roundTime(Math.min(Math.max(0, time), Math.max(0, r.end - min))) }
  if (part === 'end') return { ...r, end: roundTime(Math.max(Math.min(total.value, time), Math.min(total.value, r.start + min))) }
  const length = r.end - r.start
  const start = Math.max(0, Math.min(time, total.value - length))
  return { ...r, start: roundTime(start), end: roundTime(start + length) }
}

// ─── Pointer ────────────────────────────────────────────────────────────────────────────────────────────────────
type Drag =
  | { kind: 'scrub' }
  | { kind: 'create'; from: number }
  | { kind: 'region'; region: WaveformRegion; part: Part; grab: number }
  | { kind: 'trim'; from: WaveformRange | null; range: WaveformRange; part: Part; grab: number }
  | { kind: 'map'; grab: number }

const dragging = ref(false)
const dragKind = ref<Drag['kind'] | null>(null)
let dragged = false
let origin = 0

const press = useDragPress<Drag>(root, {
  activate(p) {
    // Up and down is the page scrolling, also where a finger may drag at once
    if (p.pointerType === 'touch' && !scrollable.value && p.data.kind !== 'map' && Math.abs(p.y - p.startY) > Math.abs(p.x - p.startX)) return false
    dragging.value = true
    dragKind.value = p.data.kind
    hoverX.value = null
    origin = now.value
    if (p.data.kind === 'region') selectedModel.value = p.data.region.id
    apply(p)
  },
  move(p) {
    apply(p)
    if (p.data.kind !== 'map') axis.edgeScroll(p.x, () => apply(p))
  },
  end(p, commit) {
    const d = p.data
    if (commit) {
      if (d.kind === 'scrub') emit('seek', now.value)
      else if (d.kind === 'create' && draft.value && draft.value.end - draft.value.start >= props.minRegion) addRegion(draft.value.start, draft.value.end)
      else if (d.kind === 'region' && draft.value) {
        const r = draft.value
        if (r.start !== d.region.start || r.end !== d.region.end) {
          putRegion(r)
          emit('region-change', r)
        }
      } else if (d.kind === 'trim' && trimDraft.value) trimModel.value = trimDraft.value
    } else if (d.kind === 'scrub') seek(origin, false)
    else if (props.live && d.kind === 'region') putRegion(d.region)
    else if (props.live && d.kind === 'trim') trimModel.value = d.from
    stopDrag()
  },
})
function stopDrag() {
  axis.stopEdgeScroll()
  draft.value = null
  trimDraft.value = null
  dragging.value = false
  dragKind.value = null
  // The click that follows a drag isn't one
  dragged = true
  setTimeout(() => { dragged = false })
}
useEscapeStack(dragging, () => press.cancel())

function apply(p: DragPress<Drag>) {
  const d = p.data
  if (d.kind === 'map') return scrollMap(p.x, d.grab)
  const time = timeAtClient(p.x)
  if (d.kind === 'scrub') seek(time, false)
  else if (d.kind === 'create') draft.value = { id: 'm3-new-region', start: Math.min(d.from, time), end: Math.max(d.from, time) }
  else if (d.kind === 'region') {
    draft.value = moved(d.region, d.part, time - d.grab)
    if (props.live) putRegion(draft.value)
  } else {
    trimDraft.value = moved(d.range, d.part, time - d.grab)
    if (props.live) trimModel.value = trimDraft.value
  }
}

const mainButton = (e: PointerEvent) => !props.disabled && total.value > 0 && (e.button === 0 || e.pointerType === 'touch')

function onStageDown(e: PointerEvent, seekOnly = false) {
  if (!mainButton(e)) return
  dragged = false
  const create = props.creatable && editable.value && !seekOnly
  if (create) press.start(e, { kind: 'create', from: timeAtClient(e.clientX) }, { instant: !scrollable.value })
  else press.start(e, { kind: 'scrub' }, { now: seekOnly || e.pointerType !== 'touch', instant: !scrollable.value })
}
/** A click or a tap; a finger that scrolled doesn't send one */
function onStageClick(e: MouseEvent) {
  if (dragged || props.disabled || !total.value) return
  selectedModel.value = null
  seek(timeAtClient(e.clientX))
}
function onRegionDown(e: PointerEvent, region: WaveformRegion, part: Part) {
  if (!mainButton(e)) return
  dragged = false
  // Not to be moved: dragging over it seeks, as it does beside it
  if (!canEdit(region)) return press.start(e, { kind: 'scrub' }, { instant: !scrollable.value })
  const at = part === 'end' ? region.end : region.start
  press.start(e, { kind: 'region', region, part, grab: timeAtClient(e.clientX) - at }, { instant: part !== 'move' || !scrollable.value })
}
function onRegionClick(e: MouseEvent, region: WaveformRegion) {
  if (dragged || props.disabled) return
  selectedModel.value = region.id
  seek(timeAtClient(e.clientX))
  emit('region-click', region, e)
}
function onTrimDown(e: PointerEvent, part: 'start' | 'end') {
  if (!mainButton(e) || !editable.value) return
  const range = trimNow.value
  press.start(e, { kind: 'trim', from: trimModel.value ?? null, range, part, grab: timeAtClient(e.clientX) - range[part] }, { instant: true })
}
function onMarker(m: WaveformMarker) {
  if (props.disabled) return
  seek(m.time)
  emit('marker-click', m)
}

// ─── Map ────────────────────────────────────────────────────────────────────────────────────────────────────────
const mapWindow = computed(() => {
  const w = contentWidth.value || 1
  return { left: (axis.view.value.left / w) * 100, width: Math.min(100, (axis.viewWidth.value / w) * 100) }
})
const percent = (s: number) => `${total.value ? (Math.min(total.value, Math.max(0, s)) / total.value) * 100 : 0}%`
function onMapDown(e: PointerEvent) {
  if (!mainButton(e)) return
  const r = mapBox.value!.getBoundingClientRect()
  const at = ((e.clientX - r.left) / (r.width || 1)) * 100
  const w = mapWindow.value
  // Taking the window by where it was grabbed; anywhere else brings it there
  const grab = at >= w.left && at <= w.left + w.width ? at - w.left : w.width / 2
  press.start(e, { kind: 'map', grab }, { now: true })
}
function scrollMap(clientX: number, grab: number) {
  const r = mapBox.value?.getBoundingClientRect()
  if (!r || !scroller.value) return
  scroller.value.scrollLeft = ((((clientX - r.left) / (r.width || 1)) * 100 - grab) / 100) * contentWidth.value
  axis.readView()
}

// ─── Hover ──────────────────────────────────────────────────────────────────────────────────────────────────────
const hoverX = ref<number | null>(null)
const hoverTime = computed(() => (hoverX.value === null ? 0 : axis.timeAt(hoverX.value)))
function onHover(e: PointerEvent) {
  if (!props.hover || props.disabled || !total.value || e.pointerType === 'touch' || press.isActive()) return
  hoverX.value = xOf(timeAtClient(e.clientX))
}
/** The time bubble: at the pointer, or at the edge being dragged */
const bubble = computed(() => {
  if (dragging.value && dragKind.value === 'scrub') return { x: playX.value, time: now.value, text: text(now.value) }
  const range = draft.value ?? trimDraft.value
  if (range) return { x: xOf((range.start + range.end) / 2), time: range.start, text: rangeText(range) }
  if (hoverX.value === null) return null
  return { x: hoverX.value, time: hoverTime.value, text: text(hoverTime.value) }
})
// Kept inside the view: a bubble centered on the first second would be cut
const bubbleX = computed(() => {
  const v = axis.view.value
  const half = (bubble.value ? bubble.value.text.length * 3.6 : 0) + 12
  return Math.max(v.left + half, Math.min(v.left + axis.viewWidth.value - half, bubble.value?.x ?? 0))
})

// ─── Keyboard ───────────────────────────────────────────────────────────────────────────────────────────────────
// Physical arrows, not logicalKey: time runs left to right in every page
function arrow(e: KeyboardEvent): number {
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') return 1
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') return -1
  return 0
}
function onKeydown(e: KeyboardEvent) {
  if (props.disabled || !total.value || e.ctrlKey || e.metaKey || e.altKey) return
  const dir = arrow(e)
  const step = props.keyStep ?? Math.min(5, rulerSteps(pps.value || 1, 72).minor)
  if (dir) seek(now.value + dir * step)
  else if (e.key === 'PageUp') seek(now.value + total.value / 10)
  else if (e.key === 'PageDown') seek(now.value - total.value / 10)
  else if (e.key === 'Home') seek(0)
  else if (e.key === 'End') seek(total.value)
  else if (e.key === '+' || e.key === '=') zoomAtPlayhead(1)
  else if (e.key === '-') zoomAtPlayhead(-1)
  else if (e.key === '0') axis.fit()
  else if (e.key === 'Enter' && props.creatable && editable.value) {
    // A tenth of what's in view, from the playhead (or ending at it, at the very end)
    const length = Math.max(props.minRegion, total.value / zoomNow.value / 10)
    const start = Math.max(0, Math.min(now.value, total.value - length))
    addRegion(start, Math.min(total.value, start + length))
  } else return
  e.preventDefault()
  axis.reveal(now.value)
}
/** Zooming from the keyboard keeps the playhead where it is, when it's in sight */
function zoomAtPlayhead(dir: 1 | -1) {
  const at = axis.inView(now.value) ? { px: playX.value - axis.view.value.left, time: now.value } : {}
  axis.zoomTo(axis.target.value * (dir > 0 ? 1.6 : 1 / 1.6), at)
}
function nudge(e: KeyboardEvent): number {
  return arrow(e) * (e.shiftKey ? 1 : 0.1)
}
function onRegionKey(e: KeyboardEvent, r: WaveformRegion, part: Part) {
  if (props.disabled) return
  if (e.key === 'Enter' || e.key === ' ') {
    selectedModel.value = r.id
    emit('region-click', r, e)
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit(r)) {
    removeRegion(r)
    slider.value?.focus()
  } else if (nudge(e)) {
    if (canEdit(r)) {
      const next = moved(r, part, (part === 'end' ? r.end : r.start) + nudge(e))
      putRegion(next)
      emit('region-change', next)
      axis.reveal(part === 'end' ? next.end : next.start)
    }
  } else return
  e.preventDefault()
}
function onTrimKey(e: KeyboardEvent, part: 'start' | 'end') {
  if (!editable.value) return
  const range = trimNow.value
  let next: WaveformRange
  if (nudge(e)) next = moved(range, part, range[part] + nudge(e))
  else if (e.key === 'Home') next = moved(range, part, 0)
  else if (e.key === 'End') next = moved(range, part, total.value)
  else return
  e.preventDefault()
  trimModel.value = next
  axis.reveal(next[part])
}
const slider = ref<HTMLElement>()

// Down here because they run at once, and use the axis and the drag
watch(element, (el, old) => {
  for (const e of MEDIA_EVENTS) {
    old?.removeEventListener(e, onMedia)
    el?.addEventListener(e, onMedia)
  }
  if (el) onMedia()
}, { immediate: true, flush: 'post' })
// A player without an element runs on its own clock
watch(() => (player.value && !element.value ? player.value.currentTime.value : null), (v) => { if (v !== null) advance(v) }, { immediate: true })
watch(() => props.currentTime, (v) => {
  if (v === undefined || v === now.value) return
  // The app moved it, so the media goes along (what comes back from our own update is where it already is)
  if (props.media && Math.abs(v - now.value) > 0.05) seek(v, false)
  else moveTo(v)
})


let mapObserver: ResizeObserver | undefined
onMounted(() => {
  if (props.src && !props.peaks) load()
  redraw()
})
watch(mapBox, (el) => {
  mapObserver?.disconnect()
  if (!el || typeof ResizeObserver === 'undefined') return
  mapObserver = new ResizeObserver(redraw)
  mapObserver.observe(el)
})
onBeforeUnmount(() => {
  cancelLoad()
  cancelAnimationFrame(raf)
  cancelAnimationFrame(drawRaf)
  mapObserver?.disconnect()
  for (const e of MEDIA_EVENTS) element.value?.removeEventListener(e, onMedia)
})

defineExpose({
  /** Moves the playhead (and the media) to a time in seconds */
  seek: (seconds: number) => seek(seconds),
  /** Zooms in a step around the middle */
  zoomIn: axis.zoomIn,
  /** Zooms out a step */
  zoomOut: axis.zoomOut,
  /** Back to all of it in the width */
  fit: axis.fit,
  /** Zooms so a range fills the view */
  zoomToRange: (start: number, end: number) => axis.zoomToRange(start, end),
  /** Scrolls a time into the view */
  reveal: (seconds: number) => axis.reveal(seconds, 'center'),
  /** Loads `src` again */
  reload: load,
  /** The decoded audio's peaks, one entry per channel, to save and pass as `peaks` next time */
  getPeaks: (buckets: number) => sources.value.map((s) => (s.samples ? computePeaks(s.samples, buckets) : peaksInRange(s, 0, s.length, buckets))),
})
</script>

<template>
  <div
    ref="root"
    v-bind="$attrs"
    class="m3-waveform"
    :class="disabled && 'opacity-38'"
    role="group"
    :aria-label="label ?? t.waveformLabel"
    :aria-busy="loading || undefined"
    :aria-disabled="disabled || undefined"
  >
    <div class="relative" dir="ltr">
      <div
        ref="scroller"
        class="m3-waveform__scroller overflow-x-auto overflow-y-hidden rounded-sm outline-none"
        :class="mapShown ? 'scrollbar-none' : ''"
        tabindex="-1"
        :style="{ touchAction: scrollable ? 'pan-x pan-y' : 'pan-y' }"
        @pointermove="onHover"
        @pointerleave="hoverX = null"
        @keydown.self="onKeydown"
      >
        <div class="relative select-none" :style="{ width: total ? `${contentWidth}px` : '100%' }">
          <!-- Ruler -->
          <div
            v-if="ruler"
            class="relative h-6 touch-none overflow-hidden"
            :class="!disabled && total > 0 && 'cursor-ew-resize'"
            aria-hidden="true"
            data-wave-ruler
            @pointerdown="onStageDown($event, true)"
          >
            <div v-for="tick in ticks" :key="tick.time" class="absolute bottom-0 border-s border-outline-variant" :class="tick.major ? 'h-3' : 'h-1.5'" :style="{ left: `${xOf(tick.time)}px` }">
              <span v-if="tick.major" class="absolute bottom-0.5 start-1 whitespace-nowrap font-mono text-label-small leading-none text-on-surface-variant">{{ tick.label }}</span>
            </div>
          </div>

          <!-- Wave -->
          <div
            class="relative"
            :class="!disabled && total > 0 && (creatable && editable ? 'cursor-text' : 'cursor-pointer')"
            :style="{ height: `${stageHeight}px` }"
            data-wave-stage
            @pointerdown="onStageDown($event)"
            @click="onStageClick"
          >
            <div
              ref="slider"
              class="absolute inset-0 rounded-sm outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
              role="slider"
              :tabindex="disabled ? -1 : 0"
              :aria-label="t.seekBar"
              aria-valuemin="0"
              :aria-valuemax="roundTime(total)"
              :aria-valuenow="roundTime(now)"
              :aria-valuetext="formatMessage(t.seekBarValue, { position: text(now), duration: text(total) })"
              :aria-disabled="disabled || undefined"
              @keydown="onKeydown"
            />
            <canvas ref="trackCanvas" class="pointer-events-none absolute top-0" aria-hidden="true" :style="{ left: `${canvasX}px`, width: `${canvasW}px`, height: `${stageHeight}px`, color: colorOf(trackColor) }" />
            <div class="pointer-events-none absolute inset-y-0 overflow-hidden" aria-hidden="true" :style="{ left: `${canvasX}px`, width: `${Math.max(0, Math.min(canvasW, playX - canvasX))}px` }">
              <canvas ref="playedCanvas" class="absolute start-0 top-0 max-w-none" :style="{ width: `${canvasW}px`, height: `${stageHeight}px`, color: colorOf(color) }" />
            </div>
            <div v-if="!sources.length" class="pointer-events-none absolute inset-x-0 border-t-2 border-dotted border-outline-variant" :class="mirror ? 'top-1/2' : 'bottom-0'" aria-hidden="true" />

            <template v-if="total">
              <!-- Regions -->
              <div
                v-for="r in visibleRegions"
                :key="r.id"
                class="m3-waveform__region group/region absolute inset-y-0"
                :class="[r.id === selectedModel && 'm3-waveform__region--on', canEdit(r) && r.id !== 'm3-new-region' && (dragging ? 'cursor-grabbing' : 'cursor-grab')]"
                role="group"
                :aria-label="regionName(r)"
                :style="regionStyle(r)"
                :data-region="r.id"
                @pointerdown.stop="onRegionDown($event, r, 'move')"
                @click.stop="onRegionClick($event, r)"
              >
                <div
                  class="absolute inset-0 rounded-xs outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-secondary"
                  role="slider"
                  :tabindex="disabled ? -1 : 0"
                  :aria-label="regionName(r)"
                  aria-valuemin="0"
                  :aria-valuemax="roundTime(total)"
                  :aria-valuenow="r.start"
                  :aria-valuetext="rangeText(r) + (r.loop ? `, ${t.waveformLoop}` : '')"
                  :aria-readonly="!canEdit(r) || undefined"
                  @keydown="onRegionKey($event, r, 'move')"
                />
                <div class="pointer-events-none absolute inset-0 overflow-hidden">
                  <slot name="region" :region="r" :selected="r.id === selectedModel" :remove="() => removeRegion(r)">
                    <span v-if="r.label || r.loop" class="m3-waveform__tag absolute start-0.5 top-0.5 flex max-w-[calc(100%-4px)] items-center gap-1 rounded-xs px-1.5 py-0.5 text-label-small">
                      <MIcon v-if="r.loop" name="repeat" :size="12" />
                      <span v-if="r.label" class="truncate" dir="auto">{{ r.label }}</span>
                    </span>
                  </slot>
                </div>
                <template v-if="canEdit(r) && r.id !== 'm3-new-region'">
                  <div
                    v-for="part in (['start', 'end'] as const)"
                    :key="part"
                    class="m3-waveform__edge absolute inset-y-0 w-2 cursor-ew-resize touch-none outline-none focus-visible:outline-2 focus-visible:outline-secondary"
                    :class="part === 'start' ? '-left-1' : '-right-1'"
                    role="slider"
                    tabindex="0"
                    :aria-label="formatMessage(part === 'start' ? t.waveformStart : t.waveformEnd, { name: regionName(r) })"
                    aria-valuemin="0"
                    :aria-valuemax="roundTime(total)"
                    :aria-valuenow="r[part]"
                    :aria-valuetext="text(r[part])"
                    :data-edge="part"
                    @pointerdown.stop="onRegionDown($event, r, part)"
                    @click.stop
                    @keydown.stop="onRegionKey($event, r, part)"
                  />
                </template>
              </div>

              <!-- Trim -->
              <template v-if="trimmable">
                <div class="pointer-events-none absolute inset-y-0 start-0 bg-surface/75" :style="{ width: `${xOf(trimNow.start)}px` }" data-wave-dim />
                <div class="pointer-events-none absolute inset-y-0 end-0 bg-surface/75" :style="{ left: `${xOf(trimNow.end)}px` }" data-wave-dim />
                <div class="pointer-events-none absolute inset-y-0 border-y-2 border-primary" :style="{ left: `${xOf(trimNow.start)}px`, width: `${xOf(trimNow.end) - xOf(trimNow.start)}px` }" />
                <div
                  v-for="part in (['start', 'end'] as const)"
                  :key="part"
                  class="m3-waveform__edge absolute inset-y-0 grid w-3 touch-none place-items-center bg-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
                  :class="[part === 'start' ? 'rounded-s-sm' : '-translate-x-full rounded-e-sm', editable && 'cursor-ew-resize']"
                  :style="{ left: `${xOf(trimNow[part])}px` }"
                  role="slider"
                  :tabindex="disabled ? -1 : 0"
                  :aria-label="part === 'start' ? t.waveformTrimStart : t.waveformTrimEnd"
                  aria-valuemin="0"
                  :aria-valuemax="roundTime(total)"
                  :aria-valuenow="trimNow[part]"
                  :aria-valuetext="text(trimNow[part])"
                  :aria-readonly="!editable || undefined"
                  :data-trim="part"
                  @pointerdown.stop="onTrimDown($event, part)"
                  @click.stop
                  @keydown.stop="onTrimKey($event, part)"
                >
                  <span class="h-5 w-0.5 rounded-full bg-on-primary" />
                </div>
              </template>

              <!-- Markers -->
              <button
                v-for="(m, i) in markers"
                :key="m.id ?? i"
                type="button"
                class="m3-waveform__marker absolute bottom-0 flex items-center gap-1 rounded-e-xs px-1.5 py-0.5 text-label-small outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-secondary"
                :class="!disabled && 'cursor-pointer'"
                :disabled="disabled"
                :aria-label="[m.label, text(m.time)].filter(Boolean).join(', ')"
                :style="{ left: `${xOf(m.time)}px`, '--m3-wave-region': colorOf(m.color ?? 'secondary'), '--m3-wave-on-region': colorOf(contentRoleFor(m.color ?? 'secondary')) ?? '#fff', '--m3-wave-h': `${stageHeight}px` }"
                @pointerdown.stop
                @click.stop="onMarker(m)"
              >
                <slot name="marker" :marker="m">
                  <MIcon v-if="m.icon || !m.label" :name="m.icon ?? 'flag'" :size="12" />
                  <span v-if="m.label" class="max-w-32 truncate" dir="auto">{{ m.label }}</span>
                </slot>
              </button>

              <!-- Playhead, hover -->
              <div v-if="hoverX !== null" class="pointer-events-none absolute inset-y-0 w-px bg-on-surface/50" :style="{ left: `${hoverX}px` }" />
              <div class="pointer-events-none absolute inset-y-0 -ms-px w-0.5 rounded-full bg-on-surface" data-wave-playhead :style="{ left: `${playX}px` }" />
              <div v-if="bubble" class="pointer-events-none absolute top-1 z-1 -translate-x-1/2 whitespace-nowrap rounded-xs bg-inverse-surface px-2 py-1 font-mono text-label-small text-inverse-on-surface" data-wave-bubble :style="{ left: `${bubbleX}px` }">
                <slot name="hover" :time="bubble.time" :text="bubble.text">{{ bubble.text }}</slot>
              </div>
            </template>
          </div>
        </div>
      </div>

      <div v-if="loading" class="pointer-events-none absolute inset-0 grid place-items-center">
        <slot name="loading"><MProgressBar class="w-1/2 max-w-60" :label="t.waveformLoading" hide-label /></slot>
      </div>
      <div v-else-if="failure" class="absolute inset-0 grid place-items-center" dir="auto" role="alert">
        <slot name="error" :error="failure" :retry="load">
          <div class="flex flex-wrap items-center justify-center gap-x-2 rounded-lg bg-surface-container-high px-4 py-1 text-body-medium text-on-surface">
            <MIcon name="error" :size="20" class="text-error" />
            {{ t.waveformError }}
            <MButton variant="text" size="sm" @click="load">{{ t.waveformRetry }}</MButton>
          </div>
        </slot>
      </div>
    </div>

    <div v-if="mapShown || (zoomControls && total)" class="mt-2 flex items-center gap-1">
      <div v-if="mapShown" ref="mapBox" class="relative h-7 min-w-0 flex-1 cursor-pointer touch-none overflow-hidden rounded-xs bg-surface-container" dir="ltr" aria-hidden="true" data-wave-map @pointerdown="onMapDown">
        <canvas ref="mapCanvas" class="absolute start-0 top-0 size-full" :style="{ color: colorOf(trackColor) }" />
        <span v-for="r in regionList" :key="r.id" class="absolute inset-y-0 opacity-40" :style="{ left: percent(r.start), width: percent(r.end - r.start), background: colorOf(r.color ?? 'tertiary') }" />
        <span class="absolute inset-y-0 w-0.5 bg-primary" :style="{ left: percent(now) }" />
        <span class="absolute inset-y-0 rounded-xs border-2 border-primary bg-primary/12" :style="{ left: `${mapWindow.left}%`, width: `${mapWindow.width}%` }" data-wave-window />
      </div>
      <div v-else class="flex-1" />
      <template v-if="zoomControls">
        <MIconButton icon="remove" size="xs" :aria-label="t.zoomOut" :disabled="disabled || !axis.canZoomOut.value" @click="zoomAtPlayhead(-1)" />
        <MIconButton icon="add" size="xs" :aria-label="t.zoomIn" :disabled="disabled || !axis.canZoomIn.value" @click="zoomAtPlayhead(1)" />
      </template>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-waveform {
    min-width: 0;
  }
}
.m3-waveform__region::before {
  content: '';
  position: absolute;
  inset: 0;
  border-inline: 2px solid var(--m3-wave-region);
  border-radius: 4px;
  background: color-mix(in srgb, var(--m3-wave-region) 20%, transparent);
}
.m3-waveform__region:hover::before {
  background: color-mix(in srgb, var(--m3-wave-region) 28%, transparent);
}
.m3-waveform__region--on::before {
  box-shadow: inset 0 0 0 2px var(--m3-wave-region);
  background: color-mix(in srgb, var(--m3-wave-region) 32%, transparent);
}
.m3-waveform__tag,
.m3-waveform__marker {
  background: var(--m3-wave-region);
  color: var(--m3-wave-on-region);
}
.m3-waveform__marker::before {
  content: '';
  position: absolute;
  inset-block-end: 0;
  left: 0;
  height: var(--m3-wave-h);
  width: 2px;
  margin-left: -1px;
  background: var(--m3-wave-region);
  pointer-events: none;
}
/* The edges are thin to look at and wide to grab with a finger */
@media (pointer: coarse) {
  .m3-waveform__edge::after {
    content: '';
    position: absolute;
    inset: 0 -14px;
  }
}
</style>

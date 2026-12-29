<script setup lang="ts">
/**
 * Internal: one track of MKeyframeTimeline, its fixed header and its lane. A component of its own so the playhead
 * moving (the timeline renders on every frame then) doesn't go through every keyframe: none of its props change.
 */
import { computed, type Slot } from 'vue'
import MIcon from './MIcon.vue'
import { SlotOutlet } from '../composables/_flowSlot'
import { colorOf, contentRoleFor, isColorRole, tonalStyle } from '../composables/_colorRole'
import { formatMessage, useLocale } from '../composables/useLocale'
import { easingFunction, type KeyframeEasing, type KeyframeId, type TimelineClip, type TimelineKeyframe } from '../composables/keyframes'
import { rowItems, trackRows, type TimelineItem, type TrackRow } from '../composables/_keyframeEdit'

export interface KeyframeRowActions {
  itemDown: (e: PointerEvent, id: KeyframeId) => void
  itemClick: (e: MouseEvent, id: KeyframeId) => void
  itemOpen: (id: KeyframeId) => void
  itemKey: (e: KeyboardEvent, id: KeyframeId) => void
  itemFocus: (id: KeyframeId) => void
  edgeDown: (e: PointerEvent, id: KeyframeId, edge: 'start' | 'end') => void
  laneOpen: (e: MouseEvent, row: TrackRow) => void
  pick: (row: TrackRow) => void
  toggle: (row: TrackRow, field: 'collapsed' | 'locked' | 'muted' | 'hidden') => void
}

const props = defineProps<{
  row: TrackRow
  top: number
  height: number
  inset: number
  /** The header's name over its buttons, for a narrow timeline */
  stacked: boolean
  pps: number
  pad: number
  /** Seconds rendered; anything outside is left out */
  from: number
  to: number
  selected: ReadonlySet<KeyframeId>
  /** The item that takes the Tab key, always rendered */
  current: KeyframeId | null
  active: boolean
  controls: readonly ('mute' | 'hide' | 'lock')[]
  readonly: boolean
  disabled: boolean
  time: (seconds: number) => string
  actions: KeyframeRowActions
  headerSlot?: Slot
  clipSlot?: Slot
  keyframeSlot?: Slot
}>()

const t = useLocale()
const xOf = (s: number) => props.pad + s * props.pps
const items = computed(() => rowItems(props.row))
// Before the timeline has been measured (and on the server) there's no telling what's in view: a few, not thousands
const known = computed(() => (props.to === Infinity ? items.value.slice(0, 100) : items.value))
const visible = computed(() => known.value.filter((i) => (i.end >= props.from && i.start <= props.to) || i.item.id === props.current))
const track = computed(() => props.row.track)
const trackColor = computed(() => colorOf(track.value.color ?? 'primary')!)
const canEdit = (i: TimelineItem) => !props.disabled && !props.readonly && !props.row.locked && !i.item.locked

/** From each keyframe to the next: a line, with its easing drawn over it when there's room */
const segments = computed(() => {
  const keys = known.value.filter((i): i is TimelineItem & { kind: 'keyframe' } => i.kind === 'keyframe')
  const out: { key: KeyframeId; x: number; w: number; path: string }[] = []
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, b] = [keys[i]!, keys[i + 1]!]
    if (b.start < props.from || a.start > props.to) continue
    const easing: KeyframeEasing = a.item.easing ?? track.value.easing ?? 'linear'
    const w = (b.start - a.start) * props.pps
    out.push({ key: a.item.id, x: xOf(a.start), w, path: easing === 'linear' || w < 48 ? '' : curve(easing) })
  }
  return out
})
function curve(easing: KeyframeEasing): string {
  const f = easingFunction(easing)
  let d = ''
  for (let i = 0; i <= 24; i++) {
    const p = i / 24
    // Past 0 and 1 an overshoot leaves the box, by a third at most
    d += `${i ? 'L' : 'M'}${(p * 100).toFixed(1)} ${(100 - Math.min(1.3, Math.max(-0.3, f(p))) * 100).toFixed(1)}`
  }
  return d
}

/** A folded group shows where its tracks have something */
const folded = computed(() => {
  if (!track.value.children || !track.value.collapsed) return []
  const times = new Set<number>()
  const spans: { start: number; end: number }[] = []
  for (const row of trackRows(track.value.children, true)) {
    for (const k of row.track.keyframes ?? []) times.add(k.time)
    for (const c of row.track.clips ?? []) spans.push({ start: c.start, end: c.start + c.duration })
  }
  return [...spans, ...[...times].map((s) => ({ start: s, end: s }))].filter((s) => s.end >= props.from && s.start <= props.to)
})

const isHold = (k: TimelineKeyframe) => {
  const e = k.easing ?? track.value.easing
  return e === 'hold' || e === 'step-end'
}
function valueText(v: unknown): string {
  if (typeof v === 'number') return String(+v.toFixed(3))
  return typeof v === 'string' || typeof v === 'boolean' ? String(v) : ''
}
function keyLabel(k: TimelineKeyframe): string {
  const value = valueText(k.value)
  const text = formatMessage(value ? t.keyframesKeyValue : t.keyframesKey, { track: track.value.label, time: props.time(k.time), value })
  return k.label ? `${k.label}, ${text}` : text
}
const clipLabel = (c: TimelineClip) => formatMessage(t.keyframesClip, { name: c.label || track.value.label, start: props.time(c.start), end: props.time(c.start + c.duration) })
const clipStyle = (c: TimelineClip) => ({ ...tonalStyle(c.color ?? track.value.color ?? 'primary'), left: `${xOf(c.start)}px`, width: `${Math.max(4, c.duration * props.pps)}px`, '--m3-kf-color': colorOf(c.color) ?? trackColor.value })
const headerColor = computed(() => {
  const c = track.value.color
  return c ? (isColorRole(c) && contentRoleFor(c)?.startsWith('on-surface') ? undefined : colorOf(c)) : undefined
})

const toggles = computed(() => {
  const { muted, hidden, locked, label: name } = track.value
  const all = {
    mute: { field: 'muted' as const, on: !!muted, icon: muted ? 'volume_off' : 'volume_up', label: muted ? t.keyframesUnmute : t.keyframesMute },
    hide: { field: 'hidden' as const, on: !!hidden, icon: hidden ? 'visibility_off' : 'visibility', label: hidden ? t.keyframesShow : t.keyframesHide },
    lock: { field: 'locked' as const, on: !!locked, icon: locked ? 'lock' : 'lock_open', label: locked ? t.keyframesUnlock : t.keyframesLock },
  }
  return props.controls.map((c) => ({ ...all[c], label: formatMessage(all[c].label, { name }) }))
})
</script>

<template>
  <div class="absolute inset-x-0 flex border-b border-outline-variant/50" :style="{ top: `${top}px`, height: `${height}px` }" :data-kf-row="String(track.id)">
    <div
      class="sticky start-0 z-2 flex shrink-0 border-e border-outline-variant pe-1"
      :class="[stacked ? 'flex-col justify-center' : 'items-center', active ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container-low text-on-surface']"
      :style="{ width: `${inset}px`, paddingInlineStart: `${8 + row.depth * (stacked ? 8 : 16)}px` }"
      data-kf-header
    >
      <SlotOutlet v-if="headerSlot" :fn="headerSlot" :scope="{ track, depth: row.depth, active, locked: row.locked, toggle: (field: 'collapsed' | 'locked' | 'muted' | 'hidden') => actions.toggle(row, field) }" />
      <template v-else>
        <div class="flex min-w-0 flex-1 items-center gap-1" :class="stacked && 'max-h-6 w-full'">
          <button
            v-if="track.children"
            type="button"
            class="m3-kf-button -ms-1 shrink-0 outline-none focus-visible:outline-2 focus-visible:outline-secondary"
            :disabled="disabled"
            :aria-expanded="!track.collapsed"
            :aria-label="formatMessage(track.collapsed ? t.keyframesExpand : t.keyframesCollapse, { name: track.label })"
            @click="actions.toggle(row, 'collapsed')"
          >
            <MIcon name="expand_more" :size="18" :class="['transition-transform motion-reduce:transition-none', track.collapsed && '-rotate-90']" />
          </button>
          <MIcon v-if="track.icon" :name="track.icon" :size="18" class="shrink-0" :style="{ color: headerColor }" />
          <span v-else-if="headerColor" class="size-2 shrink-0 rounded-full" :style="{ background: headerColor }" />
          <button
            type="button"
            class="min-w-0 flex-1 cursor-pointer truncate rounded-xs py-1 text-start text-label-large outline-none focus-visible:outline-2 focus-visible:outline-secondary"
            :class="(row.off || disabled) && 'opacity-60'"
            :disabled="disabled"
            :aria-pressed="active"
            :title="track.label"
            dir="auto"
            @click="actions.pick(row)"
          >
            {{ track.label }}
          </button>
        </div>
        <div class="flex shrink-0">
          <button
            v-for="b in toggles"
            :key="b.field"
            type="button"
            class="m3-kf-button outline-none focus-visible:outline-2 focus-visible:outline-secondary"
            :class="!b.on && 'text-on-surface-variant'"
            :disabled="disabled"
            :aria-label="b.label"
            :title="b.label"
            @click="actions.toggle(row, b.field)"
          >
            <MIcon :name="b.icon" :size="16" :filled="b.on" />
          </button>
        </div>
      </template>
    </div>

    <div
      class="relative min-w-0 flex-1"
      :class="[row.off && 'opacity-50', row.locked && 'm3-kf-locked']"
      :role="visible.length ? 'listbox' : undefined"
      :aria-multiselectable="visible.length ? true : undefined"
      aria-orientation="horizontal"
      :aria-label="visible.length ? track.label : undefined"
      data-kf-lane
      @dblclick="actions.laneOpen($event, row)"
    >
      <span
        v-for="s in folded"
        :key="`${s.start}-${s.end}`"
        class="pointer-events-none absolute top-1/2 -translate-y-1/2 opacity-60"
        :class="s.end > s.start ? 'h-2 rounded-full' : '-ms-1 size-2 rotate-45 rounded-[1px]'"
        :style="{ left: `${xOf(s.start)}px`, width: s.end > s.start ? `${(s.end - s.start) * pps}px` : undefined, background: trackColor }"
      />

      <span v-for="s in segments" :key="`s${s.key}`" class="pointer-events-none absolute inset-y-0" :style="{ left: `${s.x}px`, width: `${s.w}px`, color: trackColor }">
        <svg v-if="s.path" class="absolute inset-x-0 top-1/2 h-1/2 w-full -translate-y-1/2 overflow-visible opacity-60" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path :d="s.path" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" />
        </svg>
        <span v-else class="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current opacity-40" />
      </span>

      <template v-for="i in visible" :key="i.item.id">
        <div
          v-if="i.kind === 'clip'"
          class="m3-kf-clip absolute inset-y-1 rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
          :class="[selected.has(i.item.id) && 'm3-kf-clip--on', canEdit(i) && 'cursor-grab']"
          :style="clipStyle(i.item)"
          role="option"
          :tabindex="!disabled && i.item.id === current ? 0 : -1"
          :aria-selected="selected.has(i.item.id)"
          :aria-label="clipLabel(i.item)"
          :aria-disabled="!canEdit(i) || undefined"
          :data-kf-item="String(i.item.id)"
          @pointerdown="actions.itemDown($event, i.item.id)"
          @click="actions.itemClick($event, i.item.id)"
          @dblclick.stop="actions.itemOpen(i.item.id)"
          @keydown="actions.itemKey($event, i.item.id)"
          @focus="actions.itemFocus(i.item.id)"
        >
          <div class="absolute inset-0 overflow-hidden rounded-[inherit]">
            <SlotOutlet v-if="clipSlot" :fn="clipSlot" :scope="{ clip: i.item, track, selected: selected.has(i.item.id), width: i.item.duration * pps }" />
            <div v-else class="flex h-full items-center gap-1 px-2.5 text-label-medium">
              <MIcon v-if="i.item.icon" :name="i.item.icon" :size="16" class="shrink-0" />
              <span class="truncate" dir="auto">{{ i.item.label }}</span>
            </div>
          </div>
          <template v-if="canEdit(i)">
            <span
              v-for="edge in (['start', 'end'] as const)"
              :key="edge"
              class="m3-kf-edge absolute inset-y-0 w-2 cursor-ew-resize touch-none"
              :class="edge === 'start' ? 'left-0' : 'right-0'"
              :data-kf-edge="edge"
              @pointerdown.stop="actions.edgeDown($event, i.item.id, edge)"
            />
          </template>
        </div>
        <div
          v-else
          class="m3-kf-key absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-secondary"
          :class="[selected.has(i.item.id) && 'm3-kf-key--on', canEdit(i) && 'cursor-grab']"
          :style="{ left: `${xOf(i.item.time)}px`, '--m3-kf-color': colorOf(i.item.color) ?? trackColor }"
          role="option"
          :tabindex="!disabled && i.item.id === current ? 0 : -1"
          :aria-selected="selected.has(i.item.id)"
          :aria-label="keyLabel(i.item)"
          :aria-disabled="!canEdit(i) || undefined"
          :title="i.item.label"
          :data-kf-item="String(i.item.id)"
          @pointerdown="actions.itemDown($event, i.item.id)"
          @click="actions.itemClick($event, i.item.id)"
          @dblclick.stop="actions.itemOpen(i.item.id)"
          @keydown="actions.itemKey($event, i.item.id)"
          @focus="actions.itemFocus(i.item.id)"
        >
          <SlotOutlet v-if="keyframeSlot" :fn="keyframeSlot" :scope="{ keyframe: i.item, track, selected: selected.has(i.item.id) }" />
          <span v-else class="m3-kf-shape" :class="!isHold(i.item) && 'rotate-45'" />
        </div>
      </template>
    </div>
  </div>
</template>

<style>
.m3-kf-button {
  position: relative;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: 9999px;
  cursor: pointer;
}
.m3-kf-button:disabled {
  cursor: default;
}
.m3-kf-button:not(:disabled):hover {
  background: color-mix(in srgb, currentColor 8%, transparent);
}
.m3-kf-shape {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: var(--m3-kf-color);
  box-shadow: 0 0 0 2px var(--color-surface-container-low);
}
.m3-kf-key:hover .m3-kf-shape {
  box-shadow: 0 0 0 2px var(--color-surface-container-low), 0 0 0 8px color-mix(in srgb, var(--m3-kf-color) 16%, transparent);
}
.m3-kf-key--on .m3-kf-shape,
.m3-kf-key--on:hover .m3-kf-shape {
  background: var(--color-on-surface);
  box-shadow: 0 0 0 3px var(--m3-kf-color);
}
.m3-kf-clip {
  border: 1px solid color-mix(in srgb, var(--m3-kf-color) 50%, transparent);
}
.m3-kf-clip--on {
  box-shadow: 0 0 0 2px var(--m3-kf-color);
}
.m3-kf-edge::before {
  content: '';
  position: absolute;
  inset-block: 25%;
  left: 3px;
  width: 2px;
  border-radius: 2px;
  background: currentColor;
  opacity: 0;
}
.m3-kf-clip:hover .m3-kf-edge::before,
.m3-kf-clip--on .m3-kf-edge::before {
  opacity: 0.6;
}
.m3-kf-locked {
  background: repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--color-on-surface) 5%, transparent) 6px 8px);
}
/* A keyframe is small to look at and has to be big enough for a finger */
@media (pointer: coarse) {
  .m3-kf-key::after {
    content: '';
    position: absolute;
    inset: -10px -6px;
  }
  .m3-kf-edge {
    width: 16px;
  }
}
</style>

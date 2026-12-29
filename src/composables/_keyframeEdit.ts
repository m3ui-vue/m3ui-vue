// Internal: MKeyframeTimeline's edits as pure functions. Each takes the tracks and returns new ones, sharing whatever
// didn't change, so the consumer's data is never touched and a drag can be recomputed from its start at every move.
import { roundTime } from './_timeRuler'
import type { KeyframeEasing, KeyframeId, TimelineClip, TimelineKeyframe, TimelineTrack } from './keyframes'

export interface TrackRow {
  track: TimelineTrack
  depth: number
  /** The track or a group around it is locked */
  locked: boolean
  /** The track or a group around it is muted or hidden */
  off: boolean
  parent: TimelineTrack | null
}

/** The tracks as rows from top to bottom; without `all`, those inside a collapsed group are left out */
export function trackRows(tracks: readonly TimelineTrack[], all = false): TrackRow[] {
  const out: TrackRow[] = []
  const walk = (list: readonly TimelineTrack[], depth: number, parent: TrackRow | null) => {
    for (const track of list) {
      const row: TrackRow = {
        track,
        depth,
        locked: !!track.locked || !!parent?.locked,
        off: !!track.muted || !!track.hidden || !!parent?.off,
        parent: parent?.track ?? null,
      }
      out.push(row)
      if (track.children && (all || !track.collapsed)) walk(track.children, depth + 1, row)
    }
  }
  walk(tracks, 0, null)
  return out
}

/** Every track passed through `fn`, children first; branches it leaves alone keep their identity */
export function mapTracks(tracks: readonly TimelineTrack[], fn: (track: TimelineTrack) => TimelineTrack): TimelineTrack[] {
  let changed = false
  const out = tracks.map((track) => {
    let t = track
    if (track.children) {
      const children = mapTracks(track.children, fn)
      if (children !== track.children) t = { ...track, children }
    }
    t = fn(t)
    if (t !== track) changed = true
    return t
  })
  return changed ? out : (tracks as TimelineTrack[])
}

export type TimelineItem = { track: TimelineTrack; row: TrackRow } & (
  | { kind: 'keyframe'; item: TimelineKeyframe; start: number; end: number }
  | { kind: 'clip'; item: TimelineClip; start: number; end: number }
)

/** A row's keyframes and clips in time order */
export function rowItems(row: TrackRow): TimelineItem[] {
  const { track } = row
  const out: TimelineItem[] = []
  for (const c of track.clips ?? []) out.push({ track, row, kind: 'clip', item: c, start: c.start, end: c.start + c.duration })
  for (const k of track.keyframes ?? []) out.push({ track, row, kind: 'keyframe', item: k, start: k.time, end: k.time })
  return out.sort((a, b) => a.start - b.start)
}

const byTime = (a: TimelineKeyframe, b: TimelineKeyframe) => a.time - b.time
const byStart = (a: TimelineClip, b: TimelineClip) => a.start - b.start

/** Moves items by `delta` seconds; with `toTrack`, clips also go to that track */
export function moveItems(tracks: readonly TimelineTrack[], ids: ReadonlySet<KeyframeId>, delta: number, toTrack?: KeyframeId | null): TimelineTrack[] {
  const travelling: TimelineClip[] = []
  const shift = (c: TimelineClip): TimelineClip => ({ ...c, start: roundTime(c.start + delta) })
  if (toTrack != null) {
    for (const { track } of trackRows(tracks, true)) {
      if (track.id !== toTrack) travelling.push(...(track.clips ?? []).filter((c) => ids.has(c.id)).map(shift))
    }
  }
  return mapTracks(tracks, (track) => {
    const keyframes = track.keyframes?.some((k) => ids.has(k.id))
      ? track.keyframes.map((k) => (ids.has(k.id) ? { ...k, time: roundTime(k.time + delta) } : k)).sort(byTime)
      : track.keyframes
    let clips = track.clips
    if (clips?.some((c) => ids.has(c.id))) {
      const leaves = toTrack != null && track.id !== toTrack
      clips = leaves ? clips.filter((c) => !ids.has(c.id)) : clips.map((c) => (ids.has(c.id) ? shift(c) : c)).sort(byStart)
    }
    if (track.id === toTrack && travelling.length) clips = [...(clips ?? []), ...travelling].sort(byStart)
    return keyframes === track.keyframes && clips === track.clips ? track : { ...track, ...(keyframes && { keyframes }), ...(clips && { clips }) }
  })
}

export function resizeClip(tracks: readonly TimelineTrack[], id: KeyframeId, start: number, duration: number): TimelineTrack[] {
  return mapTracks(tracks, (track) =>
    track.clips?.some((c) => c.id === id)
      ? { ...track, clips: track.clips.map((c) => (c.id === id ? { ...c, start: roundTime(start), duration: roundTime(duration) } : c)).sort(byStart) }
      : track)
}

export function removeItems(tracks: readonly TimelineTrack[], ids: ReadonlySet<KeyframeId>): TimelineTrack[] {
  return mapTracks(tracks, (track) => {
    const k = track.keyframes?.some((x) => ids.has(x.id))
    const c = track.clips?.some((x) => ids.has(x.id))
    if (!k && !c) return track
    return {
      ...track,
      ...(k && { keyframes: track.keyframes!.filter((x) => !ids.has(x.id)) }),
      ...(c && { clips: track.clips!.filter((x) => !ids.has(x.id)) }),
    }
  })
}

export function setEasing(tracks: readonly TimelineTrack[], ids: ReadonlySet<KeyframeId>, easing: KeyframeEasing): TimelineTrack[] {
  return mapTracks(tracks, (track) =>
    track.keyframes?.some((k) => ids.has(k.id))
      ? { ...track, keyframes: track.keyframes.map((k) => (ids.has(k.id) ? { ...k, easing } : k)) }
      : track)
}

export function patchTrack(tracks: readonly TimelineTrack[], id: KeyframeId, patch: Partial<TimelineTrack>): TimelineTrack[] {
  return mapTracks(tracks, (track) => (track.id === id ? { ...track, ...patch } : track))
}

export interface AddedItems {
  track: KeyframeId
  keyframes: TimelineKeyframe[]
  clips: TimelineClip[]
}

export function insertItems(tracks: readonly TimelineTrack[], added: readonly AddedItems[]): TimelineTrack[] {
  return mapTracks(tracks, (track) => {
    const mine = added.filter((a) => a.track === track.id)
    const keyframes = mine.flatMap((a) => a.keyframes)
    const clips = mine.flatMap((a) => a.clips)
    if (!keyframes.length && !clips.length) return track
    return {
      ...track,
      ...(keyframes.length && { keyframes: [...(track.keyframes ?? []), ...keyframes].sort(byTime) }),
      ...(clips.length && { clips: [...(track.clips ?? []), ...clips].sort(byStart) }),
    }
  })
}

/** The items as they are, by track: what's copied, and what a drag with Alt duplicates */
export function pickItems(tracks: readonly TimelineTrack[], ids: ReadonlySet<KeyframeId>): AddedItems[] {
  return trackRows(tracks, true)
    .map(({ track }) => ({
      track: track.id,
      keyframes: (track.keyframes ?? []).filter((k) => ids.has(k.id)),
      clips: (track.clips ?? []).filter((c) => ids.has(c.id)),
    }))
    .filter((a) => a.keyframes.length || a.clips.length)
}

/** Copies with ids of their own, `delta` seconds later */
export function cloneItems(items: readonly AddedItems[], delta: number, newId: (kind: 'keyframe' | 'clip') => KeyframeId): AddedItems[] {
  return items.map((a) => ({
    track: a.track,
    keyframes: a.keyframes.map((k) => ({ ...k, id: newId('keyframe'), time: roundTime(k.time + delta) })),
    clips: a.clips.map((c) => ({ ...c, id: newId('clip'), start: roundTime(c.start + delta) })),
  }))
}

/** Where a set of items starts and ends, or null when it's empty */
export function itemsSpan(items: readonly AddedItems[]): { start: number; end: number } | null {
  let start = Infinity
  let end = -Infinity
  for (const a of items) {
    for (const k of a.keyframes) { start = Math.min(start, k.time); end = Math.max(end, k.time) }
    for (const c of a.clips) { start = Math.min(start, c.start); end = Math.max(end, c.start + c.duration) }
  }
  return start === Infinity ? null : { start, end }
}

/** The end of the last thing on the timeline */
export function contentEnd(tracks: readonly TimelineTrack[]): number {
  let end = 0
  for (const { track } of trackRows(tracks, true)) {
    for (const k of track.keyframes ?? []) end = Math.max(end, k.time)
    for (const c of track.clips ?? []) end = Math.max(end, c.start + c.duration)
  }
  return end
}

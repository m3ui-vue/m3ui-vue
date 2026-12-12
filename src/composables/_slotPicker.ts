/*
 * Internal (not exported from index.ts): the pure part of MSlotPicker, testable without mounting. Turns what the
 * consumer passes as a day's availability (times, slot objects, from–to ranges) into a sorted list of slots, and
 * reads "now" and a time zone's name in a given zone.
 */

/** One bookable time of a day */
export interface SlotInfo {
  /** Start, `HH:mm` (24h) */
  time: string
  /** Taken already: shown struck through, can't be picked */
  booked?: boolean
  /** Can't be picked (closed, too soon…) without reading as booked */
  disabled?: boolean
  /** Replaces the formatted time on the button */
  label?: string
  /** Anything of the consumer's, handed back in the `#slot` slot */
  data?: unknown
}

/** A stretch of the day split into slots of `duration` minutes (every `interval`, default `duration`) */
export interface SlotRange {
  /** `HH:mm` */
  from: string
  /** `HH:mm`: the last slot ends at or before it */
  to: string
}

/** What a day's availability is given as: a start time, a slot, or a range of slots */
export type SlotEntry = string | SlotInfo | SlotRange

/**
 * A day's slots: a record by date (`YYYY-MM-DD`; days missing or without a free slot can't be picked), or a function
 * of the date returning them, directly or as a promise (MSlotPicker shows its loading state meanwhile)
 */
export type SlotAvailability = Record<string, SlotEntry[]> | ((date: string) => SlotEntry[] | Promise<SlotEntry[]>)

/** Minutes since midnight of an `HH:mm` (or `H:mm`) time; NaN when it isn't one */
export function toMinutes(time: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

/** `HH:mm` of minutes since midnight */
export function fromMinutes(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

/** The entries as slots sorted by time, ranges split every `interval` minutes into `duration`-long slots, duplicates merged */
export function expandSlots(entries: readonly SlotEntry[] | null | undefined, duration: number, interval = duration): SlotInfo[] {
  const byTime = new Map<string, SlotInfo>()
  const step = Math.max(1, interval || duration || 30)
  for (const e of entries ?? []) {
    if (typeof e === 'string') {
      const t = toMinutes(e)
      if (!Number.isNaN(t) && !byTime.has(fromMinutes(t))) byTime.set(fromMinutes(t), { time: fromMinutes(t) })
    } else if ('from' in e) {
      const from = toMinutes(e.from)
      const to = toMinutes(e.to)
      if (Number.isNaN(from) || Number.isNaN(to)) continue
      for (let t = from; t + duration <= to; t += step) {
        if (!byTime.has(fromMinutes(t))) byTime.set(fromMinutes(t), { time: fromMinutes(t) })
      }
    } else {
      const t = toMinutes(e.time)
      // An explicit slot wins over a plain time or range entry at the same start (it can say it's booked)
      if (!Number.isNaN(t)) byTime.set(fromMinutes(t), { ...e, time: fromMinutes(t) })
    }
  }
  return [...byTime.values()].sort((a, b) => toMinutes(a.time) - toMinutes(b.time))
}

/** Whether a slot can be picked */
export const isFreeSlot = (s: SlotInfo) => !s.booked && !s.disabled

/** Today's date (`YYYY-MM-DD`) and the time (`HH:mm`) in a time zone (the device's without one) */
export function nowInZone(timeZone?: string, now = new Date()): { date: string; time: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
    return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
  } catch {
    const p = (n: number) => String(n).padStart(2, '0')
    return { date: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, time: `${p(now.getHours())}:${p(now.getMinutes())}` }
  }
}

/** The device's time zone (IANA), `UTC` where the engine can't tell */
export function deviceTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

/** A time zone as people read it: its generic name and its offset ("Argentina Time (GMT-3)"), the IANA id as a fallback */
export function timeZoneLabel(timeZone: string, lang: string, at = new Date()): string {
  const part = (style: Intl.DateTimeFormatOptions['timeZoneName']) => {
    try {
      return new Intl.DateTimeFormat(lang, { timeZone, timeZoneName: style }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value
    } catch { return undefined }
  }
  const name = part('longGeneric') ?? part('long')
  const offset = part('shortOffset')
  if (name && offset && name !== offset) return `${name} (${offset})`
  return name ?? offset ?? timeZone
}

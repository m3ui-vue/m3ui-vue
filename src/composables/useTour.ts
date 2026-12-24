import { computed, nextTick, ref, shallowReactive, shallowRef, type ComputedRef, type Ref } from 'vue'
import type { TourRoute, TourSkipReason, TourStep } from '../components/MTour.vue'
import { onStoragePrefix, storageKey } from './_storageKeys'
import { devWarn } from './_devWarn'

/*
 * Tours started from anywhere and remembered. `defineTour()` registers one, `useTour()` starts and drives it, and a
 * single <MTourHost> (in App.vue, outside the router view) shows it, so it outlives the pages it goes through.
 */

export interface TourDefinition {
  id: string
  /** The steps, or a function giving them when the tour starts (for texts that follow the app's language) */
  steps: TourStep[] | (() => TourStep[])
  /** Its name, for a list of tours or a checklist */
  title?: string
  /** `tour` shows the app around; `tutorial` has the user do things while the page stays usable */
  mode?: 'tour' | 'tutorial'
  /** Change it when the tour changes enough to be shown again to who has already seen it */
  version?: string | number
  /**
   * Starts on its own, once, for who hasn't seen it. It waits for a good moment: nothing open, no typing, a pause in
   * the activity, its first step's page on screen; and at most one tour per visit does. `delay` (ms) waits longer,
   * `when` adds a condition of yours
   */
  auto?: boolean | { delay?: number; when?: () => boolean }
  /** How long "Not now" puts an automatic tour off, in ms (a day by default); the third time it's not offered again */
  snooze?: number
  /** After a page reload, goes on from the step it was on (within half an hour). Default true */
  resume?: boolean
  /** Other `MTour` props for this tour: `{ mascot: true, onRouteLeave: 'follow' }` */
  props?: Record<string, unknown>
}

/** What's remembered about a tour */
export interface TourRecord {
  version?: string | number
  /** Finished or skipped at least once: it won't start on its own again */
  seen?: boolean
  /** Finished at least once */
  done?: boolean
  /** Being shown: the step to resume from, and the page it was on */
  active?: { step: string | number; path: string }
  /** "Not now": not before this time (epoch ms) */
  until?: number
  snoozes?: number
  /** Last change (epoch ms) */
  at: number
}
export type TourRecords = Record<string, TourRecord>

/** Where the records are kept. localStorage by default; a backend makes them follow the user across devices */
export interface TourStorage {
  load(): TourRecords | null | undefined | Promise<TourRecords | null | undefined>
  save(records: TourRecords): unknown
}

export interface TourEvent {
  type: 'start' | 'step' | 'finish' | 'skip' | 'later' | 'missing'
  tour: string
  /** The step's index in the tour, and its id if it has one */
  index: number
  step?: string
  /** `skip`: how it was left */
  reason?: TourSkipReason
  /** `start`: it started on its own */
  auto?: boolean
}

export interface TourStartOptions {
  /** The step to start at, by id or index */
  step?: string | number
}

const inBrowser = typeof window !== 'undefined'
const TOURS_KEY = 'm3-tours'
const DAY = 86_400_000
const RESUME_WITHIN = 30 * 60_000
const MAX_SNOOZES = 3

// ── Registry ────────────────────────────────────────────────────────────────────────────────────
const registry = shallowReactive(new Map<string, TourDefinition>())

/**
 * Registers a tour (once, in a module of the app: `defineTour({ id: 'welcome', steps: [...] })`) and returns it.
 * Defining an id again replaces it
 */
export function defineTour(definition: TourDefinition): TourDefinition {
  registry.set(definition.id, definition)
  return definition
}

// ── Memory ──────────────────────────────────────────────────────────────────────────────────────
const local: TourStorage = {
  load() {
    try { return JSON.parse(localStorage.getItem(storageKey(TOURS_KEY)) ?? 'null') } catch { return null }
  },
  save(records) {
    try { localStorage.setItem(storageKey(TOURS_KEY), JSON.stringify(records)) } catch { /* storage blocked or full */ }
  },
}
let storage: TourStorage = local
const records = ref<TourRecords>({})
const ready = ref(false)
let loading: Promise<void> | null = null

function take(loaded: TourRecords | null | undefined) {
  // What happened while they were loading is newer
  records.value = { ...(loaded && typeof loaded === 'object' ? loaded : {}), ...records.value }
  ready.value = true
}
/** @internal Reads the records, once. After mounting: the server doesn't have them, so the first render can't either */
export function __loadTours(): Promise<void> {
  if (!inBrowser) return Promise.resolve()
  if (loading) return loading
  let got: ReturnType<TourStorage['load']>
  try { got = storage.load() } catch { got = null }
  if (got instanceof Promise) {
    const from = storage
    return (loading = got.catch(() => null).then((r) => { if (storage === from) take(r) }))
  }
  take(got)
  return (loading = Promise.resolve())
}
function forget() {
  records.value = {}
  ready.value = false
  const wasLoaded = loading
  loading = null
  if (wasLoaded) void __loadTours()
}
onStoragePrefix(() => { if (storage === local) forget() })

/**
 * Keeps what's remembered about tours somewhere else than localStorage (your API, so a tour seen on one device isn't
 * shown on another). `load` may be async: nothing starts on its own until it's done. Call it before mounting the app
 */
export function setTourStorage(next: TourStorage | null) {
  storage = next ?? local
  forget()
}

/** The record, if it's of the tour's current version */
function recordOf(id: string): TourRecord | undefined {
  const r = records.value[id]
  const version = registry.get(id)?.version
  // Not registered (a beacon, a tour of a page not loaded yet): whatever is there
  return r && (!registry.has(id) || r.version === version) ? r : undefined
}
/** @internal */
export function __writeTour(id: string, change: Partial<TourRecord>, version = registry.get(id)?.version) {
  const old = records.value[id]
  const base = old && old.version === version ? old : undefined
  records.value = { ...records.value, [id]: { ...base, version, ...change, at: Date.now() } }
  if (!inBrowser) return
  try { void Promise.resolve(storage.save(JSON.parse(JSON.stringify(records.value)))).catch(() => {}) } catch { /* the app's to handle */ }
}

// ── What's on ───────────────────────────────────────────────────────────────────────────────────
export interface ActiveTour { definition: TourDefinition; steps: TourStep[]; auto: boolean }
const active = shallowRef<ActiveTour | null>(null)
const index = ref(0)
const paused = ref(false)

interface TourInstance { next(): void; prev(): void; goTo(step: string | number): void }
let instance: TourInstance | null = null
let hosts = 0
/** @internal The host's MTour */
export function __setTourInstance(i: TourInstance | null) { instance = i }
/** @internal Registers a host; only the first one shows tours. Returns whether it's that one */
export function __addTourHost(): boolean { return hosts++ === 0 }
/** @internal */
export function __removeTourHost() { hosts-- }

const listeners = new Set<(e: TourEvent) => void>()
/** Calls `listener` on everything that happens in the app's tours (for analytics). Returns a function to stop */
export function onTourEvent(listener: (e: TourEvent) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function tell(type: TourEvent['type'], more: Partial<TourEvent> = {}) {
  const a = active.value
  if (!a) return
  const at = more.index ?? index.value
  const event: TourEvent = { type, tour: a.definition.id, index: at, step: a.steps[at]?.id, ...more }
  listeners.forEach((l) => l(event))
}

const stepKey = (a: ActiveTour, i: number) => a.steps[i]?.id ?? i
function begin(id: string, step: string | number | undefined, auto: boolean, asPaused = false): boolean {
  if (!inBrowser) return false
  const definition = registry.get(id)
  if (!definition) {
    devWarn('useTour', `there's no tour '${id}': register it with defineTour()`)
    return false
  }
  void nextTick(() => { if (!hosts) devWarn('useTour', 'no <MTourHost> to show the tour: put one in App.vue, outside the router view') })
  if (active.value) __endTour('skip', 'api')
  const steps = typeof definition.steps === 'function' ? definition.steps() : definition.steps
  if (!steps.length) return false
  const at = step === undefined ? 0 : typeof step === 'number' ? step : steps.findIndex((s) => s.id === step)
  index.value = steps[at] ? at : 0
  paused.value = asPaused
  active.value = { definition, steps, auto }
  tell('start', { auto })
  return true
}
/** @internal The step on screen, to resume from and to report */
export function __tourStep(i: number, path: string) {
  const a = active.value
  if (!a) return
  index.value = i
  __writeTour(a.definition.id, { active: { step: stepKey(a, i), path } })
  tell('step')
}
/** @internal */
export function __tourMissing(i: number) { tell('missing', { index: i }) }
/** @internal */
export function __endTour(how: 'finish' | 'skip' | 'later', reason?: TourSkipReason) {
  const a = active.value
  if (!a) return
  const { id, snooze } = a.definition
  if (how === 'later') {
    const snoozes = (recordOf(id)?.snoozes ?? 0) + 1
    __writeTour(id, { active: undefined, snoozes, until: Date.now() + (snooze ?? DAY), ...(snoozes >= MAX_SNOOZES ? { seen: true } : {}) })
  } else __writeTour(id, { active: undefined, seen: true, ...(how === 'finish' ? { done: true } : {}) })
  tell(how, reason ? { reason } : {})
  active.value = null
  paused.value = false
}

/** @internal A tour cut by a page reload goes on. On another page than it was on, it waits as a pill */
export function __resumeTour(path: string): boolean {
  if (active.value) return false
  for (const [id, definition] of registry) {
    const r = recordOf(id)
    if (!r?.active || definition.resume === false || Date.now() - r.at > RESUME_WITHIN) continue
    return begin(id, r.active.step, false, r.active.path !== path)
  }
  return false
}
/** @internal The tour to start on its own now, if any */
export function __autoTour(waited: number, here: (route: TourRoute) => boolean): string | null {
  if (active.value || !ready.value) return null
  for (const [id, d] of registry) {
    if (!d.auto) continue
    const r = recordOf(id)
    if (r?.seen || (r?.until ?? 0) > Date.now()) continue
    const { delay = 0, when } = typeof d.auto === 'object' ? d.auto : {}
    if (waited < delay || (when && !when())) continue
    const first = (typeof d.steps === 'function' ? d.steps() : d.steps)[0]
    // It doesn't take the user to another page unasked
    if (!first || (first.route !== undefined && (typeof first.route === 'function' || !here(first.route)))) continue
    return id
  }
  return null
}
/** @internal */
export const __startAuto = (id: string) => begin(id, undefined, true)
/** @internal */
export const __tourState = { active, index, paused, ready, records }

export interface TourController {
  /** The tour on, by id */
  active: ComputedRef<string | null>
  /** Its current step: index, and id if it has one */
  index: ComputedRef<number>
  step: ComputedRef<string | null>
  /** Put away as a pill. Writable */
  paused: Ref<boolean>
  /** The records have been read (nothing is known before that, nor on the server) */
  ready: ComputedRef<boolean>
  /** Every registered tour */
  tours: ComputedRef<TourDefinition[]>
  /** Starts a tour, from its beginning unless told; one already on is left */
  start(id: string, options?: TourStartOptions): boolean
  next(): void
  prev(): void
  goTo(step: string | number): void
  pause(): void
  resume(): void
  /** Leaves the tour (it counts as skipped) */
  stop(): void
  /** Finished or skipped, in its current version. Reactive */
  isSeen(id: string): boolean
  /** Finished, in its current version. Reactive */
  isDone(id: string): boolean
  /** Counts it as finished without showing it (the user got there on their own) */
  markDone(id: string): void
  /** Forgets a tour, or all of them: they can start on their own again */
  reset(id?: string): void
}

const controller: TourController = {
  active: computed(() => active.value?.definition.id ?? null),
  index: computed(() => index.value),
  step: computed(() => active.value?.steps[index.value]?.id ?? null),
  paused,
  ready: computed(() => ready.value),
  tours: computed(() => [...registry.values()]),
  start: (id, options = {}) => begin(id, options.step, false),
  next: () => instance?.next(),
  prev: () => instance?.prev(),
  goTo: (step) => instance?.goTo(step),
  pause: () => { if (active.value) paused.value = true },
  resume: () => { paused.value = false },
  stop: () => __endTour('skip', 'api'),
  isSeen: (id) => !!recordOf(id)?.seen,
  isDone: (id) => !!recordOf(id)?.done,
  markDone: (id) => __writeTour(id, { seen: true, done: true }),
  reset(id) {
    if (id === undefined) records.value = {}
    else {
      const { [id]: _, ...rest } = records.value
      records.value = rest
    }
    try { void Promise.resolve(storage.save(JSON.parse(JSON.stringify(records.value)))).catch(() => {}) } catch { /* the app's to handle */ }
  },
}

/**
 * Starts and drives the app's tours from any component: `useTour().start('welcome')`. Tours are registered with
 * `defineTour()` and shown by one `<MTourHost />` in App.vue. What the user has seen is remembered
 */
export function useTour(): TourController {
  return controller
}

/** @internal Tests */
export function __resetTours() {
  registry.clear()
  listeners.clear()
  active.value = null
  index.value = 0
  paused.value = false
  storage = local
  records.value = {}
  ready.value = false
  loading = null
}

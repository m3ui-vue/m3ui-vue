import { getCurrentScope, onScopeDispose, shallowRef } from 'vue'

/** How a snackbar is shown: `showSnackbar(message, options)` (Compose's `SnackbarVisuals`, minus the message) */
export interface SnackbarOptions {
  /** A text button on the snackbar; pressing it resolves `showSnackbar()` with `'action'` */
  actionLabel?: string
  /** A close (✕) button */
  withDismissAction?: boolean
  /** `'short'` (4s), `'long'` (10s), `'indefinite'` (until acted on or dismissed) or ms. Defaults to short, or indefinite with an action */
  duration?: 'short' | 'long' | 'indefinite' | number
  /** Puts the action (and the close button) on its own line under the message, for a long action label or message */
  actionOnNewLine?: boolean
}
/** How a snackbar closed (Compose's `SnackbarResult`: `ActionPerformed` / `Dismissed`) */
export type SnackbarResult = 'action' | 'dismissed'
/** The snackbar on screen, as a host's `#snackbar` slot gets it (Compose's `SnackbarVisuals`) */
export interface SnackbarData extends SnackbarOptions { message: string }

/**
 * The queue of an `MSnackbarHost` (Compose's `SnackbarHostState`): one snackbar at a time, the rest wait their
 * turn. Make one with `useSnackbarHost()`, hand it to an `MSnackbarHost` (or `MScaffold`'s `snackbar-host-state`),
 * and call `showSnackbar()` from anywhere.
 */
export interface SnackbarHostState {
  /** The snackbar on screen, or null (Compose's `currentSnackbarData`); reactive */
  readonly current: SnackbarData | null
  /** Shows a snackbar, after any already showing or waiting; resolves with how it closed */
  showSnackbar: (message: string, options?: SnackbarOptions) => Promise<SnackbarResult>
  /** Closes the snackbar on screen as if its action was pressed (it resolves with `'action'`) */
  performAction: () => void
  /** Closes the snackbar on screen (it resolves with `'dismissed'`); the next one in line follows */
  dismiss: () => void
  /** Closes the one on screen and drops the waiting ones, all resolving with `'dismissed'` */
  dismissAll: () => void
}

interface Entry { data: SnackbarData; resolve: (r: SnackbarResult) => void }

// Internals the hosts need, kept off the public object
const keys = new WeakMap<SnackbarData, number>()
const closeListeners = new WeakMap<SnackbarHostState, Set<(r: SnackbarResult) => void>>()
let nextKey = 1

/** @internal A stable key for a shown snackbar (two equal messages still get their own enter/leave) */
export function snackbarKey(data: SnackbarData) { return keys.get(data) ?? 0 }

/** @internal Runs `fn` each time a snackbar of `state` closes; returns the unsubscribe */
export function onSnackbarClose(state: SnackbarHostState, fn: (r: SnackbarResult) => void) {
  let set = closeListeners.get(state)
  if (!set) closeListeners.set(state, (set = new Set()))
  set.add(fn)
  return () => { set!.delete(fn) }
}

/** @internal How long a snackbar stays, in ms; 0 = until closed (SnackbarDuration.toMillis) */
export function snackbarDurationMs(data: SnackbarData) {
  const d = data.duration ?? (data.actionLabel ? 'indefinite' : 'short')
  if (typeof d === 'number') return d
  return d === 'short' ? 4000 : d === 'long' ? 10000 : 0
}

/**
 * Creates a snackbar queue (Compose's `remember { SnackbarHostState() }`) for an `MSnackbarHost`, so an app gets M3
 * snackbars without `MScaffold`. Each `showSnackbar()` waits for the one before it to close, and resolves with how
 * its own closed: `'action'` or `'dismissed'`. The host shows it and runs its timeout. Called in a component's
 * setup, the snackbars still showing or waiting are dismissed when it unmounts; called at module level, it's one
 * queue for the whole app.
 *
 * ```ts
 * const snackbars = useSnackbarHost()
 * const result = await snackbars.showSnackbar('Message archived', { actionLabel: 'Undo' })
 * if (result === 'action') restore()
 * ```
 */
export function useSnackbarHost(): SnackbarHostState {
  const current = shallowRef<Entry | null>(null)
  const queue: Entry[] = []
  let gap: ReturnType<typeof setTimeout> | undefined

  function showNext() {
    if (current.value || gap !== undefined || !queue.length) return
    current.value = queue.shift()!
  }
  function close(result: SnackbarResult) {
    const c = current.value
    if (!c) return
    current.value = null
    c.resolve(result)
    closeListeners.get(state)?.forEach((fn) => fn(result))
    // The next one comes in 100ms later, while this one still fades out (Compose cross-fades them in one Box)
    gap = setTimeout(() => { gap = undefined; showNext() }, 100)
  }

  const state: SnackbarHostState = {
    get current() { return current.value?.data ?? null },
    showSnackbar(message, options = {}) {
      return new Promise((resolve) => {
        const data: SnackbarData = { ...options, message }
        keys.set(data, nextKey++)
        queue.push({ data, resolve })
        showNext()
      })
    },
    performAction: () => close('action'),
    dismiss: () => close('dismissed'),
    dismissAll() {
      queue.splice(0).forEach((e) => e.resolve('dismissed'))
      close('dismissed')
    },
  }
  if (getCurrentScope()) onScopeDispose(() => { state.dismissAll(); clearTimeout(gap) })
  return state
}

import { createPausableTimers } from './_pausableTimers'
import { ref, createApp, h } from 'vue'
import MNotificationHost from '../components/MNotificationHost.vue'

export type NotificationVariant = 'info' | 'success' | 'warning' | 'error'
export type NotificationPosition =
  | 'top-left' | 'top-center' | 'top-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right'

export interface NotificationAction { label: string; onClick: () => void }

export interface Notification {
  id: number
  message: string
  variant: NotificationVariant
  duration: number
  loading?: boolean
  icon?: string | null  // null = suppress icon entirely
  closable?: boolean
  action?: NotificationAction
  count: number         // ≥ 2 → show badge
}

let nextId = 1
let mounted = false
const timers = createPausableTimers()
// True while the host is hovered or has focus: every auto-dismiss waits (see _pausableTimers.ts)
const paused = ref(false)

const notifications = ref<Notification[]>([])
const position = ref<NotificationPosition>('top-right')

function ensureMounted() {
  if (mounted || typeof document === 'undefined') return
  mounted = true
  const container = document.createElement('div')
  container.id = 'm3-notification-host'
  document.body.appendChild(container)
  createApp({ render: () => h(MNotificationHost) }).mount(container)
}

function dismiss(id: number) {
  timers.clear(id)
  notifications.value = notifications.value.filter((n) => n.id !== id)
}

export interface NotificationOptions {
  duration?: number
  loading?: boolean
  icon?: string | null
  closable?: boolean
  action?: NotificationAction
}

function show(
  message: string,
  variant: NotificationVariant = 'info',
  options: NotificationOptions = {},
) {
  // On the server there's no host to show it, and the list is module state shared by every request: a toast
  // queued there would leak into other users' pages. Toasts are a client thing; -1 is an id nothing matches.
  if (typeof document === 'undefined') return -1
  ensureMounted()
  const isLoading = options.loading ?? false

  // Dedup: identical non-loading, non-action notifications increment count
  if (!isLoading && !options.action) {
    const existing = notifications.value.find(
      n => n.message === message && n.variant === variant && !n.loading && !n.action,
    )
    if (existing) {
      existing.count++
      if (existing.duration > 0) timers.set(existing.id, existing.duration, () => dismiss(existing.id))
      return existing.id
    }
  }

  const id = nextId++
  const duration = isLoading ? 0 : (options.duration ?? 3000)
  const closable = options.closable ?? true
  notifications.value.push({ id, message, variant, duration, loading: isLoading, icon: options.icon, closable, action: options.action, count: 1 })
  if (duration > 0) timers.set(id, duration, () => dismiss(id))
  return id
}

function update(id: number, patch: Partial<Omit<Notification, 'id'>>) {
  const n = notifications.value.find((n) => n.id === id)
  if (!n) return
  Object.assign(n, patch)
  if ('loading' in patch && !patch.loading) {
    timers.clear(id)
    const dur = patch.duration ?? 3000
    if (dur > 0) {
      n.duration = dur
      timers.set(id, dur, () => dismiss(id))
    }
  }
}

function loading(msg: string, opts?: Omit<NotificationOptions, 'loading'>) {
  return show(msg, 'info', { ...opts, loading: true, closable: opts?.closable ?? false })
}

const success = (msg: string, opts?: NotificationOptions) => show(msg, 'success', opts ?? {})
const error = (msg: string, opts?: NotificationOptions) => show(msg, 'error', opts ?? {})
const warning = (msg: string, opts?: NotificationOptions) => show(msg, 'warning', opts ?? {})
const info = (msg: string, opts?: NotificationOptions) => show(msg, 'info', opts ?? {})

/** Holds every auto-dismiss (the host calls it while hovered or focused); `resume()` picks up where they were */
function pause() {
  paused.value = true
  timers.pause()
}
function resume() {
  paused.value = false
  timers.resume()
}

export function useNotification() {
  return { notifications, position, paused, show, success, error, warning, info, loading, update, dismiss, pause, resume }
}

/*
 * Internal (not exported from index.ts): the status vocabulary of the "something ran" components (MPipelineViewer,
 * MTestRunner, MNetworkWaterfall): icon and color role per status, how a group's status rolls up from its
 * children, and short duration / size labels.
 */

import type { M3Locale } from './useLocale'

export type RunStatus =
  | 'success'
  | 'passed'
  | 'failed'
  | 'running'
  | 'pending'
  | 'queued'
  | 'skipped'
  | 'canceled'
  | 'manual'
  | 'todo'
  | 'warning'

export interface RunStatusStyle {
  /** Material Symbols name (filled) */
  icon: string
  /** Text color utility for the icon / label */
  text: string
  /** Solid fill utility (connectors, bars, dots) */
  fill: string
  /** Stroke color as a CSS value, for SVG */
  stroke: string
}

// Utility class names written out whole: Tailwind only generates classes it finds literally in the source
const ROLE_CLASSES: Record<string, [string, string]> = {
  success: ['text-success', 'bg-success'],
  error: ['text-error', 'bg-error'],
  primary: ['text-primary', 'bg-primary'],
  outline: ['text-outline', 'bg-outline'],
  'on-surface-variant': ['text-on-surface-variant', 'bg-on-surface-variant'],
  tertiary: ['text-tertiary', 'bg-tertiary'],
  warning: ['text-warning', 'bg-warning'],
}
const s = (icon: string, role: string): RunStatusStyle => ({
  icon,
  text: ROLE_CLASSES[role]![0],
  fill: ROLE_CLASSES[role]![1],
  stroke: `var(--color-${role})`,
})

export const RUN_STATUS: Record<RunStatus, RunStatusStyle> = {
  success: s('check_circle', 'success'),
  passed: s('check_circle', 'success'),
  failed: s('cancel', 'error'),
  running: s('progress_activity', 'primary'),
  pending: s('schedule', 'outline'),
  queued: s('schedule', 'outline'),
  skipped: s('do_not_disturb_on', 'on-surface-variant'),
  canceled: s('block', 'on-surface-variant'),
  manual: s('play_circle', 'tertiary'),
  todo: s('radio_button_unchecked', 'tertiary'),
  warning: s('error', 'warning'),
}

/** The status in words, from the locale */
export function runStatusLabel(status: string, t: M3Locale): string {
  const map: Record<string, string> = {
    success: t.runPassed, passed: t.runPassed, failed: t.runFailed, running: t.runRunning, pending: t.runPending,
    queued: t.runPending, skipped: t.runSkipped, canceled: t.runCanceled, manual: t.runManual, todo: t.runTodo,
    warning: t.runWarning,
  }
  return map[status] ?? status
}

export function runStatusStyle(status: string | undefined): RunStatusStyle {
  return RUN_STATUS[(status ?? 'pending') as RunStatus] ?? RUN_STATUS.pending
}

// Worst first: a group shows the most urgent of its children's statuses
const ROLLUP: RunStatus[] = ['failed', 'running', 'warning', 'pending', 'queued', 'manual', 'canceled', 'todo', 'success', 'passed', 'skipped']

/**
 * A group's status from its children's: any failure fails it, else anything running runs it, … ; all skipped is
 * skipped, and a mix of passed and skipped passed
 */
export function rollupStatus(statuses: (string | undefined)[]): RunStatus {
  const set = new Set(statuses.filter(Boolean) as string[])
  if (!set.size) return 'pending'
  for (const st of ROLLUP) {
    if (st === 'skipped') continue
    if (set.has(st)) {
      // pending next to finished work reads as still running (a stage half done)
      if ((st === 'pending' || st === 'queued') && (set.has('success') || set.has('passed'))) return 'running'
      return st
    }
  }
  return 'skipped'
}

/** 840 → "840ms", 12_300 → "12.3s", 83_000 → "1m 23s", 3_720_000 → "1h 2m" */
export function formatDuration(ms: number | undefined | null): string {
  if (ms == null || !isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1).replace(/\.?0+$/, '')}s`
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  return h ? `${h}h ${m}m` : `${m}m ${sec}s`
}

/** 512 → "512 B", 2048 → "2.0 kB", 3_500_000 → "3.5 MB" (decimal units, as browsers' network panels) */
export function formatBytes(bytes: number | undefined | null): string {
  if (bytes == null || !isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1000) return `${bytes} B`
  const units = ['kB', 'MB', 'GB', 'TB']
  let v = bytes / 1000
  let i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`
}

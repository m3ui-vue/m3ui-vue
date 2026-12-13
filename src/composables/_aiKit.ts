/**
 * Shared internals of the AI chat kit (MAiMessage, MThinking, MToolCallCard, MPromptInput). Internal: free to change.
 */
import { computed, getCurrentInstance, onBeforeUnmount, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

/** A built-in action under an AI message */
export type AiMessageAction = 'copy' | 'regenerate' | 'like' | 'dislike'

/** MAiMessage's props (shared with MAiMarkdownMessage) */
export interface AiMessageProps {
  /** Who wrote it: the assistant (full-width text) or the user (a bubble at the end side) */
  role?: 'assistant' | 'user'
  /** The text. While streaming, append each chunk to it */
  content?: string
  /** The reply is still arriving: shows a cursor after the text and holds back the actions */
  streaming?: boolean
  /**
   * Reveals text at an even pace instead of in the bursts the chunks arrive in (catching up faster the further
   * behind it is). Off with reduced motion
   */
  smooth?: boolean
  /** A name shown above the message */
  name?: string
  /** Initials for an MAvatar beside the message (assistant only) */
  avatar?: string
  /** A photo for the avatar */
  avatarSrc?: string
  /** A Material Symbol for the avatar (e.g. `auto_awesome`) */
  avatarIcon?: string
  /**
   * The built-in actions, in order. Default: copy, regenerate, like, dislike for the assistant and none for the
   * user. `[]` hides the row (the `#actions` slot still shows); they wait for some text
   */
  actions?: AiMessageAction[]
  /** The thumbs' state (v-model:feedback) */
  feedback?: 'up' | 'down' | null
  /** An error under the message (the reply failed), with a retry button that emits `regenerate` */
  error?: string
}

/** A run's status: still working, finished, or failed */
export type AiStatus = 'running' | 'done' | 'error'

const unitFormats = new Map<string, Intl.NumberFormat>()
function unit(lang: string, u: 'second' | 'minute', digits: number) {
  const key = `${lang}|${u}|${digits}`
  let f = unitFormats.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(lang, { style: 'unit', unit: u, unitDisplay: 'narrow', maximumFractionDigits: digits })
    } catch {
      f = new Intl.NumberFormat('en', { style: 'unit', unit: u, unitDisplay: 'narrow', maximumFractionDigits: digits })
    }
    unitFormats.set(key, f)
  }
  return f
}

/**
 * A short elapsed time for `lang`: tenths under 10 s (`2.4s`), whole seconds under a minute (`42s`), then minutes and
 * seconds (`1m 5s`).
 */
export function formatElapsed(ms: number, lang = 'en'): string {
  const s = Math.max(0, ms) / 1000
  if (s < 10) return unit(lang, 'second', 1).format(Math.floor(s * 10) / 10)
  if (s < 60) return unit(lang, 'second', 0).format(Math.floor(s))
  const m = Math.floor(s / 60)
  const rest = Math.floor(s % 60)
  return rest ? `${unit(lang, 'minute', 0).format(m)} ${unit(lang, 'second', 0).format(rest)}` : unit(lang, 'minute', 0).format(m)
}

/**
 * The time a run takes: the `given` duration when there is one, otherwise measured from when `running` turned true
 * (or mount) to when it turned false, ticking while it runs.
 */
export function useElapsed(running: MaybeRefOrGetter<boolean>, given: MaybeRefOrGetter<number | undefined>) {
  const now = ref(Date.now())
  let start: number | null = toValue(running) ? Date.now() : null
  const measured = ref<number | undefined>(undefined)
  let timer: ReturnType<typeof setInterval> | undefined

  function tick() {
    clearInterval(timer)
    timer = undefined
    if (toValue(running) && typeof window !== 'undefined') timer = setInterval(() => { now.value = Date.now() }, 100)
  }

  watch(() => toValue(running), (on) => {
    if (on) {
      start = Date.now()
      now.value = start
      measured.value = undefined
    } else if (start !== null) {
      measured.value = Date.now() - start
      start = null
    }
    tick()
  })
  tick()
  if (getCurrentInstance()) onBeforeUnmount(() => clearInterval(timer))

  return computed<number | undefined>(() => {
    const g = toValue(given)
    if (g != null) return g
    if (toValue(running) && start !== null) return Math.max(0, now.value - start)
    return measured.value
  })
}

/** A piece of a message: plain text, or a fenced code block (`open` while its closing fence hasn't streamed in yet) */
export type MessageSegment =
  | { type: 'text'; text: string }
  | { type: 'code'; lang: string; code: string; open: boolean }

/**
 * Splits message text at its ``` fences, so code blocks can get their own box and copy button without a markdown
 * parser. A fence that hasn't closed yet (the reply is still streaming) runs to the end of the text.
 */
export function splitCodeFences(text: string): MessageSegment[] {
  const out: MessageSegment[] = []
  const lines = text.split('\n')
  let buf: string[] = []
  let code: { lang: string; lines: string[]; fence: string } | null = null
  const flushText = () => {
    if (buf.length) {
      const t = buf.join('\n')
      if (t.trim()) out.push({ type: 'text', text: t.replace(/^\n+|\n+$/g, '') })
      buf = []
    }
  }
  for (const line of lines) {
    if (code) {
      if (line.trim().startsWith(code.fence) && line.trim().replace(/`/g, '') === '') {
        out.push({ type: 'code', lang: code.lang, code: code.lines.join('\n'), open: false })
        code = null
      } else code.lines.push(line)
      continue
    }
    const m = /^\s*(`{3,})\s*([\w#+.-]*)/.exec(line)
    if (m) {
      flushText()
      code = { lang: m[2] ?? '', lines: [], fence: m[1]! }
    } else buf.push(line)
  }
  if (code) out.push({ type: 'code', lang: code.lang, code: code.lines.join('\n'), open: true })
  else flushText()
  return out
}

/** A human-readable file size: `512 B`, `14 KB`, `2.3 MB` */
export function formatFileSize(bytes: number, lang = 'en'): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  try {
    return new Intl.NumberFormat(lang, { style: 'unit', unit: units[i], unitDisplay: 'short', maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 }).format(v)
  } catch {
    return `${Math.round(v)} ${['B', 'KB', 'MB', 'GB'][i]}`
  }
}

const compactFormats = new Map<string, Intl.NumberFormat>()
/** A short token count for `lang`: `950`, `12K`, `1.2M` (Intl compact notation) */
export function formatCompact(n: number, lang = 'en'): string {
  let f = compactFormats.get(lang)
  if (!f) {
    try {
      f = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 })
    } catch {
      f = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
    }
    compactFormats.set(lang, f)
  }
  return f.format(n)
}

/** The status of a step, an agent or a tool in a run */
export type AiRunStatus = 'idle' | 'pending' | 'running' | 'done' | 'error' | 'skipped'

/** The Material Symbol and color class of each run status (running shows a spinner instead of its icon) */
export const RUN_STATUS_LOOK: Record<AiRunStatus, { icon: string; color: string; filled?: boolean }> = {
  idle: { icon: 'radio_button_unchecked', color: 'text-outline' },
  pending: { icon: 'radio_button_unchecked', color: 'text-outline' },
  running: { icon: 'progress_activity', color: 'text-primary' },
  done: { icon: 'check_circle', color: 'text-primary', filled: true },
  error: { icon: 'error', color: 'text-error', filled: true },
  skipped: { icon: 'do_not_disturb_on', color: 'text-on-surface-variant' },
}

/** The locale key naming each run status (for screen readers and labels) */
export const RUN_STATUS_KEY = {
  idle: 'aiStatusIdle',
  pending: 'aiStatusPending',
  running: 'aiStatusRunning',
  done: 'aiStatusDone',
  error: 'aiStatusError',
  skipped: 'aiStatusSkipped',
} as const

/** A piece of cited text: plain text, or a citation marker naming 1-based source numbers (`[1]`, `[2, 3]`) */
export type CitationPart = { type: 'text'; text: string } | { type: 'cite'; refs: number[] }

/** Splits text at its `[1]` / `[1, 2]` markers */
export function splitCitations(text: string): CitationPart[] {
  const out: CitationPart[] = []
  const re = /\[(\d+(?:\s*,\s*\d+)*)\]/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) })
    out.push({ type: 'cite', refs: m[1]!.split(',').map((n) => Number(n.trim())) })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) })
  return out
}

/** A URL's host without `www.` (the URL itself when it doesn't parse) */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

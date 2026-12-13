<script setup lang="ts">
/**
 * Shows what changed between two texts (code, config, prose): side by side or unified, with the changed words
 * highlighted inside changed lines, line numbers, counts of added and removed lines, and long unchanged stretches
 * folded behind a "Show N unchanged lines" row (`context` lines kept around each change). Below `breakpoint` (its own
 * width) side by side becomes unified. No editor or extra dependency: its own line and word diff (`diffLines`,
 * `diffWords`, exported too). Syntax highlighting comes from the app's own highlighter through `highlight` (highlight.js,
 * Prism or Shiki: HTML or tokens), merged with the word-diff marks; hljs and Prism class names get M3 colors.
 *
 * @slot header Replaces the header's title area (file names): `{ added, removed }`
 * @event update:mode The view changed from its toggle
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MSegmentedButton from './MSegmentedButton.vue'
import MButtonGroup from './MButtonGroup.vue'
import MIcon from './MIcon.vue'
import { globalDefault } from '../composables/_useDefaults'
import { EDITOR_PILL_TONE, editorSurfaceClasses, isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'
import { useLocale, formatMessage } from '../composables/useLocale'
import { diffLines, diffStats, diffWords, type DiffLine, type DiffPart } from '../composables/textDiff'
import { htmlToTokens, mergeTokens, type SyntaxSegment, type SyntaxToken } from '../composables/syntaxTokens'

const props = withDefaults(
  defineProps<{
    /** The text before */
    original: string
    /** The text after */
    modified: string
    /** Side by side or unified (v-model:mode with the toggle) */
    mode?: 'split' | 'unified'
    /** Show the split / unified toggle in the header */
    toggle?: boolean
    /** The original's name in the header (a file name, "v1") */
    originalLabel?: string
    /** The modified version's name */
    modifiedLabel?: string
    /** Unchanged lines kept around each change; longer stretches fold (-1: never fold) */
    context?: number
    /** Highlight the changed words inside changed lines */
    wordDiff?: boolean
    /** Show line numbers */
    lineNumbers?: boolean
    /** Wrap long lines instead of scrolling */
    wrap?: boolean
    /** Below this width (px, its own) side by side shows unified */
    breakpoint?: number
    /** Limit the height (CSS), scrolling inside */
    maxHeight?: string
    /**
     * Syntax highlighting: called with each whole text (the original, then the modified one) and `language`; returns
     * highlighted HTML (highlight.js' `.value`, Prism's `highlight()`, Shiki's `codeToHtml()`) or tokens per line
     * (`SyntaxToken[][]`, e.g. from Shiki's `codeToTokens()`). The word-diff marks are laid over it
     */
    highlight?: (code: string, language?: string) => string | SyntaxToken[][]
    /** The language passed to `highlight` */
    language?: string
    /**
     * The look: `'standard'` (default) is the outlined viewer; `'expressive'` a tonal tile whose changes are rounded
     * hunks in success / error containers, with tonal count pills, a connected split / unified toggle and pill fold
     * rows; `'expressive-contained'` puts the lines in a surface tile inside a tonal frame. Not an M3 spec component:
     * built from the M3 Expressive vocabulary. `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
  }>(),
  {
    mode: 'split', toggle: true, context: 3, wordDiff: true, lineNumbers: true, wrap: false, breakpoint: 640,
    variant: () => globalDefault('MDiffViewer', 'variant', 'standard'),
  },
)

const emit = defineEmits<{ 'update:mode': [mode: 'split' | 'unified'] }>()

const t = useLocale()
const root = ref<HTMLElement>()
const width = ref(0)
const current = ref(props.mode)
watch(() => props.mode, (m) => (current.value = m))
const view = computed(() => (current.value === 'split' && width.value > 0 && width.value < props.breakpoint ? 'unified' : current.value))
function setMode(m: 'split' | 'unified') {
  current.value = m
  emit('update:mode', m)
}

const diff = computed(() => diffLines(props.original, props.modified))
const stats = computed(() => diffStats(diff.value))
const expanded = ref(new Set<number>())
watch(() => [props.original, props.modified], () => (expanded.value = new Set()))

type Segment = SyntaxSegment & { cls: string }
type Line = DiffLine & { parts?: DiffPart[]; segs?: Segment[] }
type Row = { kind: 'line'; line: Line } | { kind: 'fold'; id: number; count: number }

/** Each whole text highlighted once (multi-line comments and strings keep their state), as tokens per line */
const highlighted = computed(() => {
  const fn = props.highlight
  if (!fn) return null
  const run = (code: string) => {
    const r = fn(code, props.language)
    return typeof r === 'string' ? htmlToTokens(r) : r
  }
  try {
    return { old: run(props.original), new: run(props.modified) }
  } catch {
    return null
  }
})

/** A line's tokens cut by its word-diff marks; a mark's corners round only at its run's ends */
function segments(line: Line): Segment[] | undefined {
  const h = highlighted.value
  const tokens = h && (line.op === 'add' ? h.new[line.newLine! - 1] : h.old[line.oldLine! - 1])
  if (!tokens) return undefined
  const segs = mergeTokens(tokens, line.parts ?? [{ op: 'equal', text: line.text }])
  if (!segs) return undefined
  return segs.map((s, k) => {
    const cls = [s.class ?? '']
    if (s.mark) {
      cls.push(MARK_COLOR[s.mark])
      if (segs[k - 1]?.mark !== s.mark) cls.push('rounded-s-xs')
      if (segs[k + 1]?.mark !== s.mark) cls.push('rounded-e-xs')
    }
    return { ...s, cls: cls.join(' ') }
  })
}

/** Change blocks get word diffs (each removed line with the added one at the same place), long equal runs fold */
const rows = computed<Row[]>(() => {
  const lines: Line[] = diff.value.map((l) => ({ ...l }))
  if (props.wordDiff) {
    for (let i = 0; i < lines.length;) {
      if (lines[i]!.op === 'equal') { i++; continue }
      const removes: Line[] = []
      const adds: Line[] = []
      while (i < lines.length && lines[i]!.op === 'remove') removes.push(lines[i++]!)
      while (i < lines.length && lines[i]!.op === 'add') adds.push(lines[i++]!)
      for (let k = 0; k < Math.min(removes.length, adds.length); k++) {
        const words = diffWords(removes[k]!.text, adds[k]!.text)
        // Only worth it when much of the line stayed
        const kept = words.filter((w) => w.op === 'equal').reduce((n, w) => n + w.text.trim().length, 0)
        if (kept < Math.max(removes[k]!.text.trim().length, adds[k]!.text.trim().length) * 0.3) continue
        removes[k]!.parts = words.filter((w) => w.op !== 'add')
        adds[k]!.parts = words.filter((w) => w.op !== 'remove')
      }
    }
  }
  if (highlighted.value) for (const l of lines) l.segs = segments(l)
  if (props.context < 0) return lines.map((line) => ({ kind: 'line', line }))
  const out: Row[] = []
  for (let i = 0; i < lines.length;) {
    if (lines[i]!.op !== 'equal') { out.push({ kind: 'line', line: lines[i++]! }); continue }
    let j = i
    while (j < lines.length && lines[j]!.op === 'equal') j++
    const head = i === 0 ? 0 : props.context
    const tail = j === lines.length ? 0 : props.context
    const hidden = j - i - head - tail
    if (hidden > 1 && !expanded.value.has(i)) {
      for (let k = i; k < i + head; k++) out.push({ kind: 'line', line: lines[k]! })
      out.push({ kind: 'fold', id: i, count: hidden })
      for (let k = j - tail; k < j; k++) out.push({ kind: 'line', line: lines[k]! })
    } else for (let k = i; k < j; k++) out.push({ kind: 'line', line: lines[k]! })
    i = j
  }
  return out
})

/** Side by side: removed lines on the left facing added ones on the right, equal ones on both */
const splitRows = computed(() => {
  const out: ({ kind: 'pair'; left?: Line; right?: Line } | { kind: 'fold'; id: number; count: number })[] = []
  const list = rows.value
  for (let i = 0; i < list.length;) {
    const r = list[i]!
    if (r.kind === 'fold') { out.push(r); i++; continue }
    if (r.line.op === 'equal') { out.push({ kind: 'pair', left: r.line, right: r.line }); i++; continue }
    const removes: Line[] = []
    const adds: Line[] = []
    while (i < list.length && list[i]!.kind === 'line' && (list[i] as { line: Line }).line.op === 'remove') removes.push((list[i++] as { line: Line }).line)
    while (i < list.length && list[i]!.kind === 'line' && (list[i] as { line: Line }).line.op === 'add') adds.push((list[i++] as { line: Line }).line)
    for (let k = 0; k < Math.max(removes.length, adds.length); k++) out.push({ kind: 'pair', left: removes[k], right: adds[k] })
  }
  return out
})

const unfold = (id: number) => (expanded.value = new Set([...expanded.value, id]))

const BG = { equal: '', remove: 'bg-error-container/45', add: 'bg-success-container/45' } as const
const MARK_COLOR = { remove: 'bg-error-container text-on-error-container', add: 'bg-success-container text-on-success-container' } as const
const MARK = { remove: `rounded-xs ${MARK_COLOR.remove}`, add: `rounded-xs ${MARK_COLOR.add}` } as const
const SIGN = { equal: ' ', remove: '−', add: '+' } as const

let observer: ResizeObserver | undefined
onMounted(() => {
  const measure = () => (width.value = root.value?.clientWidth ?? 0)
  measure()
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    observer = new ResizeObserver(measure)
    observer.observe(root.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())

// ---- Expressive: hunks are runs of same-op lines, rounded at their ends ----
const x = computed(() => isExpressiveEditor(props.variant))
const xc = computed(() => editorSurfaceClasses(props.variant))
type Run = { top: boolean; bottom: boolean }
const NO_RUN: Run = { top: false, bottom: false }
const XBG = { remove: 'bg-error-container/60', add: 'bg-success-container/60' } as const
const XMARK = { remove: `rounded-sm ${MARK_COLOR.remove}`, add: `rounded-sm ${MARK_COLOR.add}` } as const
const marks = computed(() => (x.value ? XMARK : MARK))
function runsOf<T>(list: T[], lineOf: (item: T) => Line | undefined): Run[] {
  return list.map((item, i) => {
    const l = lineOf(item)
    if (!l || l.op === 'equal') return NO_RUN
    const prev = i > 0 ? lineOf(list[i - 1]!) : undefined
    const next = i < list.length - 1 ? lineOf(list[i + 1]!) : undefined
    return { top: prev?.op !== l.op, bottom: next?.op !== l.op }
  })
}
const unifiedRuns = computed(() => (x.value ? runsOf(rows.value, (r) => (r.kind === 'line' ? r.line : undefined)) : []))
const leftRuns = computed(() => (x.value ? runsOf(splitRows.value, (r) => (r.kind === 'pair' ? r.left : undefined)) : []))
const rightRuns = computed(() => (x.value ? runsOf(splitRows.value, (r) => (r.kind === 'pair' ? r.right : undefined)) : []))
/** An expressive cell: its hunk's tone, and the run's outer corners on the hunk's start and end cells */
function xCell(line: Line | undefined, run: Run | undefined, edge: 'start' | 'end' | 'both' | 'none'): string {
  if (!line || line.op === 'equal') return ''
  const r = run ?? NO_RUN
  const cls: string[] = [XBG[line.op]]
  if (edge === 'start' || edge === 'both') cls.push(r.top ? 'rounded-ss-md' : '', r.bottom ? 'rounded-es-md' : '')
  if (edge === 'end' || edge === 'both') cls.push(r.top ? 'rounded-se-md' : '', r.bottom ? 'rounded-ee-md' : '')
  return cls.join(' ')
}
const NUM_X = { equal: 'text-on-surface-variant/70', remove: 'text-on-error-container/80', add: 'text-on-success-container/80' } as const

const modeOptions = computed(() => [
  { value: 'split' as const, label: t.diffSplit, icon: 'vertical_split' },
  { value: 'unified' as const, label: t.diffUnified, icon: 'view_agenda' },
])
</script>

<template>
  <div
    ref="root"
    dir="ltr"
    class="m3-diff text-on-surface"
    :class="x ? xc.root : 'overflow-hidden rounded-md border border-outline-variant bg-surface'"
    :data-variant="x ? variant : undefined"
  >
    <!-- Expressive header: name pills, count pills, a connected toggle -->
    <div v-if="x" class="flex-wrap gap-y-2" :class="xc.header">
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <slot name="header" :added="stats.added" :removed="stats.removed">
          <span v-if="originalLabel" :class="xc.pill" class="min-w-0 font-mono"><span class="truncate">{{ originalLabel }}</span></span>
          <MIcon v-if="originalLabel && modifiedLabel" name="arrow_forward" :size="18" class="shrink-0 text-on-surface-variant" />
          <span v-if="modifiedLabel" :class="xc.titlePill" class="font-mono"><span class="truncate">{{ modifiedLabel }}</span></span>
        </slot>
        <span class="ms-auto flex shrink-0 items-center gap-1.5 font-mono" data-diff-stats>
          <span :class="EDITOR_PILL_TONE.success">+{{ stats.added }}</span>
          <span :class="EDITOR_PILL_TONE.error">−{{ stats.removed }}</span>
        </span>
      </div>
      <MButtonGroup
        v-if="toggle && width >= breakpoint"
        :model-value="current"
        :options="modeOptions"
        variant="connected"
        size="xs"
        button-variant="tonal"
        selection-required
        data-diff-toggle
        @update:model-value="(m: 'split' | 'unified' | null) => m && setMode(m)"
      />
    </div>
    <!-- Header: names, counts, the toggle -->
    <div v-else class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-outline-variant bg-surface-container-low px-4 py-2">
      <div class="flex min-w-0 flex-1 items-center gap-2 text-label-large">
        <slot name="header" :added="stats.added" :removed="stats.removed">
          <span v-if="originalLabel" class="truncate font-mono text-on-surface-variant">{{ originalLabel }}</span>
          <span v-if="originalLabel && modifiedLabel" class="text-on-surface-variant">→</span>
          <span v-if="modifiedLabel" class="truncate font-mono">{{ modifiedLabel }}</span>
        </slot>
        <span class="ml-auto shrink-0 font-mono text-label-medium">
          <span class="text-success">+{{ stats.added }}</span>
          <span class="ml-2 text-error">−{{ stats.removed }}</span>
        </span>
      </div>
      <MSegmentedButton
        v-if="toggle && width >= breakpoint"
        :model-value="current"
        :options="modeOptions"
        density="compact"
        @update:model-value="(m: 'split' | 'unified') => setMode(m)"
      />
    </div>

    <div class="overflow-auto font-mono text-[13px] leading-5" :class="x ? [xc.body, 'p-2'] : ''" :style="{ maxHeight }">
      <p v-if="!stats.added && !stats.removed" class="px-4 py-3 font-sans text-body-medium text-on-surface-variant">{{ t.diffNoChanges }}</p>

      <!-- Unified -->
      <table v-else-if="view === 'unified'" class="w-full" :class="x ? 'border-separate border-spacing-0' : 'border-collapse'">
        <tbody>
          <template v-for="(r, i) in rows" :key="i">
            <tr v-if="r.kind === 'fold'">
              <td :colspan="lineNumbers ? 4 : 2" class="p-0">
                <div v-if="x" class="flex items-center gap-3 py-1.5" data-diff-fold>
                  <span class="h-px flex-1 bg-outline-variant" aria-hidden="true" />
                  <button type="button" class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-secondary-container px-4 font-sans text-label-large text-on-secondary-container transition-[border-radius] duration-150 hover:shadow-elevation-1 active:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary" @click="unfold(r.id)">
                    <MIcon name="unfold_more" :size="18" />
                    {{ formatMessage(t.diffUnchanged, { n: String(r.count) }, t.lang) }}
                  </button>
                  <span class="h-px flex-1 bg-outline-variant" aria-hidden="true" />
                </div>
                <button v-else type="button" class="w-full cursor-pointer bg-surface-container px-4 py-1 text-left font-sans text-label-medium text-primary hover:bg-surface-container-high" @click="unfold(r.id)">
                  ⋯ {{ formatMessage(t.diffUnchanged, { n: String(r.count) }, t.lang) }}
                </button>
              </td>
            </tr>
            <tr v-else :class="x ? '' : BG[r.line.op]" :data-op="x ? r.line.op : undefined">
              <template v-if="lineNumbers">
                <td class="w-px select-none whitespace-nowrap px-2 text-right" :class="x ? [NUM_X[r.line.op], xCell(r.line, unifiedRuns[i], 'start')] : 'text-on-surface-variant/70'">{{ r.line.oldLine ?? '' }}</td>
                <td class="w-px select-none whitespace-nowrap px-2 text-right" :class="x ? [NUM_X[r.line.op], xCell(r.line, unifiedRuns[i], 'none')] : 'text-on-surface-variant/70'">{{ r.line.newLine ?? '' }}</td>
              </template>
              <td class="w-px select-none px-1 text-center" :class="[r.line.op === 'add' ? 'text-success' : r.line.op === 'remove' ? 'text-error' : '', x && ['font-bold', xCell(r.line, unifiedRuns[i], lineNumbers ? 'none' : 'start')]]">{{ SIGN[r.line.op] }}</td>
              <td class="pr-4" :class="[wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre', x && xCell(r.line, unifiedRuns[i], 'end')]">
                <template v-if="r.line.segs"><span v-for="(sg, k) in r.line.segs" :key="k" :class="sg.cls" :style="sg.style">{{ sg.text }}</span><template v-if="!r.line.segs.length">{{ ' ' }}</template></template>
                <template v-else-if="r.line.parts"><span v-for="(p, k) in r.line.parts" :key="k" :class="p.op !== 'equal' ? marks[p.op] : ''">{{ p.text }}</span></template>
                <template v-else>{{ r.line.text || ' ' }}</template>
              </td>
            </tr>
          </template>
        </tbody>
      </table>

      <!-- Side by side -->
      <table v-else class="w-full table-fixed" :class="x ? 'border-separate border-spacing-0' : 'border-collapse'">
        <colgroup>
          <col v-if="lineNumbers" class="w-12">
          <col>
          <col v-if="x" class="w-2">
          <col v-if="lineNumbers" class="w-12">
          <col>
        </colgroup>
        <tbody>
          <template v-for="(r, i) in splitRows" :key="i">
            <tr v-if="r.kind === 'fold'">
              <td :colspan="(lineNumbers ? 4 : 2) + (x ? 1 : 0)" class="p-0">
                <div v-if="x" class="flex items-center gap-3 py-1.5" data-diff-fold>
                  <span class="h-px flex-1 bg-outline-variant" aria-hidden="true" />
                  <button type="button" class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-secondary-container px-4 font-sans text-label-large text-on-secondary-container transition-[border-radius] duration-150 hover:shadow-elevation-1 active:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary" @click="unfold(r.id)">
                    <MIcon name="unfold_more" :size="18" />
                    {{ formatMessage(t.diffUnchanged, { n: String(r.count) }, t.lang) }}
                  </button>
                  <span class="h-px flex-1 bg-outline-variant" aria-hidden="true" />
                </div>
                <button v-else type="button" class="w-full cursor-pointer bg-surface-container px-4 py-1 text-left font-sans text-label-medium text-primary hover:bg-surface-container-high" @click="unfold(r.id)">
                  ⋯ {{ formatMessage(t.diffUnchanged, { n: String(r.count) }, t.lang) }}
                </button>
              </td>
            </tr>
            <tr v-else-if="x">
              <td v-if="lineNumbers" class="select-none px-2 text-right align-top" :class="[NUM_X[r.left?.op ?? 'equal'], xCell(r.left, leftRuns[i], 'start')]">{{ r.left?.oldLine ?? '' }}</td>
              <td class="overflow-hidden px-2 align-top" :class="[xCell(r.left, leftRuns[i], lineNumbers ? 'end' : 'both'), wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre']" :data-op="r.left?.op">
                <template v-if="r.left?.segs"><span v-for="(sg, k) in r.left.segs" :key="k" :class="sg.cls" :style="sg.style">{{ sg.text }}</span></template>
                <template v-else-if="r.left?.parts"><span v-for="(p, k) in r.left.parts" :key="k" :class="p.op !== 'equal' ? marks[p.op] : ''">{{ p.text }}</span></template>
                <template v-else>{{ r.left?.text ?? '' }}</template>
              </td>
              <td class="p-0" aria-hidden="true" />
              <td v-if="lineNumbers" class="select-none px-2 text-right align-top" :class="[NUM_X[r.right?.op ?? 'equal'], xCell(r.right, rightRuns[i], 'start')]">{{ r.right?.newLine ?? '' }}</td>
              <td class="overflow-hidden px-2 align-top" :class="[xCell(r.right, rightRuns[i], lineNumbers ? 'end' : 'both'), wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre']" :data-op="r.right?.op">
                <template v-if="r.right?.segs"><span v-for="(sg, k) in r.right.segs" :key="k" :class="sg.cls" :style="sg.style">{{ sg.text }}</span></template>
                <template v-else-if="r.right?.parts"><span v-for="(p, k) in r.right.parts" :key="k" :class="p.op !== 'equal' ? marks[p.op] : ''">{{ p.text }}</span></template>
                <template v-else>{{ r.right?.text ?? '' }}</template>
              </td>
            </tr>
            <tr v-else>
              <td v-if="lineNumbers" class="select-none border-r border-outline-variant/50 px-2 text-right align-top text-on-surface-variant/70" :class="r.left ? BG[r.left.op] : 'bg-surface-container-low'">{{ r.left?.oldLine ?? '' }}</td>
              <td class="overflow-hidden border-r border-outline-variant px-2 align-top" :class="[r.left ? BG[r.left.op] : 'bg-surface-container-low', wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre']">
                <template v-if="r.left?.segs"><span v-for="(sg, k) in r.left.segs" :key="k" :class="sg.cls" :style="sg.style">{{ sg.text }}</span></template>
                <template v-else-if="r.left?.parts"><span v-for="(p, k) in r.left.parts" :key="k" :class="p.op !== 'equal' ? MARK[p.op] : ''">{{ p.text }}</span></template>
                <template v-else>{{ r.left?.text ?? '' }}</template>
              </td>
              <td v-if="lineNumbers" class="select-none border-r border-outline-variant/50 px-2 text-right align-top text-on-surface-variant/70" :class="r.right ? BG[r.right.op] : 'bg-surface-container-low'">{{ r.right?.newLine ?? '' }}</td>
              <td class="overflow-hidden px-2 align-top" :class="[r.right ? BG[r.right.op] : 'bg-surface-container-low', wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre']">
                <template v-if="r.right?.segs"><span v-for="(sg, k) in r.right.segs" :key="k" :class="sg.cls" :style="sg.style">{{ sg.text }}</span></template>
                <template v-else-if="r.right?.parts"><span v-for="(p, k) in r.right.parts" :key="k" :class="p.op !== 'equal' ? MARK[p.op] : ''">{{ p.text }}</span></template>
                <template v-else>{{ r.right?.text ?? '' }}</template>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style>
/* Syntax colors from M3 roles (as MCodeEditor and MMarkdown): highlight.js and Prism class names */
.m3-diff .hljs-keyword, .m3-diff .hljs-selector-tag, .m3-diff .hljs-built_in, .m3-diff .hljs-name,
.m3-diff .token.keyword, .m3-diff .token.builtin, .m3-diff .token.tag { color: var(--color-primary); }
.m3-diff .hljs-string, .m3-diff .hljs-regexp, .m3-diff .hljs-template-variable, .m3-diff .hljs-attr, .m3-diff .hljs-attribute,
.m3-diff .token.string, .m3-diff .token.regex, .m3-diff .token.attr-name, .m3-diff .token.template-string { color: var(--color-tertiary); }
.m3-diff .hljs-number, .m3-diff .hljs-literal, .m3-diff .token.number, .m3-diff .token.boolean, .m3-diff .token.constant { color: var(--color-error); }
.m3-diff .hljs-title.function_, .m3-diff .token.function { color: var(--color-secondary); font-weight: 500; }
.m3-diff .hljs-type, .m3-diff .hljs-title.class_, .m3-diff .token.class-name { color: var(--color-primary); font-style: italic; }
.m3-diff .hljs-comment, .m3-diff .hljs-quote, .m3-diff .token.comment, .m3-diff .token.prolog { color: var(--color-outline); font-style: italic; }
.m3-diff .hljs-punctuation, .m3-diff .hljs-operator, .m3-diff .hljs-meta, .m3-diff .hljs-tag,
.m3-diff .token.punctuation, .m3-diff .token.operator { color: var(--color-on-surface-variant); }
.m3-diff .token.attr-value { color: var(--color-tertiary); }
</style>

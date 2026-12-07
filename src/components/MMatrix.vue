<script setup lang="ts">
/**
 * A matrix you edit (or show) between brackets, with its algebra one tap away: determinant, inverse, transpose,
 * rank and the reduced row echelon form, with every row operation listed (`R₂ ← R₂ − 3·R₁`) and worked in exact
 * fractions when the entries are fractions. Cells take numbers, fractions and expressions (`1/3`, `-2.5`, `√2`,
 * `pi/4`); arrow keys move between cells, Enter goes down, and a block pasted from a spreadsheet fills from the
 * cell it's pasted in. `resizable` adds buttons for rows and columns.
 *
 * Plain HTML, no dependencies: from the `/math` entry point. Not an M3 spec component.
 *
 * @event update:modelValue The matrix, after each valid edit
 */
import { computed, nextTick, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MChip from './MChip.vue'
import { useLocale } from '../composables/useLocale'
import { evaluateMath } from '../composables/mathExpr'
import {
  formatMatrixValue, matrixDeterminant, matrixInverseSteps, matrixRref, matrixTranspose, type Matrix, type MatrixStep,
} from '../composables/matrix'

defineOptions({ name: 'MMatrix' })

type Tool = 'det' | 'inverse' | 'transpose' | 'rref' | 'rank'

const props = withDefaults(
  defineProps<{
    /** The matrix, rows of numbers (v-model) */
    modelValue: Matrix
    /** Shows it without editing */
    readonly?: boolean
    /** Buttons to add and remove rows and columns */
    resizable?: boolean
    /** Fewest rows and columns when resizing */
    minSize?: number
    /** Most rows and columns when resizing (and when pasting) */
    maxSize?: number
    /** The brackets around it */
    brackets?: 'square' | 'round' | 'bar' | 'none'
    /** Shows values as fractions where they are (`1/3`), otherwise decimals */
    fractions?: boolean
    /** Name shown before it (`A`), also its accessible name */
    name?: string
    /** Draws a vertical line before this column, for an augmented matrix `[A | b]` */
    augmented?: number
    /** The operations offered under it: all (true) or some */
    tools?: boolean | Tool[]
    /** Lists the row operations of the inverse and the echelon form */
    steps?: boolean
    /** Width of a cell, in characters */
    cellWidth?: number
  }>(),
  { minSize: 1, maxSize: 8, brackets: 'square', fractions: true, steps: true, cellWidth: 4 },
)

const emit = defineEmits<{ 'update:modelValue': [Matrix] }>()

const locale = useLocale()
const rows = computed(() => props.modelValue.length)
const cols = computed(() => props.modelValue[0]?.length ?? 0)

const fmt = (x: number) => (Number.isNaN(x) ? '' : formatMatrixValue(x, { fractions: props.fractions })).replace(/^-/, '−')

// ─── Editing ────────────────────────────────────────────────────────────────────────────────────────────────
// What's typed in a cell stays as typed while it has the focus ("1/" isn't a number yet); the model only takes
// values that evaluate
const drafts = ref<Record<string, string>>({})
const invalid = ref<Record<string, boolean>>({})
const focused = ref<string | null>(null)
const key = (i: number, j: number) => `${i},${j}`
const cellText = (i: number, j: number) => drafts.value[key(i, j)] ?? fmt(props.modelValue[i]?.[j] ?? 0)

function parseCell(text: string): number | null {
  const t = text.trim().replace(/−/g, '-')
  if (!t) return 0
  try {
    const v = evaluateMath(t)
    return Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

function setCell(i: number, j: number, v: number) {
  const next = props.modelValue.map((r) => r.slice())
  next[i]![j] = v
  emit('update:modelValue', next)
}

function onInput(i: number, j: number, e: Event) {
  const text = (e.target as HTMLInputElement).value
  drafts.value[key(i, j)] = text
  const v = parseCell(text)
  invalid.value[key(i, j)] = v === null
  if (v !== null && v !== props.modelValue[i]?.[j]) setCell(i, j, v)
}

function onBlur(i: number, j: number) {
  focused.value = null
  delete drafts.value[key(i, j)]
  delete invalid.value[key(i, j)]
}

const cellRefs = new Map<string, HTMLInputElement>()
function setCellRef(i: number, j: number, el: unknown) {
  if (el) cellRefs.set(key(i, j), el as HTMLInputElement)
  else cellRefs.delete(key(i, j))
}

function focusCell(i: number, j: number) {
  const el = cellRefs.get(key(i, j))
  if (!el) return false
  el.focus()
  el.select()
  return true
}

function onKeydown(i: number, j: number, e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  const atStart = el.selectionStart === 0 && el.selectionEnd === 0
  const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
  const rtl = getComputedStyle(el).direction === 'rtl'
  const left = rtl ? 'ArrowRight' : 'ArrowLeft'
  const right = rtl ? 'ArrowLeft' : 'ArrowRight'
  let target: [number, number] | null = null
  if (e.key === 'ArrowUp') target = [i - 1, j]
  else if (e.key === 'ArrowDown' || e.key === 'Enter') target = [i + 1, j]
  else if (e.key === left && atStart) target = [i, j - 1]
  else if (e.key === right && atEnd) target = [i, j + 1]
  if (!target) return
  if (focusCell(target[0], target[1])) e.preventDefault()
  else if (e.key === 'Enter') e.preventDefault()
}

// A block from a spreadsheet (tabs and newlines) or text with spaces/commas fills from this cell
function onPaste(i: number, j: number, e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!/[\t\n]/.test(text.trim()) && !/[\s,;]\s*\S/.test(text.trim())) return
  const lines = text.trim().split(/\r?\n/).map((l) => l.trim().split(/\t|;|,(?!\d)|\s+/).filter(Boolean))
  const values = lines.map((l) => l.map(parseCell))
  if (values.some((l) => l.some((v) => v === null))) return
  e.preventDefault()
  const needRows = Math.min(props.maxSize, i + values.length)
  const needCols = Math.min(props.maxSize, j + Math.max(...values.map((l) => l.length)))
  const R = props.resizable ? Math.max(rows.value, needRows) : rows.value
  const C = props.resizable ? Math.max(cols.value, needCols) : cols.value
  const next = Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => props.modelValue[r]?.[c] ?? 0))
  values.forEach((l, r) => l.forEach((v, c) => { if (i + r < R && j + c < C) next[i + r]![j + c] = v! }))
  drafts.value = {}
  emit('update:modelValue', next)
}

// ─── Resizing ───────────────────────────────────────────────────────────────────────────────────────────────
function resize(dr: number, dc: number) {
  const R = Math.max(props.minSize, Math.min(props.maxSize, rows.value + dr))
  const C = Math.max(props.minSize, Math.min(props.maxSize, cols.value + dc))
  emit('update:modelValue', Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => props.modelValue[r]?.[c] ?? 0)))
  if (dr > 0 || dc > 0) nextTick(() => focusCell(dr > 0 ? R - 1 : 0, dc > 0 ? C - 1 : 0))
}

// ─── Tools ──────────────────────────────────────────────────────────────────────────────────────────────────
const allTools: Tool[] = ['det', 'inverse', 'transpose', 'rank', 'rref']
const toolList = computed<Tool[]>(() => (props.tools === true ? allTools : props.tools ? props.tools : []))
const toolLabel = (t: Tool) => ({ det: locale.matrixDeterminant, inverse: locale.matrixInverse, transpose: locale.matrixTranspose, rank: locale.matrixRank, rref: locale.matrixRref })[t]
const active = ref<Tool | null>(null)
watch(toolList, (l) => { if (active.value && !l.includes(active.value)) active.value = null })
const showSteps = ref(false)

const square = computed(() => rows.value > 0 && rows.value === cols.value)
const needsSquare = (t: Tool) => t === 'det' || t === 'inverse'

const result = computed<{ value?: string; matrix?: Matrix; augmented?: number; steps?: MatrixStep[]; message?: string } | null>(() => {
  const t = active.value
  if (!t) return null
  const m = props.modelValue
  if (needsSquare(t) && !square.value) return { message: locale.matrixNotSquare }
  switch (t) {
    case 'det': return { value: fmt(matrixDeterminant(m)) }
    case 'transpose': return { matrix: matrixTranspose(m) }
    case 'rank': { const r = matrixRref(m); return { value: String(r.rank), matrix: r.matrix, steps: r.steps } }
    case 'rref': { const r = matrixRref(m); return { matrix: r.matrix, steps: r.steps } }
    case 'inverse': {
      const r = matrixInverseSteps(m)
      return r.inverse ? { matrix: r.inverse, steps: r.steps, augmented: cols.value } : { message: locale.matrixSingular, steps: r.steps, augmented: cols.value }
    }
  }
  return null
})

const resultName = computed(() => {
  const n = props.name ?? 'A'
  switch (active.value) {
    case 'det': return `det(${n})`
    case 'inverse': return `${n}⁻¹`
    case 'transpose': return `${n}ᵀ`
    case 'rank': return `rank(${n})`
    case 'rref': return `rref(${n})`
  }
  return ''
})

const cellLabel = (i: number, j: number) => locale.matrixCell.replace('{row}', String(i + 1)).replace('{col}', String(j + 1))
</script>

<template>
  <div class="m3-matrix">
    <div class="flex max-w-full items-center gap-2">
      <span v-if="name" class="shrink-0 text-title-medium text-on-surface">{{ name }} =</span>
      <div class="flex min-w-0 items-center gap-1">
        <div
          class="m3-matrix-body relative overflow-x-auto px-2.5 py-1"
          :class="`m3-matrix-${brackets}`"
          role="grid"
          :aria-label="name"
          :aria-rowcount="rows"
          :aria-colcount="cols"
        >
          <div
            class="grid gap-x-1 gap-y-0.5"
            :style="{ gridTemplateColumns: `repeat(${cols}, auto)` }"
          >
            <template v-for="(row, i) in modelValue" :key="i">
              <div
                v-for="(_, j) in row"
                :key="j"
                role="gridcell"
                class="relative"
                :class="augmented && j === augmented ? 'm3-matrix-aug' : ''"
              >
                <span
                  v-if="readonly"
                  class="block px-1 py-1 text-center font-mono text-body-large text-on-surface tabular-nums"
                  :style="{ minWidth: `${cellWidth}ch` }"
                >{{ fmt(row[j]!) }}</span>
                <input
                  v-else
                  :ref="(el) => setCellRef(i, j, el)"
                  :value="cellText(i, j)"
                  :aria-label="cellLabel(i, j)"
                  :aria-invalid="invalid[key(i, j)] || undefined"
                  inputmode="decimal"
                  autocomplete="off"
                  spellcheck="false"
                  class="m3-matrix-cell"
                  :class="invalid[key(i, j)] ? 'm3-matrix-cell-invalid' : ''"
                  :style="{ width: `${Math.max(cellWidth, cellText(i, j).length + 1)}ch` }"
                  @input="onInput(i, j, $event)"
                  @focus="focused = key(i, j); ($event.target as HTMLInputElement).select()"
                  @blur="onBlur(i, j)"
                  @keydown="onKeydown(i, j, $event)"
                  @paste="onPaste(i, j, $event)"
                />
              </div>
            </template>
          </div>
        </div>
        <div v-if="resizable && !readonly" class="flex shrink-0 flex-col">
          <MIconButton icon="add" size="xs" :aria-label="locale.matrixAddColumn" :disabled="cols >= maxSize" @click="resize(0, 1)" />
          <MIconButton icon="remove" size="xs" :aria-label="locale.matrixRemoveColumn" :disabled="cols <= minSize" @click="resize(0, -1)" />
        </div>
      </div>
    </div>
    <div v-if="resizable && !readonly" class="flex gap-1" :class="name ? 'ms-10' : ''">
      <MIconButton icon="add" size="xs" :aria-label="locale.matrixAddRow" :disabled="rows >= maxSize" @click="resize(1, 0)" />
      <MIconButton icon="remove" size="xs" :aria-label="locale.matrixRemoveRow" :disabled="rows <= minSize" @click="resize(-1, 0)" />
    </div>

    <template v-if="toolList.length">
      <div class="flex flex-wrap gap-2">
        <MChip
          v-for="t in toolList"
          :key="t"
          type="filter"
          :selected="active === t"
          :disabled="needsSquare(t) && !square"
          @click="active = active === t ? null : t"
        >
          {{ toolLabel(t) }}
        </MChip>
      </div>

      <div v-if="result" class="flex flex-col gap-3 rounded-lg bg-surface-container-low p-3" aria-live="polite">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-title-medium text-on-surface">{{ resultName }} =</span>
          <span v-if="result.value != null && !result.matrix" class="font-mono text-title-large text-on-surface">{{ result.value }}</span>
          <span v-if="result.value != null && result.matrix" class="font-mono text-title-large text-on-surface">{{ result.value }}</span>
          <MMatrix v-if="result.matrix && active !== 'rank'" :model-value="result.matrix" readonly :brackets="brackets" :fractions="fractions" />
          <span v-if="result.message" class="flex items-center gap-1 text-body-medium text-error">
            <MIcon name="error" :size="18" />{{ result.message }}
          </span>
        </div>

        <template v-if="steps && result.steps?.length">
          <button
            type="button"
            class="flex w-fit cursor-pointer items-center gap-1 rounded-full py-1 pe-3 ps-2 text-label-large text-primary hover:bg-primary/8"
            :aria-expanded="showSteps"
            @click="showSteps = !showSteps"
          >
            <MIcon :name="showSteps ? 'expand_less' : 'expand_more'" :size="20" />
            {{ locale.matrixSteps }} ({{ result.steps.length }})
          </button>
          <ol v-if="showSteps" class="flex flex-col gap-3">
            <li v-for="(s, k) in result.steps" :key="k" class="flex flex-wrap items-center gap-3">
              <span class="w-6 shrink-0 text-end text-label-medium text-on-surface-variant">{{ k + 1 }}.</span>
              <span class="min-w-40 font-mono text-body-medium text-on-surface">{{ s.text }}</span>
              <MMatrix :model-value="s.matrix" readonly :brackets="brackets" :fractions="fractions" :augmented="result.augmented" :cell-width="3" class="m3-matrix-step" />
            </li>
          </ol>
        </template>
      </div>
    </template>
  </div>
</template>

<style>
@layer base {
  .m3-matrix {
    display: inline-flex;
    flex-direction: column;
    gap: 0.75rem;
    max-width: 100%;
  }
}
.m3-matrix-body::before,
.m3-matrix-body::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 7px;
  border: 2px solid var(--color-on-surface);
  pointer-events: none;
}
.m3-matrix-body::before {
  inset-inline-start: 0;
  border-inline-end: none;
}
.m3-matrix-body::after {
  inset-inline-end: 0;
  border-inline-start: none;
}
.m3-matrix-round::before {
  border-start-start-radius: 10px 50%;
  border-end-start-radius: 10px 50%;
  border-top: none;
  border-bottom: none;
}
.m3-matrix-round::after {
  border-start-end-radius: 10px 50%;
  border-end-end-radius: 10px 50%;
  border-top: none;
  border-bottom: none;
}
.m3-matrix-bar::before,
.m3-matrix-bar::after {
  border-top: none;
  border-bottom: none;
  width: 2px;
}
.m3-matrix-none::before,
.m3-matrix-none::after {
  display: none;
}
.m3-matrix-aug::before {
  content: '';
  position: absolute;
  inset-inline-start: -3px;
  top: 0;
  bottom: 0;
  border-inline-start: 1px solid var(--color-on-surface-variant);
}
.m3-matrix-cell {
  display: block;
  min-width: 2.5rem;
  height: 40px;
  padding: 0 4px;
  border-radius: var(--radius-xs, 4px);
  background-color: var(--color-surface-container-highest);
  color: var(--color-on-surface);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: var(--text-body-large, 1rem);
  font-variant-numeric: tabular-nums;
  text-align: center;
  caret-color: var(--color-primary);
  outline: none;
  box-shadow: inset 0 -1px 0 var(--color-on-surface-variant);
  transition: box-shadow 150ms;
}
.m3-matrix-cell:hover {
  box-shadow: inset 0 -1px 0 var(--color-on-surface);
}
.m3-matrix-cell:focus {
  box-shadow: inset 0 -2px 0 var(--color-primary);
}
.m3-matrix-cell-invalid,
.m3-matrix-cell-invalid:focus {
  box-shadow: inset 0 -2px 0 var(--color-error);
  caret-color: var(--color-error);
}
.m3-matrix-step .m3-matrix-body span {
  font-size: var(--text-body-medium, 0.875rem);
  padding-block: 0;
}
</style>

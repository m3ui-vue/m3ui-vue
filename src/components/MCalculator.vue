<script lang="ts">
/** A finished calculation, as `MCalculator` keeps it in its history */
export interface CalculatorEntry {
  /** The expression as it was shown (`2 × sin(30)`) */
  expression: string
  result: number
}
</script>

<script setup lang="ts">
/**
 * A scientific calculator: expressions with precedence and parentheses (the `/math` parser, no `eval`), live preview
 * of the result, degrees or radians (v-model:angle), inverse functions behind `2nd`, memory keys, `Ans`, and a
 * history of calculations (v-model:history) that you tap to reuse a result. Keys are M3 Expressive buttons that
 * morph when pressed; the keyboard works too when it has focus: digits and operators, `^`, parentheses, `%`, Enter
 * or `=`, Backspace, Escape to clear, and pasting an expression. `scientific` false leaves the basic keypad.
 *
 * The history sits beside the keypad when the calculator is wide enough, and behind a button otherwise.
 * From the `/math` entry point. Not an M3 spec component.
 *
 * @slot history Replaces the history list: `{ entries, use, clear }`
 * @event evaluate A calculation finished: `(expression, result)`
 * @event update:angle The angle unit, when the DEG/RAD key is pressed
 * @event update:history The history, newest first
 */
import { computed, ref, watch } from 'vue'
import MButton from './MButton.vue'
import MIconButton from './MIconButton.vue'
import { useLocale } from '../composables/useLocale'
import {
  displayTokens, endsOperand, evaluateCalc, numberToken, pressToken, type CalcToken,
} from '../composables/_calcEngine'

defineOptions({ name: 'MCalculator' })

const props = withDefaults(
  defineProps<{
    /** Degrees or radians for trigonometry (v-model:angle) */
    angle?: 'deg' | 'rad'
    /** The calculations so far, newest first (v-model:history) */
    history?: CalculatorEntry[]
    /** Most calculations kept */
    historySize?: number
    /** The scientific keys over the basic keypad */
    scientific?: boolean
    /** The memory keys (MC, MR, M+, M−) */
    memory?: boolean
    /** Shows the history (beside the keypad when there's room, behind a button otherwise) */
    showHistory?: boolean
    /** BCP-47 language for the numbers; defaults to the app's locale */
    locale?: string
  }>(),
  { angle: 'deg', historySize: 50, scientific: true, memory: true, showHistory: true },
)

const emit = defineEmits<{
  evaluate: [expression: string, result: number]
  'update:angle': ['deg' | 'rad']
  'update:history': [CalculatorEntry[]]
}>()

const t = useLocale()
const lang = computed(() => props.locale ?? t.lang)

const tokens = ref<CalcToken[]>([])
const result = ref<number | null>(null)
const error = ref(false)
const ans = ref(0)
const mem = ref(0)
const second = ref(false)
const historyOpen = ref(false)

const angleUnit = ref(props.angle)
watch(() => props.angle, (a) => { angleUnit.value = a })
const entries = ref<CalculatorEntry[]>(props.history ? [...props.history] : [])
watch(() => props.history, (h) => { if (h) entries.value = [...h] })

const decimal = computed(() => new Intl.NumberFormat(lang.value).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.')
function format(v: number): string {
  const a = Math.abs(v)
  const sci = a !== 0 && (a >= 1e15 || a < 1e-9)
  return new Intl.NumberFormat(lang.value, sci ? { notation: 'scientific', maximumSignificantDigits: 10 } : { maximumSignificantDigits: 12 })
    .format(v).replace('-', '−')
}

const expression = computed(() => displayTokens(tokens.value, decimal.value))
const preview = computed(() => {
  if (result.value != null || tokens.value.length < 2) return ''
  // Only once there's something to work out (not a lone number being typed)
  if (tokens.value.every((tk) => /^[\d.]$/.test(tk.v))) return ''
  const v = evaluateCalc(tokens.value, { angle: angleUnit.value, ans: ans.value })
  return Number.isNaN(v) ? '' : format(v)
})

function startFresh(keepResult: boolean) {
  if (result.value == null) return
  tokens.value = keepResult ? [numberToken(result.value, format(result.value))] : []
  result.value = null
}

function press(tk: CalcToken, kind: 'digit' | 'op' | 'func' | 'post' = 'digit') {
  error.value = false
  if (result.value != null) startFresh(kind === 'op' || kind === 'post')
  tokens.value = pressToken(tokens.value, tk)
}

function backspace() {
  error.value = false
  if (result.value != null) { result.value = null; return }
  tokens.value = tokens.value.slice(0, -1)
}

function clear() {
  tokens.value = []
  result.value = null
  error.value = false
}

function equals() {
  if (!tokens.value.length) return
  const v = evaluateCalc(tokens.value, { angle: angleUnit.value, ans: ans.value })
  if (Number.isNaN(v)) { error.value = true; return }
  const expr = expression.value
  result.value = v
  ans.value = v
  const next = [{ expression: expr, result: v }, ...entries.value].slice(0, props.historySize)
  entries.value = next
  emit('update:history', next)
  emit('evaluate', expr, v)
}

// ± makes the number being typed negative (or the result), and back
function negate() {
  if (result.value != null) {
    const v = -result.value
    tokens.value = [numberToken(v, format(v))]
    result.value = null
    return
  }
  let i = tokens.value.length
  while (i > 0 && /^[\d.]$/.test(tokens.value[i - 1]!.v)) i--
  const before = tokens.value[i - 1]
  if (before?.v === '(-') tokens.value = [...tokens.value.slice(0, i - 1), ...tokens.value.slice(i)]
  else tokens.value = [...tokens.value.slice(0, i), { v: '(-', d: '(−' }, ...tokens.value.slice(i)]
}

// The current value for memory keys: the result, else what the expression gives
const current = () => result.value ?? evaluateCalc(tokens.value, { angle: angleUnit.value, ans: ans.value })
function memoryKey(op: 'mc' | 'mr' | 'm+' | 'm-') {
  if (op === 'mc') mem.value = 0
  else if (op === 'mr') insertNumber(mem.value)
  else {
    const v = current()
    if (!Number.isNaN(v)) mem.value = +(mem.value + (op === 'm+' ? v : -v)).toPrecision(14)
  }
}

function insertNumber(v: number) {
  error.value = false
  if (result.value != null) startFresh(false)
  const tk = numberToken(v, format(v))
  tokens.value = endsOperand(tokens.value.at(-1)) ? [tk] : [...tokens.value, tk]
}

function useEntry(e: CalculatorEntry) {
  insertNumber(e.result)
  historyOpen.value = false
}

function clearHistory() {
  entries.value = []
  emit('update:history', [])
}

function toggleAngle() {
  angleUnit.value = angleUnit.value === 'deg' ? 'rad' : 'deg'
  emit('update:angle', angleUnit.value)
}

// ─── Keys ────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Key { label: string; aria?: string; run: () => void; tone: 'digit' | 'op' | 'eq' | 'clear' | 'fn' | 'on'; icon?: string; testid?: string }
const digit = (n: string): Key => ({ label: n, run: () => press({ v: n }), tone: 'digit' })
const op = (v: string, label: string): Key => ({ label, run: () => press({ v }, 'op'), tone: 'op', testid: v })

const basicKeys = computed<Key[]>(() => [
  { label: 'AC', aria: t.calcAllClear, run: clear, tone: 'clear' },
  { label: '', icon: 'backspace', aria: t.mathBackspace, run: backspace, tone: 'op' },
  { label: '%', run: () => press({ v: '%' }, 'post'), tone: 'op' },
  op('/', '÷'),
  digit('7'), digit('8'), digit('9'), op('*', '×'),
  digit('4'), digit('5'), digit('6'), op('-', '−'),
  digit('1'), digit('2'), digit('3'), op('+', '+'),
  { label: '±', run: negate, tone: 'digit', testid: 'negate' },
  digit('0'),
  { label: decimal.value, run: () => press({ v: '.' }), tone: 'digit', testid: 'decimal' },
  { label: '=', aria: t.calcEquals, run: equals, tone: 'eq', testid: '=' },
])

const fn = (v: string, label: string, kind: 'func' | 'post' | 'digit' = 'func'): Key => ({ label, run: () => press({ v }, kind), tone: 'fn', testid: v })
const sciKeys = computed<Key[]>(() => {
  const s = second.value
  return [
    { label: '2nd', aria: t.calcSecond, run: () => { second.value = !second.value }, tone: s ? 'on' : 'fn', testid: '2nd' },
    { label: angleUnit.value === 'deg' ? 'DEG' : 'RAD', aria: angleUnit.value === 'deg' ? t.calcDegrees : t.calcRadians, run: toggleAngle, tone: 'fn', testid: 'angle' },
    s ? fn('asin(', 'sin⁻¹') : fn('sin(', 'sin'),
    s ? fn('acos(', 'cos⁻¹') : fn('cos(', 'cos'),
    s ? fn('atan(', 'tan⁻¹') : fn('tan(', 'tan'),
    fn('^', 'xʸ', 'post'),
    s ? fn('e^(', 'eˣ') : fn('ln(', 'ln'),
    s ? fn('10^(', '10ˣ') : fn('log(', 'log'),
    s ? fn('cbrt(', '∛') : fn('sqrt(', '√'),
    s ? fn('^3', 'x³', 'post') : fn('^2', 'x²', 'post'),
    fn('(', '('),
    fn(')', ')', 'post'),
    fn('^(-1)', '1/x', 'post'),
    fn('!', 'x!', 'post'),
    fn('pi', 'π', 'digit'),
    fn('e', 'e', 'digit'),
    { label: 'Ans', aria: t.calcAnswer, run: () => press({ v: 'Ans' }), tone: 'fn', testid: 'Ans' },
    fn('*10^(', 'EE', 'post'),
    fn('abs(', '|x|'),
    fn('mod(', 'mod'),
  ]
})

const memKeys = computed<Key[]>(() => [
  { label: 'MC', aria: t.calcMemoryClear, run: () => memoryKey('mc'), tone: 'fn', testid: 'mc' },
  { label: 'MR', aria: t.calcMemoryRecall, run: () => memoryKey('mr'), tone: 'fn', testid: 'mr' },
  { label: 'M+', aria: t.calcMemoryAdd, run: () => memoryKey('m+'), tone: 'fn', testid: 'm+' },
  { label: 'M−', aria: t.calcMemorySubtract, run: () => memoryKey('m-'), tone: 'fn', testid: 'm-' },
])

const TONES: Record<Key['tone'], { variant: 'filled' | 'tonal'; color?: string; content?: string }> = {
  digit: { variant: 'filled', color: 'var(--color-surface-container-highest)', content: 'on-surface' },
  op: { variant: 'tonal' },
  eq: { variant: 'filled' },
  clear: { variant: 'filled', color: 'var(--color-tertiary-container)', content: 'on-tertiary-container' },
  fn: { variant: 'filled', color: 'var(--color-surface-container-high)', content: 'on-surface-variant' },
  on: { variant: 'filled', color: 'var(--color-tertiary)', content: 'on-tertiary' },
}

// ─── Keyboard and paste ──────────────────────────────────────────────────────────────────────────────────────────
const KEYMAP: Record<string, () => void> = {
  '+': () => press({ v: '+' }, 'op'), '-': () => press({ v: '-' }, 'op'), '*': () => press({ v: '*' }, 'op'),
  x: () => press({ v: '*' }, 'op'), '/': () => press({ v: '/' }, 'op'), '^': () => press({ v: '^' }, 'post'),
  '(': () => press({ v: '(' }, 'func'), ')': () => press({ v: ')' }, 'post'), '%': () => press({ v: '%' }, 'post'),
  '!': () => press({ v: '!' }, 'post'), '.': () => press({ v: '.' }), ',': () => press({ v: '.' }),
  Enter: equals, '=': equals, Backspace: backspace, Escape: clear, Delete: clear,
}
function onKeydown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  // Enter and Space on a focused key press that key, as a button does
  if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).closest('button')) return
  if (/^\d$/.test(e.key)) { e.preventDefault(); press({ v: e.key }); return }
  const run = KEYMAP[e.key]
  if (run) { e.preventDefault(); run() }
}

function onPaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text') ?? ''
  if (!text.trim()) return
  e.preventDefault()
  if (result.value != null) startFresh(false)
  const src = text.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').replace(/\s+/g, '')
  tokens.value = [...tokens.value, ...src.split(/(\d|[a-zA-Z]+\(?|.)/).filter(Boolean).map((v) => ({ v: v === ',' ? '.' : v }))]
}
</script>

<template>
  <div
    class="m3-calculator @container rounded-[28px] bg-surface-container p-3 outline-none focus-visible:ring-2 focus-visible:ring-secondary"
    role="group"
    :aria-label="t.calculator"
    tabindex="0"
    @keydown="onKeydown"
    @paste="onPaste"
  >
    <div class="flex flex-col gap-3 @2xl:flex-row">
      <div class="flex min-w-0 flex-1 flex-col gap-3">
        <!-- Display -->
        <div class="flex flex-col gap-1 rounded-3xl bg-surface-container-lowest px-5 pt-3 pb-4">
          <div class="flex h-8 items-center gap-2 text-label-large text-on-surface-variant">
            <span class="rounded-full bg-secondary-container px-2 py-0.5 text-label-medium text-on-secondary-container" data-angle>{{ angleUnit === 'deg' ? 'DEG' : 'RAD' }}</span>
            <span v-if="mem !== 0" class="rounded-full bg-tertiary-container px-2 py-0.5 text-label-medium text-on-tertiary-container" :title="format(mem)" data-memory>M</span>
            <span class="flex-1" />
            <MIconButton
              v-if="showHistory"
              class="@2xl:hidden"
              icon="history"
              size="sm"
              :label="t.calcHistory"
              :aria-pressed="historyOpen"
              @click="historyOpen = !historyOpen"
            />
          </div>
          <div class="overflow-x-auto text-end whitespace-nowrap tabular-nums" dir="ltr">
            <span
              class="transition-[font-size,color] duration-200"
              :class="result != null ? 'text-title-large text-on-surface-variant' : 'text-display-small text-on-surface'"
              data-expression
            >{{ expression || '0' }}</span>
          </div>
          <div class="min-h-12 overflow-x-auto text-end whitespace-nowrap tabular-nums" dir="ltr" aria-live="polite">
            <span v-if="error" class="text-headline-small text-error" data-result>{{ t.calcError }}</span>
            <span v-else-if="result != null" class="text-display-medium font-medium text-primary" data-result>= {{ format(result) }}</span>
            <span v-else-if="preview" class="text-headline-small text-on-surface-variant" data-preview>{{ preview }}</span>
          </div>
        </div>

        <!-- Keys (the history takes their place while it's open on a narrow calculator) -->
        <div class="flex-col gap-3" :class="historyOpen && showHistory ? 'hidden @2xl:flex' : 'flex'" data-keys>
          <div v-if="memory" class="grid grid-cols-4 gap-2">
            <MButton
              v-for="k in memKeys"
              :key="k.label"
              size="sm"
              morph
              class="w-full px-1!"
              :variant="TONES[k.tone].variant"
              :color="TONES[k.tone].color"
              :content-color="TONES[k.tone].content"
              :aria-label="k.aria"
              :data-key="k.testid"
              @click="k.run"
            >{{ k.label }}</MButton>
          </div>
          <div v-if="scientific" class="grid grid-cols-5 gap-2">
            <MButton
              v-for="k in sciKeys"
              :key="k.testid"
              size="sm"
              morph
              class="w-full px-1!"
              :variant="TONES[k.tone].variant"
              :color="TONES[k.tone].color"
              :content-color="TONES[k.tone].content"
              :aria-label="k.aria"
              :aria-pressed="k.testid === '2nd' ? second : undefined"
              :data-key="k.testid"
              @click="k.run"
            >{{ k.label }}</MButton>
          </div>
          <div class="grid grid-cols-4 gap-2">
            <MButton
              v-for="(k, i) in basicKeys"
              :key="i"
              size="md"
              morph
              class="w-full px-1! text-headline-small!"
              :variant="TONES[k.tone].variant"
              :color="TONES[k.tone].color"
              :content-color="TONES[k.tone].content"
              :icon="k.icon"
              :aria-label="k.aria"
              :data-key="k.testid ?? k.label"
              @click="k.run"
            >{{ k.label }}</MButton>
          </div>
        </div>
      </div>

      <!-- History: beside the keypad on a wide calculator, in the keypad's place behind a button on a narrow one -->
      <aside
        v-if="showHistory"
        class="min-h-[320px] flex-col rounded-3xl bg-surface-container-low p-2 @2xl:flex @2xl:min-h-0 @2xl:w-72 @2xl:shrink-0"
        :class="historyOpen ? 'flex' : 'hidden'"
        :aria-label="t.calcHistory"
        data-history-panel
      >
        <slot name="history" :entries="entries" :use="useEntry" :clear="clearHistory">
          <div class="flex items-center justify-between px-3 py-1">
            <span class="text-title-small text-on-surface">{{ t.calcHistory }}</span>
            <MButton v-if="entries.length" variant="text" size="sm" @click="clearHistory">{{ t.calcClearHistory }}</MButton>
          </div>
          <p v-if="!entries.length" class="px-3 py-6 text-center text-body-medium text-on-surface-variant">{{ t.calcNoHistory }}</p>
          <ul class="flex-1 overflow-y-auto">
            <li v-for="(e, i) in entries" :key="i">
              <button type="button" class="w-full rounded-2xl px-3 py-2 text-end tabular-nums outline-none hover:bg-on-surface/[0.08] focus-visible:bg-on-surface/[0.10]" dir="ltr" data-entry @click="useEntry(e)">
                <div class="text-body-medium text-on-surface-variant">{{ e.expression }}</div>
                <div class="text-title-large text-on-surface">{{ format(e.result) }}</div>
              </button>
            </li>
          </ul>
        </slot>
      </aside>
    </div>
  </div>
</template>

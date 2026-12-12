<script setup lang="ts">
/**
 * A truth table, generated from a boolean expression (`p and not q`, `A ∧ ¬B → C`, `(a || b) && !c`, `x xor y`,
 * `AB' + C`) or from a list of variables. `steps` adds a column for each part of the expression; `highlight` marks
 * the rows where it's true (or false, or the rows you pick). With `editable` the output column becomes buttons that
 * toggle each row (v-model, an array of booleans in row order), for building a function or for exercises: give the
 * expression too and `check` marks each answer right or wrong.
 *
 * Operators: not (`not ! ¬ ~`, postfix `'`), and (`and && & ∧ · *`, or side by side), or (`or || | ∨ +`),
 * xor (`xor ^ ⊕ !=`), implies (`-> => →`), iff (`<-> <=> ↔ ==`), nand (`↑`), nor (`↓`); constants `1 0 true false`.
 *
 * From the `/math` entry point. Not an M3 spec component.
 *
 * @slot cell Replaces how a value reads: `{ value, row, column }` (column -1 is the output)
 * @event update:modelValue The outputs (editable), one per row
 * @event row-click A row was clicked: `(index, { values, result })`
 * @event error The parse error's message when the expression doesn't parse, null once it does again
 */
import { computed, ref, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import {
  evaluateLogic, logicCombinations, logicSubexpressions, logicToString, logicVariables, parseLogic, LogicExprError,
  type LogicNode,
} from '../composables/logicExpr'

defineOptions({ name: 'MTruthTable' })

const props = withDefaults(
  defineProps<{
    /** The boolean expression */
    expression?: string
    /** The variables' order (with an expression), or the inputs of a table you fill in (without one) */
    variables?: string[]
    /** Outputs per row (v-model), when `editable` */
    modelValue?: boolean[]
    /** The output column becomes buttons that toggle each row */
    editable?: boolean
    /** With `editable` and an expression: marks each output right or wrong */
    check?: boolean
    /** A column for each compound part of the expression, innermost first */
    steps?: boolean
    /** How values read: `1`/`0` or the language's true/false letters (T/F, V/F…) */
    format?: '10' | 'tf'
    /** First row all false (00, 01, 10, 11; computing) or all true (TT, TF, FT, FF; logic textbooks) */
    order?: 'false-first' | 'true-first'
    /** Marks rows: where the output is true, where it's false, the given row indexes, or a test */
    highlight?: 'true' | 'false' | number[] | ((row: { values: boolean[]; result: boolean | null; index: number }) => boolean)
    /** Header of the output column; defaults to the expression in logic symbols */
    outputLabel?: string
    /** Most variables it will tabulate (2ⁿ rows) */
    maxVariables?: number
  }>(),
  { format: '10', order: 'false-first', maxVariables: 8 },
)

const emit = defineEmits<{
  'update:modelValue': [boolean[]]
  'row-click': [index: number, row: { values: boolean[]; result: boolean | null }]
  error: [message: string | null]
}>()

const locale = useLocale()

const parsed = computed<{ node: LogicNode | null; error: string | null }>(() => {
  const src = props.expression?.trim()
  if (!src) return { node: null, error: null }
  try {
    return { node: parseLogic(src), error: null }
  } catch (e) {
    return { node: null, error: e instanceof LogicExprError ? e.message : String(e) }
  }
})
watch(() => parsed.value.error, (e, old) => { if (e || old) emit('error', e) }, { immediate: true })

const vars = computed(() => {
  const used = parsed.value.node ? logicVariables(parsed.value.node) : []
  const given = props.variables ?? []
  return [...given, ...used.filter((v) => !given.includes(v))].slice(0, props.maxVariables)
})

const parts = computed(() => {
  const node = parsed.value.node
  if (!node || !props.steps) return []
  return logicSubexpressions(node).slice(0, -1).filter((n) => n.type !== 'var')
})

const tooMany = computed(() => {
  const used = parsed.value.node ? logicVariables(parsed.value.node).length : 0
  return used > props.maxVariables
})

const rows = computed(() => {
  const node = tooMany.value ? null : parsed.value.node
  return logicCombinations(vars.value.length, props.order).map((values, index) => {
    const scope = Object.fromEntries(vars.value.map((v, i) => [v, values[i]!]))
    const expected = node ? evaluateLogic(node, scope) : null
    const stepValues = parts.value.map((p) => evaluateLogic(p, scope))
    const result = props.editable ? (props.modelValue?.[index] ?? false) : expected
    return { values, index, expected, result, stepValues }
  })
})

const header = computed(() => props.outputLabel ?? (parsed.value.node ? logicToString(parsed.value.node) : locale.truthOutput))

const show = (v: boolean | null) => (v == null ? '' : props.format === 'tf' ? (v ? locale.truthTrue : locale.truthFalse) : v ? '1' : '0')

function isHighlighted(r: (typeof rows.value)[number]): boolean {
  const h = props.highlight
  if (!h) return false
  if (h === 'true') return r.result === true
  if (h === 'false') return r.result === false
  if (Array.isArray(h)) return h.includes(r.index)
  return h({ values: r.values, result: r.result, index: r.index })
}

function toggle(index: number) {
  const out = rows.value.map((r) => !!r.result)
  out[index] = !out[index]
  emit('update:modelValue', out)
}

const cells = ref<HTMLButtonElement[]>([])
function onCellKey(e: KeyboardEvent, index: number) {
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    cells.value[e.key === 'Home' ? 0 : rows.value.length - 1]?.focus()
    return
  }
  if (!step) return
  e.preventDefault()
  cells.value[Math.min(rows.value.length - 1, Math.max(0, index + step))]?.focus()
}

const verdict = (r: (typeof rows.value)[number]) => (props.check && r.expected != null ? r.expected === r.result : null)
</script>

<template>
  <div class="m3-truth-table">
    <p v-if="parsed.error" class="mb-2 text-body-medium text-error" role="alert">{{ locale.mathInvalid }}: {{ parsed.error }}</p>
    <div class="overflow-x-auto rounded-xl border border-outline-variant">
      <table class="w-full border-collapse text-center text-body-large tabular-nums" :aria-label="locale.truthTable">
        <thead>
          <tr class="bg-surface-container text-title-small text-on-surface">
            <th v-for="v in vars" :key="'v' + v" scope="col" class="px-4 py-3 font-medium">{{ v }}</th>
            <th v-for="(p, i) in parts" :key="'s' + i" scope="col" class="whitespace-nowrap border-s border-outline-variant px-4 py-3 font-medium text-on-surface-variant">
              {{ logicToString(p) }}
            </th>
            <th scope="col" class="whitespace-nowrap border-s-2 border-outline-variant bg-secondary-container px-4 py-3 font-medium text-on-secondary-container">
              {{ header }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.index"
            class="border-t border-outline-variant transition-colors duration-150 hover:bg-on-surface/[0.08]"
            :class="isHighlighted(r) ? 'bg-primary-container/60 text-on-primary-container' : 'text-on-surface'"
            :data-highlighted="isHighlighted(r) ? '' : undefined"
            @click="emit('row-click', r.index, { values: r.values, result: r.result })"
          >
            <td v-for="(v, c) in r.values" :key="c" class="px-4 py-2" :class="v ? '' : 'text-on-surface-variant'">
              <slot name="cell" :value="v" :row="r.index" :column="c">{{ show(v) }}</slot>
            </td>
            <td v-for="(v, c) in r.stepValues" :key="'s' + c" class="border-s border-outline-variant px-4 py-2 text-on-surface-variant">
              {{ show(v) }}
            </td>
            <td class="border-s-2 border-outline-variant px-2 py-1">
              <button
                v-if="editable"
                :ref="(el) => { if (el) cells[r.index] = el as HTMLButtonElement }"
                type="button"
                class="relative mx-auto flex h-10 min-w-12 items-center justify-center gap-1 rounded-full px-3 text-title-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-secondary"
                :class="[
                  r.result ? 'bg-primary text-on-primary' : 'bg-surface-container-highest text-on-surface-variant',
                  verdict(r) === false ? 'ring-2 ring-error' : '',
                ]"
                :aria-pressed="!!r.result"
                :aria-label="`${r.values.map((v, i) => `${vars[i]} ${show(v)}`).join(', ')}: ${show(!!r.result)}${verdict(r) == null ? '' : `, ${verdict(r) ? locale.truthCorrect : locale.truthWrong}`}`"
                :data-verdict="verdict(r) == null ? undefined : verdict(r) ? 'correct' : 'wrong'"
                @click.stop="toggle(r.index)"
                @keydown="onCellKey($event, r.index)"
              >
                <slot name="cell" :value="!!r.result" :row="r.index" :column="-1">{{ show(!!r.result) }}</slot>
                <span v-if="verdict(r) != null" class="material-symbols-outlined text-[18px]" :class="verdict(r) ? '' : 'text-error'" aria-hidden="true" translate="no">
                  {{ verdict(r) ? 'check' : 'close' }}
                </span>
              </button>
              <span v-else class="font-medium" :class="r.result ? 'text-primary' : 'text-on-surface-variant'">
                <slot name="cell" :value="r.result" :row="r.index" :column="-1">{{ show(r.result) }}</slot>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

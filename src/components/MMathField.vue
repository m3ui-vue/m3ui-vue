<script lang="ts">
/** A key of MMathField's keyboard */
export interface MathKey {
  /** What the key shows */
  label: string
  /** The text it types at the caret */
  insert: string
  /** Where the caret goes after typing, counted back from the end of `insert` (into the parentheses of `sin()`) */
  caretBack?: number
  /** Shows it as TeX (with `MMath`) instead of plain text */
  tex?: boolean
  /** Accessible name, when the label isn't one */
  ariaLabel?: string
  /** Tonal look, for functions and operators */
  accent?: boolean
}

/** A page of the keyboard: a tab label and its keys */
export interface MathKeyGroup {
  label: string
  keys: MathKey[]
}

const k = (label: string, insert = label, caretBack = 0, accent = false): MathKey => ({ label, insert, caretBack, accent })

export const exprKeyGroups: MathKeyGroup[] = [
  {
    label: '123',
    keys: [
      k('7'), k('8'), k('9'), k('÷', '/', 0, true), k('(', '(', 0, true), k(')', ')', 0, true),
      k('4'), k('5'), k('6'), k('×', '*', 0, true), k('x', 'x', 0, true), k('y', 'y', 0, true),
      k('1'), k('2'), k('3'), k('−', '-', 0, true), k('xⁿ', '^', 0, true), k('x²', '^2', 0, true),
      k('0'), k('.'), k(','), k('+', '+', 0, true), k('π', 'pi', 0, true), k('√', 'sqrt()', 1, true),
    ],
  },
  {
    label: 'f(x)',
    keys: [
      k('sin', 'sin()', 1, true), k('cos', 'cos()', 1, true), k('tan', 'tan()', 1, true), k('ln', 'ln()', 1, true), k('log', 'log()', 1, true), k('eˣ', 'e^()', 1, true),
      k('asin', 'asin()', 1, true), k('acos', 'acos()', 1, true), k('atan', 'atan()', 1, true), k('|x|', 'abs()', 1, true), k('∛', 'cbrt()', 1, true), k('ⁿ√', 'root(, )', 3, true),
      k('n!', '!', 0, true), k('⌊x⌋', 'floor()', 1, true), k('⌈x⌉', 'ceil()', 1, true), k('mod', 'mod(, )', 3, true), k('e'), k('∞', 'inf'),
    ],
  },
  {
    label: 'αβγ',
    keys: ['alpha', 'beta', 'gamma', 'delta', 'theta', 'lambda', 'mu', 'sigma', 'phi', 'omega', 'tau', 'rho']
      .map((g) => ({ label: { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', phi: 'φ', omega: 'ω', tau: 'τ', rho: 'ρ' }[g]!, insert: g, ariaLabel: g })),
  },
]

const t = (label: string, insert: string, caretBack = 0): MathKey => ({ label, insert, caretBack, tex: true, accent: true })

export const texKeyGroups: MathKeyGroup[] = [
  {
    label: 'TeX',
    keys: [
      t('\\frac{a}{b}', '\\frac{}{}', 3), t('\\sqrt{x}', '\\sqrt{}', 1), t('\\sqrt[n]{x}', '\\sqrt[]{}', 3), t('x^{n}', '^{}', 1), t('x_{n}', '_{}', 1), t('\\left( \\right)', '\\left(  \\right)', 8),
      t('\\sum', '\\sum_{}^{}', 4), t('\\int', '\\int_{}^{} \\, dx', 10), t('\\lim', '\\lim_{x \\to }', 1), t('\\infty', '\\infty'), t('\\pm', '\\pm '), t('\\cdot', '\\cdot '),
      t('\\le', '\\le '), t('\\ge', '\\ge '), t('\\ne', '\\ne '), t('\\approx', '\\approx '), t('\\to', '\\to '), t('\\partial', '\\partial '),
      t('\\vec{v}', '\\vec{}', 1), t('\\overline{x}', '\\overline{}', 1), t('\\binom{n}{k}', '\\binom{}{}', 3), t('\\begin{bmatrix}a\\end{bmatrix}', '\\begin{bmatrix}  \\end{bmatrix}', 15), t('\\in', '\\in '), t('\\mathbb{R}', '\\mathbb{R}'),
    ],
  },
  {
    label: 'f(x)',
    keys: ['sin', 'cos', 'tan', 'ln', 'log', 'exp', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh'].map((f) => t(`\\${f}`, `\\${f} `)),
  },
  {
    label: 'αβγ',
    keys: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'pi', 'sigma', 'phi', 'omega', 'Delta', 'Sigma', 'Omega'].map((g) => ({ label: `\\${g}`, insert: `\\${g} `, tex: true, ariaLabel: g })),
  },
]
</script>

<script setup lang="ts">
/**
 * A field for typing a formula, with its typeset preview as you type and a keyboard of math symbols. In `expr`
 * mode (default) people type the way a calculator or plotter reads it (`2x^2 - sin(x)/3`, `√(1-x²)`); the field
 * parses it, shows where it's wrong, and hands you the tree and its TeX. In `tex` mode they type TeX itself.
 *
 * The keyboard is a panel under the field, opened with the button at its end (or always open with
 * `keyboard="always"`); its keys type at the caret without taking the focus away. Pass `inputmode="none"` to keep
 * a phone's own keyboard away while using it. Other attributes go to the `<input>`, as on `MTextField`.
 *
 * Needs `katex` and its stylesheet for the preview, like `MMath`. Available from the `/math-tex` entry point.
 * Not an M3 spec component.
 *
 * @event update:modelValue The text, on every change
 * @event parsed In `expr` mode, after each change: `{ node, tex, error }` (node null and error set while it doesn't parse)
 */
import { computed, nextTick, ref, watch } from 'vue'
import MTextField from './MTextField.vue'
import { fieldLookBindings, type FieldLookProps } from '../composables/_fieldLayout'
import MIconButton from './MIconButton.vue'
import MIcon from './MIcon.vue'
import MMath from './MMath.vue'
import { useLocale } from '../composables/useLocale'
import { parseMath, mathToTeX, MathExprError, type MathNode, type MathParseOptions } from '../composables/mathExpr'
import { useDebounce } from '../composables/useDebounce'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<FieldLookProps & {
    /** The text (v-model) */
    modelValue: string
    /** Field label */
    label: string
    /** `expr`: an expression the field parses (and you can evaluate or plot); `tex`: TeX, shown as typed */
    mode?: 'expr' | 'tex'
    /** Names kept whole in `expr` mode (`rate` instead of r·a·t·e); see `parseMath` */
    variables?: string[]
    /** Your own functions' names in `expr` mode, so `f(x)` is a call */
    functions?: string[]
    /** The typeset preview under the field */
    preview?: boolean
    /** The symbol keyboard: behind a button at the field's end (default), always open, or none */
    keyboard?: 'toggle' | 'always' | 'none'
    /** Your own keyboard pages, instead of the built-in ones for the mode */
    keys?: MathKeyGroup[]
    /** Field style */
    variant?: 'filled' | 'outlined'
    /** Hint under the field */
    hint?: string
    /** Puts the field in error state; a string is also the message (shown over the parse error) */
    error?: boolean | string
    disabled?: boolean
    /** Placeholder while focused and empty */
    placeholder?: string
  }>(),
  { mode: 'expr', preview: true, keyboard: 'toggle', variant: 'filled' },
)

const emit = defineEmits<{
  'update:modelValue': [string]
  parsed: [{ node: MathNode | null; tex: string; error: MathExprError | null }]
}>()

const locale = useLocale()
const field = ref<InstanceType<typeof MTextField> | null>(null)
const open = ref(props.keyboard === 'always')
watch(() => props.keyboard, (v) => { open.value = v === 'always' })
const page = ref(0)

const groups = computed(() => props.keys ?? (props.mode === 'tex' ? texKeyGroups : exprKeyGroups))
watch(groups, () => { page.value = 0 })

const parsed = computed<{ node: MathNode | null; tex: string; error: MathExprError | null }>(() => {
  const src = props.modelValue ?? ''
  if (props.mode === 'tex') return { node: null, tex: src, error: null }
  if (!src.trim()) return { node: null, tex: '', error: null }
  try {
    const node = parseMath(src, { variables: props.variables, functions: props.functions })
    return { node, tex: mathToTeX(node), error: null }
  } catch (e) {
    return { node: null, tex: '', error: e instanceof MathExprError ? e : new MathExprError(String(e), 0) }
  }
})
watch(parsed, (p) => emit('parsed', p), { immediate: true })

// The parse error waits for a pause in typing: "2 + " is only unfinished while someone is still typing it
const shownError = ref<MathExprError | null>(null)
const { debounced: settle, cancel } = useDebounce((e: MathExprError | null) => { shownError.value = e }, 700)
watch(() => parsed.value.error, (e) => {
  if (!e) { cancel(); shownError.value = null } else settle(e)
}, { immediate: true })

const errorText = computed(() => {
  if (typeof props.error === 'string' && props.error) return props.error
  if (props.error === true) return true
  const e = shownError.value
  return e ? `${locale.mathInvalid}: ${e.message}` : undefined
})

// The last formula that parsed stays in the preview, dimmed, while the current one doesn't
const lastTex = ref('')
watch(() => parsed.value.tex, (tex) => { if (tex || !props.modelValue?.trim()) lastTex.value = tex }, { immediate: true })
const texError = ref(false)

function input(): HTMLInputElement | null {
  return (field.value?.inputEl as HTMLInputElement | null | undefined) ?? null
}

/** Types `text` at the caret (replacing the selection), then puts the caret `caretBack` characters before its end */
function insert(text: string, caretBack = 0) {
  const el = input()
  const value = props.modelValue ?? ''
  const start = el?.selectionStart ?? value.length
  const end = el?.selectionEnd ?? value.length
  const next = value.slice(0, start) + text + value.slice(end)
  emit('update:modelValue', next)
  const caret = start + text.length - caretBack
  nextTick(() => {
    el?.setSelectionRange(caret, caret)
  })
}

function backspace() {
  const el = input()
  const value = props.modelValue ?? ''
  const start = el?.selectionStart ?? value.length
  const end = el?.selectionEnd ?? value.length
  if (start === end && start === 0) return
  const from = start === end ? start - 1 : start
  emit('update:modelValue', value.slice(0, from) + value.slice(end))
  nextTick(() => el?.setSelectionRange(from, from))
}

function moveCaret(by: number) {
  const el = input()
  if (!el) return
  const at = Math.max(0, Math.min(el.value.length, (by < 0 ? el.selectionStart ?? 0 : el.selectionEnd ?? 0) + by))
  el.setSelectionRange(at, at)
}

function pressKey(key: MathKey) {
  insert(key.insert, key.caretBack ?? 0)
}

function toggle() {
  open.value = !open.value
  input()?.focus()
}

defineExpose({
  /** The parsed tree in `expr` mode (null while it doesn't parse) */
  node: computed(() => parsed.value.node),
  /** The TeX shown in the preview */
  tex: computed(() => parsed.value.tex),
  /** The parse error, right away (the field shows it after a pause) */
  error: computed(() => parsed.value.error),
  /** Types text at the caret */
  insert,
  /** Focuses the field */
  focus: () => input()?.focus(),
})
</script>

<template>
  <div class="m3-math-field" v-bind="{ class: $attrs.class, style: $attrs.style as any }">
    <MTextField
      ref="field"
      v-bind="{ ...$attrs, ...fieldLookBindings(props), class: undefined, style: undefined }"
      :model-value="modelValue"
      :label="label"
      :variant="variant"
      :hint="hint"
      :error="errorText"
      :disabled="disabled"
      :placeholder="placeholder"
      autocomplete="off"
      spellcheck="false"
      autocapitalize="off"
      class="font-mono"
      @update:model-value="emit('update:modelValue', $event)"
    >
      <template v-if="keyboard === 'toggle'" #trailing>
        <MIconButton
          icon="function"
          :aria-label="locale.mathKeyboard"
          :aria-expanded="open"
          :checked="open"
          :disabled="disabled"
          @pointerdown.prevent
          @click="toggle"
        />
      </template>
    </MTextField>

    <div
      v-if="preview"
      class="m3-math-field-preview flex min-h-12 items-center overflow-x-auto rounded-md bg-surface-container-low px-4 py-2 text-on-surface"
      :class="parsed.error || texError ? 'opacity-50' : ''"
      aria-live="polite"
    >
      <MMath v-if="mode === 'tex' ? modelValue : lastTex" :tex="mode === 'tex' ? modelValue : lastTex" display class="w-full" @error="texError = !!$event" />
    </div>

    <div
      v-if="open && keyboard !== 'none' && !disabled"
      class="m3-math-keyboard flex flex-col gap-2 rounded-lg bg-surface-container p-2"
      role="group"
      :aria-label="locale.mathKeyboard"
      @pointerdown.prevent
    >
      <div class="flex items-center gap-1">
        <div role="tablist" class="flex gap-1">
          <button
            v-for="(g, i) in groups"
            :key="g.label"
            type="button"
            role="tab"
            :aria-selected="i === page"
            class="h-8 cursor-pointer rounded-full px-3 text-label-large transition-colors"
            :class="i === page ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-on-surface/8'"
            @click="page = i"
          >
            {{ g.label }}
          </button>
        </div>
        <div class="ms-auto flex gap-1">
          <button type="button" class="m3-math-key-aux" :aria-label="locale.mathCaretLeft" @click="moveCaret(-1)">
            <MIcon name="chevron_left" :size="20" />
          </button>
          <button type="button" class="m3-math-key-aux" :aria-label="locale.mathCaretRight" @click="moveCaret(1)">
            <MIcon name="chevron_right" :size="20" />
          </button>
          <button type="button" class="m3-math-key-aux" :aria-label="locale.mathBackspace" @click="backspace">
            <MIcon name="backspace" :size="20" />
          </button>
        </div>
      </div>
      <div class="grid grid-cols-6 gap-1" role="tabpanel">
        <button
          v-for="key in groups[page]?.keys ?? []"
          :key="key.label + key.insert"
          type="button"
          class="m3-math-key"
          :class="key.accent ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container-highest text-on-surface'"
          :aria-label="key.ariaLabel ?? (key.tex ? key.insert.trim() : undefined)"
          @click="pressKey(key)"
        >
          <MMath v-if="key.tex" :tex="key.label" aria-hidden="true" />
          <template v-else>{{ key.label }}</template>
        </button>
      </div>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-math-field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .m3-math-key,
  .m3-math-key-aux {
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    min-width: 0;
    cursor: pointer;
    border-radius: var(--radius-md, 12px);
    font-size: var(--text-title-medium, 1rem);
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .m3-math-key {
    height: 48px;
    overflow: hidden;
  }
  .m3-math-key .katex {
    font-size: 0.95em;
  }
  .m3-math-key-aux {
    width: 40px;
    height: 32px;
    color: var(--color-on-surface-variant);
  }
  /* M3 state layer: the content color at 8% on hover, 10% pressed */
  .m3-math-key::after,
  .m3-math-key-aux::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-color: currentColor;
    opacity: 0;
    transition: opacity 150ms;
    pointer-events: none;
  }
  .m3-math-key:hover::after,
  .m3-math-key-aux:hover::after {
    opacity: 0.08;
  }
  .m3-math-key:active::after,
  .m3-math-key-aux:active::after {
    opacity: 0.1;
  }
  .m3-math-key:focus-visible,
  .m3-math-key-aux:focus-visible {
    outline: 2px solid var(--color-secondary);
    outline-offset: 2px;
  }
}
</style>

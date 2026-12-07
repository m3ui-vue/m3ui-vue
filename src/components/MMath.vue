<script setup lang="ts">
/**
 * A formula, typeset by KaTeX: inline in a sentence or as its own centered block (`display`). Give it TeX
 * (`tex="\frac{a}{b}"`) or a plain expression people type (`expr="x^2/2 + sin x"`, converted with `mathToTeX`).
 * TeX that doesn't parse shows its source in the error color, with KaTeX's message as a tooltip, and fires `error`.
 *
 * Needs `katex` (an optional peer) and its stylesheet: `import 'katex/dist/katex.min.css'`. Renders on the server
 * too. Available from the `/math-tex` entry point. Not an M3 spec component.
 *
 * @event error Emitted with KaTeX's message when the TeX doesn't parse, and with null once it does again
 */
import { computed, watch } from 'vue'
import katex from 'katex'
import { mathToTeX } from '../composables/mathExpr'
import { useLocale } from '../composables/useLocale'

const props = withDefaults(
  defineProps<{
    /** The formula as TeX */
    tex?: string
    /** Or as a plain expression (`2x^2 - sqrt(x)/3`), written as TeX for you; ignored when `tex` is set */
    expr?: string
    /** A block of its own, centered and larger (TeX's display style), instead of inline in the text */
    display?: boolean
    /** Your own TeX macros: `{ '\\R': '\\mathbb{R}' }` */
    macros?: Record<string, string>
    /**
     * What KaTeX writes: the typeset HTML plus hidden MathML for screen readers (default), only HTML, or only
     * MathML (the browser lays it out: no stylesheet or fonts needed, plainer look)
     */
    output?: 'htmlAndMathml' | 'html' | 'mathml'
    /** Equation number or tag shown at the end of a display formula (`\tag`) */
    tag?: string
  }>(),
  { output: 'htmlAndMathml' },
)

const emit = defineEmits<{ error: [message: string | null] }>()
const locale = useLocale()

const source = computed(() => {
  if (props.tex != null) return props.tex
  if (!props.expr?.trim()) return ''
  try {
    return mathToTeX(props.expr)
  } catch {
    return null
  }
})

const rendered = computed<{ html: string; error: string | null }>(() => {
  const tex = source.value
  if (tex == null) return { html: '', error: locale.mathInvalid }
  if (!tex) return { html: '', error: null }
  try {
    const html = katex.renderToString(props.tag ? `${tex} \\tag{${props.tag}}` : tex, {
      displayMode: props.display,
      throwOnError: true,
      output: props.output,
      macros: props.macros ? { ...props.macros } : undefined,
      strict: 'ignore',
      trust: false,
    })
    return { html, error: null }
  } catch (e) {
    return { html: '', error: (e as Error).message.replace(/^KaTeX parse error: /, '') }
  }
})

// Also a formula that's broken from the start
watch(() => rendered.value.error, (e, old) => { if (e || old) emit('error', e) }, { immediate: true })
</script>

<template>
  <component
    :is="display ? 'div' : 'span'"
    class="m3-math"
    :class="display ? 'm3-math-display' : ''"
    :data-error="rendered.error ? '' : undefined"
  >
    <span v-if="rendered.error" class="text-error" :title="rendered.error" role="img" :aria-label="tex ?? expr">{{ tex ?? expr }}</span>
    <span v-else v-html="rendered.html" />
  </component>
</template>

<style>
@layer base {
  .m3-math-display {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
  }
  .m3-math-display .katex-display {
    margin: 0.5em 0;
  }
  [data-math-error] {
    color: var(--color-error);
  }
  .m3-math .katex {
    font-size: 1.15em;
  }
}
</style>

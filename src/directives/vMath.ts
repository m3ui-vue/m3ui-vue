import type { Directive } from 'vue'
import katex from 'katex'

/** Options for `v-math` */
export interface MathOptions {
  /** The formula as TeX; without it, the element's own text is read as TeX */
  tex?: string
  /** A centered block of its own (TeX's display style) */
  display?: boolean
  /** Your own TeX macros */
  macros?: Record<string, string>
}

/** `v-math` value: the TeX, or options; nothing to typeset the element's own text */
export type MathValue = string | MathOptions | null | undefined

const sources = new WeakMap<HTMLElement, string>()

function render(el: HTMLElement, value: MathValue, displayModifier: boolean) {
  const opts: MathOptions = typeof value === 'string' ? { tex: value } : value ?? {}
  if (!sources.has(el)) sources.set(el, el.textContent ?? '')
  const tex = opts.tex ?? sources.get(el)!
  try {
    katex.render(tex, el, {
      displayMode: opts.display ?? displayModifier,
      throwOnError: true,
      macros: opts.macros ? { ...opts.macros } : undefined,
      strict: 'ignore',
    })
    el.removeAttribute('data-math-error')
    el.removeAttribute('title')
  } catch (e) {
    el.textContent = tex
    el.setAttribute('data-math-error', '')
    el.title = (e as Error).message
  }
}

/**
 * Typesets an element's content as TeX with KaTeX: `<span v-math>\frac{a}{b}</span>`, `<p v-math.display="tex" />`
 * or `v-math="{ tex, display: true }"`. A formula that doesn't parse stays as text with the error as its title
 * (`[data-math-error]` gets the error color). Needs `katex` and its stylesheet, like `MMath`. From `/math-tex`.
 */
export const vMath: Directive<HTMLElement, MathValue> = {
  mounted(el, binding) {
    render(el, binding.value, !!binding.modifiers.display)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue || typeof binding.value === 'object') render(el, binding.value, !!binding.modifiers.display)
  },
  getSSRProps() {
    return {}
  },
}

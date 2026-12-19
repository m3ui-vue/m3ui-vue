import { devWarn } from './_devWarn'
// KaTeX plumbing shared by the math family (MMath, v-math in /math-tex) and MMarkdown's `math` mode (/markdown).
// Nothing here imports katex: /math-tex hands its static import over, and /markdown only ever gets KaTeX from a
// loader the app passes (`:math="() => import('katex')"`) or the one /math-tex registers when it's imported, so
// /markdown keeps building in apps that don't have katex installed (the lesson of /pdf and pdf-lib in 1.8.0).

/** The part of KaTeX the library calls */
export interface KatexLike {
  renderToString(tex: string, options?: Record<string, unknown>): string
  render(tex: string, el: HTMLElement, options?: Record<string, unknown>): void
}

/** Something that gives KaTeX: `() => import('katex')` */
export type KatexLoader = () => Promise<KatexLike | { default: KatexLike }>

export interface TexOptions {
  display?: boolean
  macros?: Record<string, string>
  output?: 'htmlAndMathml' | 'html' | 'mathml'
}

/** The options every formula of the library is typeset with */
export function katexOptions(opts: TexOptions = {}): Record<string, unknown> {
  return {
    displayMode: !!opts.display,
    throwOnError: true,
    output: opts.output ?? 'htmlAndMathml',
    macros: opts.macros ? { ...opts.macros } : undefined,
    strict: 'ignore',
    trust: false,
  }
}

/** Typesets TeX: the HTML, or KaTeX's message (without its "KaTeX parse error: " prefix) when it doesn't parse */
export function renderTex(katex: KatexLike, tex: string, opts: TexOptions = {}): { html: string; error: string | null } {
  try {
    return { html: katex.renderToString(tex, katexOptions(opts)), error: null }
  } catch (e) {
    return { html: '', error: (e as Error).message.replace(/^KaTeX parse error: /, '') }
  }
}

let registered: KatexLoader | null = null
const cache = new WeakMap<KatexLoader, Promise<KatexLike | null>>()
let warned = false

/** Called by /math-tex when it's imported: `math` (true) in MMarkdown then uses its KaTeX */
export function registerKatex(loader: KatexLoader) {
  registered = loader
}

/**
 * KaTeX from the given loader, or the one /math-tex registered; null (with one warning per page) when there's none
 * or it fails to load. Each loader runs once.
 */
export function loadKatex(loader?: KatexLoader | null): Promise<KatexLike | null> {
  const use = loader ?? registered
  if (!use) {
    warnOnce()
    return Promise.resolve(null)
  }
  let p = cache.get(use)
  if (!p) {
    p = use().then(
      (m) => ('renderToString' in m ? m : m.default) ?? null,
      () => { warnOnce(); return null },
    )
    cache.set(use, p)
  }
  return p
}

function warnOnce() {
  if (warned) return
  warned = true
  devWarn(
    'MMarkdown',
    "math needs KaTeX: install `katex`, then pass `:math=\"() => import('katex')\"` "
    + "(or import anything from '@m3ui-vue/m3ui-vue/math-tex' and use `math`). Showing the TeX source for now.",
    null,
  )
}

/** Only for tests: forget the registered loader and the warning */
export function _resetKatex() {
  registered = null
  warned = false
}

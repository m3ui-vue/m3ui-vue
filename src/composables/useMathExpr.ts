import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import {
  parseMath, evaluateMath, compileMath, mathToTeX, mathVariables, derivativeMath,
  MathExprError, type MathNode, type MathParseOptions, type MathScope,
} from './mathExpr'

/**
 * A math expression typed by the user, parsed as it changes: the tree, the parse error (with its position) while
 * it's incomplete, its TeX for `MMath`, its variables, and functions to evaluate it. Nothing here throws: an
 * expression that doesn't parse gives `node` null and `error` set, and `evaluate` gives NaN.
 *
 * ```ts
 * const { tex, error, evaluate } = useMathExpr(source, { variables: ['x'] })
 * evaluate({ x: 2 })
 * ```
 */
export function useMathExpr(source: MaybeRefOrGetter<string>, options: MaybeRefOrGetter<MathParseOptions> = {}) {
  const parsed = computed<{ node: MathNode | null; error: MathExprError | null }>(() => {
    const src = toValue(source)
    if (!src.trim()) return { node: null, error: null }
    try {
      return { node: parseMath(src, toValue(options)), error: null }
    } catch (e) {
      return { node: null, error: e instanceof MathExprError ? e : new MathExprError(String(e), 0) }
    }
  })
  const node = computed(() => parsed.value.node)
  const error = computed(() => parsed.value.error)
  const tex = computed(() => (node.value ? mathToTeX(node.value) : ''))
  const variables = computed(() => (node.value ? mathVariables(node.value) : []))

  /** The value with these variables; NaN when it doesn't parse or a name is missing */
  function evaluate(scope: MathScope = {}): number {
    if (!node.value) return NaN
    try {
      return evaluateMath(node.value, scope)
    } catch {
      return NaN
    }
  }

  /** A plain function of `params` (default `['x']`), NaN everywhere when it doesn't compile */
  function compile(params: string[] = ['x'], functions?: Record<string, (...a: number[]) => number>): (...args: number[]) => number {
    if (!node.value) return () => NaN
    try {
      return compileMath(node.value, params, functions)
    } catch {
      return () => NaN
    }
  }

  /** The derivative's tree (null when there's none) */
  function derivative(variable = 'x'): MathNode | null {
    if (!node.value) return null
    try {
      return derivativeMath(node.value, variable)
    } catch {
      return null
    }
  }

  return { node, error, tex, variables, evaluate, compile, derivative }
}

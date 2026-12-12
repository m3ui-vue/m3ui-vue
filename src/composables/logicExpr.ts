// Boolean expressions for MTruthTable (/math): a small parser for what people write in logic class or code
// (`p and not q`, `A ∧ ¬B → C`, `(a || b) && !c`, `x xor y`), an evaluator, symbol-style printing and truth tables.
// No dependency, no eval.

/** A parsed boolean expression */
export type LogicNode =
  | { type: 'var'; name: string }
  | { type: 'const'; value: boolean }
  | { type: 'not'; arg: LogicNode }
  | { type: 'bin'; op: LogicOp; args: [LogicNode, LogicNode] }

export type LogicOp = 'and' | 'or' | 'xor' | 'implies' | 'iff' | 'nand' | 'nor'

/** A parse error: `index` is where in the source it went wrong */
export class LogicExprError extends Error {
  index: number
  constructor(message: string, index: number) {
    super(message)
    this.name = 'LogicExprError'
    this.index = index
  }
}

type Tok = { t: 'id' | 'op' | 'const' | '(' | ')' | 'end'; v: string; i: number }

// Longest first, so `<->` isn't read as `<` then `->`
const SYMBOLS: [string, string][] = [
  ['<->', 'iff'], ['<=>', 'iff'], ['->', 'implies'], ['=>', 'implies'], ['&&', 'and'], ['||', 'or'], ['==', 'iff'],
  ['!=', 'xor'], ['↔', 'iff'], ['⇔', 'iff'], ['≡', 'iff'], ['→', 'implies'], ['⇒', 'implies'], ['⊃', 'implies'],
  ['∧', 'and'], ['&', 'and'], ['·', 'and'], ['*', 'and'], ['∨', 'or'], ['|', 'or'], ['+', 'or'], ['⊕', 'xor'], ['^', 'xor'],
  ['⊻', 'xor'], ['↑', 'nand'], ['↓', 'nor'], ['¬', 'not'], ['!', 'not'], ['~', 'not'], ['\'', 'postnot'],
]
const WORDS: Record<string, string> = {
  and: 'and', or: 'or', not: 'not', xor: 'xor', implies: 'implies', iff: 'iff', nand: 'nand', nor: 'nor', xnor: 'iff',
}
const CONSTS: Record<string, boolean> = { true: true, false: false, '1': true, '0': false, '⊤': true, '⊥': false }

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  outer: while (i < src.length) {
    const ch = src[i]!
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '(' || ch === '[') { out.push({ t: '(', v: '(', i }); i++; continue }
    if (ch === ')' || ch === ']') { out.push({ t: ')', v: ')', i }); i++; continue }
    if (ch === '⊤' || ch === '⊥' || ch === '0' || ch === '1') { out.push({ t: 'const', v: ch, i }); i++; continue }
    for (const [sym, op] of SYMBOLS) {
      if (src.startsWith(sym, i)) { out.push({ t: 'op', v: op, i }); i += sym.length; continue outer }
    }
    const m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i))
    if (m) {
      const low = m[0].toLowerCase()
      if (low in WORDS) out.push({ t: 'op', v: WORDS[low]!, i })
      else if (low === 'true' || low === 'false') out.push({ t: 'const', v: low, i })
      else out.push({ t: 'id', v: m[0], i })
      i += m[0].length
      continue
    }
    throw new LogicExprError(`Unexpected "${ch}"`, i)
  }
  out.push({ t: 'end', v: '', i: src.length })
  return out
}

// Loosest first: iff, implies (right associative), or/nor, xor, and/nand, not
const LEVELS: LogicOp[][] = [['iff'], ['implies'], ['or', 'nor'], ['xor'], ['and', 'nand']]

/** Parses a boolean expression; throws a `LogicExprError` with the position when it can't */
export function parseLogic(src: string): LogicNode {
  const toks = tokenize(src)
  let p = 0
  const peek = () => toks[p]!
  const startsAtom = (t: Tok) => t.t === 'id' || t.t === 'const' || t.t === '('

  function level(n: number): LogicNode {
    if (n === LEVELS.length) return unary()
    const left = level(n + 1)
    const ops = LEVELS[n]!
    if (ops[0] === 'implies') {
      if (peek().t === 'op' && peek().v === 'implies') { p++; return { type: 'bin', op: 'implies', args: [left, level(n)] } }
      return left
    }
    let node = left
    for (;;) {
      const t = peek()
      if (t.t === 'op' && (ops as string[]).includes(t.v)) {
        p++
        node = { type: 'bin', op: t.v as LogicOp, args: [node, level(n + 1)] }
      } else if (ops[0] === 'and' && startsAtom(t)) {
        // Juxtaposition is "and" (`AB + C` in digital logic)
        node = { type: 'bin', op: 'and', args: [node, level(n + 1)] }
      } else return node
    }
  }

  function unary(): LogicNode {
    const t = peek()
    if (t.t === 'op' && t.v === 'not') { p++; return postfix({ type: 'not', arg: unary() }) }
    return postfix(atom())
  }

  function postfix(node: LogicNode): LogicNode {
    while (peek().t === 'op' && peek().v === 'postnot') { p++; node = { type: 'not', arg: node } }
    return node
  }

  function atom(): LogicNode {
    const t = peek()
    if (t.t === 'id') { p++; return { type: 'var', name: t.v } }
    if (t.t === 'const') { p++; return { type: 'const', value: CONSTS[t.v]! } }
    if (t.t === '(') {
      p++
      const inner = level(0)
      if (peek().t !== ')') throw new LogicExprError('Missing ")"', peek().i)
      p++
      return inner
    }
    throw new LogicExprError(t.t === 'end' ? 'Unexpected end' : `Unexpected "${src.slice(t.i, t.i + 1)}"`, t.i)
  }

  if (peek().t === 'end') throw new LogicExprError('Empty expression', 0)
  const node = level(0)
  if (peek().t !== 'end') throw new LogicExprError(`Unexpected "${src.slice(peek().i, peek().i + 1)}"`, peek().i)
  return node
}

const asNode = (e: LogicNode | string) => (typeof e === 'string' ? parseLogic(e) : e)

/** The variables of an expression, in order of appearance */
export function logicVariables(expr: LogicNode | string): string[] {
  const out: string[] = []
  const walk = (n: LogicNode) => {
    if (n.type === 'var') { if (!out.includes(n.name)) out.push(n.name) }
    else if (n.type === 'not') walk(n.arg)
    else if (n.type === 'bin') { walk(n.args[0]); walk(n.args[1]) }
  }
  walk(asNode(expr))
  return out
}

/** Evaluates with the given values; a variable left out throws */
export function evaluateLogic(expr: LogicNode | string, scope: Record<string, boolean>): boolean {
  const n = asNode(expr)
  switch (n.type) {
    case 'const': return n.value
    case 'var':
      if (!(n.name in scope)) throw new LogicExprError(`No value for "${n.name}"`, -1)
      return !!scope[n.name]
    case 'not': return !evaluateLogic(n.arg, scope)
    case 'bin': {
      const a = evaluateLogic(n.args[0], scope)
      const b = evaluateLogic(n.args[1], scope)
      switch (n.op) {
        case 'and': return a && b
        case 'or': return a || b
        case 'xor': return a !== b
        case 'implies': return !a || b
        case 'iff': return a === b
        case 'nand': return !(a && b)
        case 'nor': return !(a || b)
      }
    }
  }
}

const OP_SYMBOL: Record<LogicOp, string> = { and: '∧', or: '∨', xor: '⊕', implies: '→', iff: '↔', nand: '↑', nor: '↓' }
const PREC: Record<LogicOp, number> = { iff: 0, implies: 1, or: 2, nor: 2, xor: 3, and: 4, nand: 4 }

/** Writes an expression with logic symbols (`p ∧ ¬q → r`), with only the parentheses it needs */
export function logicToString(expr: LogicNode | string): string {
  const n = asNode(expr)
  const wrap = (child: LogicNode, prec: number, right = false) => {
    if (child.type !== 'bin') return logicToString(child)
    const cp = PREC[child.op]
    const need = cp < prec || (cp === prec && (right ? child.op !== 'implies' : child.op === 'implies'))
    return need ? `(${logicToString(child)})` : logicToString(child)
  }
  switch (n.type) {
    case 'var': return n.name
    case 'const': return n.value ? '⊤' : '⊥'
    case 'not': return `¬${n.arg.type === 'bin' ? `(${logicToString(n.arg)})` : logicToString(n.arg)}`
    case 'bin': return `${wrap(n.args[0], PREC[n.op])} ${OP_SYMBOL[n.op]} ${wrap(n.args[1], PREC[n.op], true)}`
  }
}

/** The compound parts of an expression, innermost first, ending with the whole (for "step" columns) */
export function logicSubexpressions(expr: LogicNode | string): LogicNode[] {
  const out: LogicNode[] = []
  const seen = new Set<string>()
  const walk = (n: LogicNode) => {
    if (n.type === 'not') walk(n.arg)
    else if (n.type === 'bin') { walk(n.args[0]); walk(n.args[1]) }
    else return
    const key = logicToString(n)
    if (!seen.has(key)) { seen.add(key); out.push(n) }
  }
  walk(asNode(expr))
  return out
}

/** Every combination of values for `count` variables, false first (00, 01, 10, 11) or true first */
export function logicCombinations(count: number, order: 'false-first' | 'true-first' = 'false-first'): boolean[][] {
  const rows: boolean[][] = []
  const total = 2 ** count
  for (let r = 0; r < total; r++) {
    const bits = order === 'false-first' ? r : total - 1 - r
    rows.push(Array.from({ length: count }, (_, i) => ((bits >> (count - 1 - i)) & 1) === 1))
  }
  return rows
}

export interface TruthTable {
  variables: string[]
  /** Each row's inputs (in `variables` order) and the expression's value */
  rows: { values: boolean[]; result: boolean }[]
  /** True in every row, false in every row, or depends */
  kind: 'tautology' | 'contradiction' | 'contingency'
}

/**
 * The truth table of an expression: `truthTable('p -> q')`. `variables` sets their order (and may add ones the
 * expression doesn't use)
 */
export function truthTable(
  expr: LogicNode | string,
  options: { variables?: string[]; order?: 'false-first' | 'true-first' } = {},
): TruthTable {
  const node = asNode(expr)
  const used = logicVariables(node)
  const variables = options.variables ? [...options.variables, ...used.filter((v) => !options.variables!.includes(v))] : used
  const rows = logicCombinations(variables.length, options.order).map((values) => ({
    values,
    result: evaluateLogic(node, Object.fromEntries(variables.map((v, i) => [v, values[i]!]))),
  }))
  const trues = rows.filter((r) => r.result).length
  return { variables, rows, kind: trues === rows.length ? 'tautology' : trues === 0 ? 'contradiction' : 'contingency' }
}

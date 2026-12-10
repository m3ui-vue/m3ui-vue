// Math expressions for the /math entry: a small parser (no eval, no dependency) for what people type in a formula
// field or a plot (`2x^2 - sin(x)/3`, `√(1-x²)`, `|x| + 3!`), an evaluator, a compiler to a plain JS closure for
// plotting, conversion to TeX and back to text, and a symbolic derivative. Not a CAS: no solving, no expanding.

/** A parsed expression */
export type MathNode =
  | { type: 'num'; value: number; raw?: string }
  | { type: 'sym'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^'; args: [MathNode, MathNode]; implicit?: boolean }
  | { type: 'neg'; arg: MathNode }
  | { type: 'call'; name: string; args: MathNode[] }
  | { type: 'fact'; arg: MathNode }

/** A parse error: `index` is where in the source it went wrong */
export class MathExprError extends Error {
  index: number
  constructor(message: string, index: number) {
    super(message)
    this.name = 'MathExprError'
    this.index = index
  }
}

export interface MathParseOptions {
  /**
   * Names kept whole. An unknown multi-letter name that isn't a function or constant is read as a product of
   * single letters (`xy` → x·y, `2ab` → 2·a·b); a name listed here (`rate`, `x1`) stays one variable
   */
  variables?: string[]
  /** Your own functions' names, so `f(x)` is a call and not f·x (give their implementations to `evaluateMath`) */
  functions?: string[]
}

// ─── Built-ins ──────────────────────────────────────────────────────────────────────────────────────────────────

const fact = (n: number): number => {
  if (n < 0 || !Number.isFinite(n)) return NaN
  if (Number.isInteger(n)) {
    if (n > 170) return Infinity
    let r = 1
    for (let i = 2; i <= n; i++) r *= i
    return r
  }
  return gamma(n + 1)
}

// Lanczos approximation, for factorials of non-integers
function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z))
  const g = 7
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  z -= 1
  let x = c[0]!
  for (let i = 1; i < g + 2; i++) x += c[i]! / (z + i)
  const t = z + g + 0.5
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x
}

const gcd = (a: number, b: number): number => {
  a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b))
  while (b) [a, b] = [b, a % b]
  return a
}

/** The functions every expression knows, by name */
export const mathFunctions: Record<string, (...args: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan,
  sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x), cot: (x) => 1 / Math.tan(x),
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  exp: Math.exp, ln: Math.log,
  log: (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b)),
  log2: Math.log2, log10: Math.log10,
  sqrt: Math.sqrt, cbrt: Math.cbrt,
  root: (x, n) => (n! % 2 === 1 && x < 0 ? -((-x) ** (1 / n!)) : x ** (1 / n!)),
  abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round, trunc: Math.trunc,
  min: Math.min, max: Math.max, hypot: Math.hypot,
  mod: (a, b) => ((a % b) + b) % b,
  gcd: (...xs) => xs.reduce((a, b) => gcd(a, b)),
  lcm: (...xs) => xs.reduce((a, b) => Math.abs(a * b) / gcd(a, b)),
  fact, gamma,
  nCr: (n, k) => fact(n) / (fact(k) * fact(n - k)),
  nPr: (n, k) => fact(n) / fact(n - k),
}

/** The constants every expression knows */
export const mathConstants: Record<string, number> = {
  pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI, τ: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2, φ: (1 + Math.sqrt(5)) / 2,
  inf: Infinity, infinity: Infinity, '∞': Infinity,
}

// ─── Tokenizer ──────────────────────────────────────────────────────────────────────────────────────────────────

type Tok =
  | { t: 'num'; v: number; raw: string; i: number }
  | { t: 'id'; v: string; i: number }
  | { t: 'op'; v: string; i: number }
  | { t: 'end'; i: number }

const SUPERSCRIPTS: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }
const OP_ALIASES: Record<string, string> = { '×': '*', '·': '*', '⋅': '*', '∗': '*', '÷': '/', '−': '-', '–': '-', '**': '^', '√': '√', '∛': '∛' }

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]!
    if (/\s/.test(ch)) { i++; continue }
    const start = i
    if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+(?![a-zA-Z]))?/.exec(src.slice(i))
      if (!m || m[0] === '.') throw new MathExprError('Unexpected "."', i)
      out.push({ t: 'num', v: parseFloat(m[0]), raw: m[0], i: start })
      i += m[0].length
      continue
    }
    if (ch in SUPERSCRIPTS) {
      // x² → x^2, x⁻¹ → x^(-1)
      let s = ''
      while (i < src.length && src[i]! in SUPERSCRIPTS) s += SUPERSCRIPTS[src[i++]!]
      if (!/^-?\d+$/.test(s)) throw new MathExprError('Bad exponent', start)
      out.push({ t: 'op', v: '^', i: start })
      if (s.startsWith('-')) out.push({ t: 'op', v: '(', i: start }, { t: 'op', v: '-', i: start }, { t: 'num', v: +s.slice(1), raw: s.slice(1), i: start }, { t: 'op', v: ')', i: start })
      else out.push({ t: 'num', v: +s, raw: s, i: start })
      continue
    }
    if (/[\p{L}_]/u.test(ch) && !(ch in OP_ALIASES)) {
      const m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i))!
      out.push({ t: 'id', v: m[0], i: start })
      i += m[0].length
      continue
    }
    if (src.startsWith('**', i)) { out.push({ t: 'op', v: '^', i }); i += 2; continue }
    if ('+-*/^(),!|[]{}'.includes(ch)) { out.push({ t: 'op', v: ch === '[' || ch === '{' ? '(' : ch === ']' || ch === '}' ? ')' : ch, i }); i++; continue }
    if (ch in OP_ALIASES) { out.push({ t: 'op', v: OP_ALIASES[ch]!, i }); i++; continue }
    if (ch === '∞') { out.push({ t: 'id', v: '∞', i }); i++; continue }
    throw new MathExprError(`Unexpected "${ch}"`, i)
  }
  out.push({ t: 'end', i: src.length })
  return out
}

// ─── Parser ─────────────────────────────────────────────────────────────────────────────────────────────────────
// expr   := term (('+'|'-') term)*
// term   := unary (('*'|'/') unary | implicit-unary)*
// unary  := '-' unary | '+' unary | power
// power  := postfix ('^' unary)?          (right associative; -x^2 = -(x^2), 2^-1 works)
// postfix:= atom '!'*
// atom   := num | name | name '(' args ')' | func atom | '(' expr ')' | '|' expr '|' | '√' atom

/** Parses an expression; throws a `MathExprError` with the position when it can't */
export function parseMath(src: string, options: MathParseOptions = {}): MathNode {
  const toks = tokenize(src)
  const vars = new Set(options.variables ?? [])
  const userFns = new Set(options.functions ?? [])
  let p = 0
  let absDepth = 0
  const peek = () => toks[p]!
  const isOp = (v: string) => { const t = peek(); return t.t === 'op' && t.v === v }
  const expect = (v: string) => {
    if (!isOp(v)) throw new MathExprError(peek().t === 'end' ? `Missing "${v}"` : `Expected "${v}"`, peek().i)
    p++
  }
  const isFn = (name: string) => name in mathFunctions || userFns.has(name)
  const known = (name: string) => vars.has(name) || name in mathConstants || isFn(name) || TEX_GREEK.has(name)

  // Can the next token start an atom (for implicit multiplication: 2x, 2(x), (a)(b), x sin x)?
  function startsAtom(): boolean {
    const t = peek()
    if (t.t === 'num' || t.t === 'id') return true
    if (t.t === 'op') return t.v === '(' || t.v === '√' || t.v === '∛' || (t.v === '|' && absDepth === 0)
    return false
  }

  function expr(): MathNode {
    let left = term()
    while (isOp('+') || isOp('-')) {
      const op = (toks[p++] as { v: '+' | '-' }).v
      left = { type: 'op', op, args: [left, term()] }
    }
    return left
  }

  function term(): MathNode {
    let left = unary()
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (toks[p++] as { v: '*' | '/' }).v
        left = { type: 'op', op, args: [left, unary()] }
      } else if (startsAtom()) {
        left = { type: 'op', op: '*', args: [left, power()], implicit: true }
      } else return left
    }
  }

  function unary(): MathNode {
    if (isOp('-')) { p++; return { type: 'neg', arg: unary() } }
    if (isOp('+')) { p++; return unary() }
    return power()
  }

  function power(): MathNode {
    const base = postfix()
    if (isOp('^')) { p++; return { type: 'op', op: '^', args: [base, unary()] } }
    return base
  }

  function postfix(): MathNode {
    let node = atom()
    while (isOp('!')) { p++; node = { type: 'fact', arg: node } }
    return node
  }

  // A function name followed by a bare argument: `sin x`, `sin 2x`, `ln x^2` (the argument binds like a term
  // without a following function, so `sin x cos x` = sin(x)·cos(x))
  function bareArg(): MathNode {
    let left = power()
    while (startsAtom() && !(peek().t === 'id' && isFn((peek() as { v: string }).v))) {
      left = { type: 'op', op: '*', args: [left, power()], implicit: true }
    }
    return left
  }

  function callOrBare(name: string, at: number): MathNode {
    if (isOp('^') && name in mathFunctions) {
      // sin^2 x = (sin x)^2
      p++
      const exp = postfix()
      const arg = isOp('(') ? parenArgs(name, at)[0]! : bareArg()
      return { type: 'op', op: '^', args: [{ type: 'call', name, args: [arg] }, exp] }
    }
    if (isOp('(')) return { type: 'call', name, args: parenArgs(name, at) }
    // A Greek letter's name that's also a function (gamma), with nothing to apply to: the letter, a variable
    // (MMathField's γ key types `gamma`)
    if (!startsAtom() && TEX_GREEK.has(name)) return { type: 'sym', name }
    if (!startsAtom()) throw new MathExprError(`"${name}" needs an argument`, peek().i)
    return { type: 'call', name, args: [bareArg()] }
  }

  function parenArgs(name: string, at: number): MathNode[] {
    expect('(')
    const args: MathNode[] = []
    if (!isOp(')')) {
      const saved = absDepth
      absDepth = 0
      args.push(expr())
      while (isOp(',')) { p++; args.push(expr()) }
      absDepth = saved
    }
    expect(')')
    if (args.length === 0) throw new MathExprError(`"${name}" needs an argument`, at)
    return args
  }

  function atom(): MathNode {
    const t = peek()
    if (t.t === 'num') { p++; return { type: 'num', value: t.v, raw: t.raw } }
    if (t.t === 'op' && t.v === '(') {
      p++
      const saved = absDepth
      absDepth = 0
      const e = expr()
      absDepth = saved
      expect(')')
      return e
    }
    if (t.t === 'op' && t.v === '|') {
      p++
      absDepth++
      const e = expr()
      absDepth--
      expect('|')
      return { type: 'call', name: 'abs', args: [e] }
    }
    if (t.t === 'op' && (t.v === '√' || t.v === '∛')) {
      p++
      return { type: 'call', name: t.v === '√' ? 'sqrt' : 'cbrt', args: [isOp('(') ? atom() : postfix()] }
    }
    if (t.t === 'id') {
      p++
      const name = t.v
      if (isFn(name)) return callOrBare(name, t.i)
      // x_1, v_max: a subscript keeps the name whole (as Desmos reads it)
      if (known(name) || name.length === 1 || name.includes('_')) return { type: 'sym', name }
      // Unknown multi-letter name: a product of known pieces / single letters (xy → x·y, pix → pi·x, xsin(x) → x·sin(x))
      return splitName(name, t.i)
    }
    if (t.t === 'end') throw new MathExprError(p === 0 ? 'Empty expression' : 'Unexpected end', t.i)
    throw new MathExprError(`Unexpected "${(t as { v: string }).v}"`, t.i)
  }

  function splitName(name: string, at: number): MathNode {
    // Longest known prefix first, else one letter
    const pieces: string[] = []
    let rest = name
    while (rest) {
      let take = 1
      for (let n = rest.length; n > 1; n--) if (known(rest.slice(0, n))) { take = n; break }
      if (/^\p{N}/u.test(rest)) {
        // trailing digits after a letter: x2 → x·2
        const m = /^\p{N}+/u.exec(rest)!
        take = m[0].length
      }
      pieces.push(rest.slice(0, take))
      rest = rest.slice(take)
    }
    // A function among the pieces takes what follows it: xsin(x)
    const last = pieces[pieces.length - 1]!
    let node: MathNode | null = null
    const push = (n: MathNode) => { node = node ? { type: 'op', op: '*', args: [node, n], implicit: true } : n }
    for (let k = 0; k < pieces.length; k++) {
      const piece = pieces[k]!
      if (/^\p{N}+$/u.test(piece)) push({ type: 'num', value: +piece, raw: piece })
      else if (isFn(piece)) {
        if (k !== pieces.length - 1) throw new MathExprError(`"${piece}" needs an argument`, at)
        push(callOrBare(piece, at))
      } else push({ type: 'sym', name: piece })
    }
    void last
    return node!
  }

  const result = expr()
  if (peek().t !== 'end') {
    const t = peek() as { v: string; i: number }
    throw new MathExprError(t.v === ')' ? 'Unmatched ")"' : `Unexpected "${t.v}"`, t.i)
  }
  return result
}

// ─── Evaluation ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Values for an expression's names: numbers for variables, functions for your own functions */
export type MathScope = Record<string, number | ((...args: number[]) => number)>

const asNode = (e: MathNode | string, opts?: MathParseOptions) => (typeof e === 'string' ? parseMath(e, opts) : e)

/** Evaluates an expression (or its source) with the given variables; an unknown name throws */
export function evaluateMath(expr: MathNode | string, scope: MathScope = {}): number {
  const node = asNode(expr, { variables: Object.keys(scope).filter((k) => typeof scope[k] === 'number'), functions: Object.keys(scope).filter((k) => typeof scope[k] === 'function') })
  return compileNode(node, (name) => {
    const v = scope[name]
    return typeof v === 'number' ? () => v : null
  }, scope)()
}

type Thunk = () => number

function compileNode(node: MathNode, lookup: (name: string) => Thunk | null, scope: MathScope = {}): Thunk {
  switch (node.type) {
    case 'num': { const v = node.value; return () => v }
    case 'sym': {
      const got = lookup(node.name)
      if (got) return got
      if (node.name in mathConstants) { const v = mathConstants[node.name]!; return () => v }
      throw new MathExprError(`Unknown "${node.name}"`, -1)
    }
    case 'neg': { const a = compileNode(node.arg, lookup, scope); return () => -a() }
    case 'fact': { const a = compileNode(node.arg, lookup, scope); return () => fact(a()) }
    case 'op': {
      const a = compileNode(node.args[0], lookup, scope)
      const b = compileNode(node.args[1], lookup, scope)
      switch (node.op) {
        case '+': return () => a() + b()
        case '-': return () => a() - b()
        case '*': return () => a() * b()
        case '/': return () => a() / b()
        case '^': {
          // Odd roots of negatives: (-8)^(1/3) = -2, as people expect on a plot
          const exp = node.args[1]
          const oddRoot = exp.type === 'op' && exp.op === '/' && exp.args[0].type === 'num' && exp.args[1].type === 'num'
            && Number.isInteger(exp.args[0].value) && exp.args[1].value % 2 === 1 && exp.args[0].value % 2 === 1
          return oddRoot ? () => { const x = a(), y = b(); return x < 0 ? -((-x) ** y) : x ** y } : () => a() ** b()
        }
      }
    }
    case 'call': {
      const user = scope[node.name]
      const fn = typeof user === 'function' ? user : mathFunctions[node.name]
      if (!fn) throw new MathExprError(`Unknown function "${node.name}"`, -1)
      const args = node.args.map((a) => compileNode(a, lookup, scope))
      if (args.length === 1) { const a0 = args[0]!; return () => fn(a0()) }
      if (args.length === 2) { const a0 = args[0]!, a1 = args[1]!; return () => fn(a0(), a1()) }
      return () => fn(...args.map((a) => a()))
    }
  }
}

/**
 * Compiles an expression to a plain function of the given variables, for evaluating it many times (a plot):
 * `compileMath('x^2 + a', ['x', 'a'])(3, 1) === 10`. Built from closures, never `eval`, so it's CSP safe.
 * `functions` adds your own functions.
 */
export function compileMath(expr: MathNode | string, params: string[] = ['x'], functions: Record<string, (...args: number[]) => number> = {}): (...args: number[]) => number {
  const node = asNode(expr, { variables: params, functions: Object.keys(functions) })
  const slots = params.map(() => 0)
  const index = new Map(params.map((p, i) => [p, i]))
  const thunk = compileNode(node, (name) => {
    const i = index.get(name)
    return i === undefined ? null : () => slots[i]!
  }, { ...Object.fromEntries(params.map((p) => [p, 0])), ...functions })
  return (...args: number[]) => {
    for (let i = 0; i < slots.length; i++) slots[i] = args[i] ?? NaN
    return thunk()
  }
}

/** The names an expression uses that aren't constants or functions (its variables), in order of appearance */
export function mathVariables(expr: MathNode | string): string[] {
  const out: string[] = []
  const walk = (n: MathNode) => {
    if (n.type === 'sym') { if (!(n.name in mathConstants) && !out.includes(n.name)) out.push(n.name) }
    else if (n.type === 'op') n.args.forEach(walk)
    else if (n.type === 'neg' || n.type === 'fact') walk(n.arg)
    else if (n.type === 'call') n.args.forEach(walk)
  }
  walk(asNode(expr))
  return out
}

// ─── Printing ───────────────────────────────────────────────────────────────────────────────────────────────────

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4, fact: 5, atom: 6 } as const
const precOf = (n: MathNode): number =>
  n.type === 'op' ? PREC[n.op] : n.type === 'neg' ? PREC.neg : n.type === 'fact' ? PREC.fact : n.type === 'num' && n.value < 0 ? PREC.neg : PREC.atom

const fmtNum = (v: number) => (Number.isFinite(v) ? String(+v.toPrecision(12)) : v > 0 ? 'inf' : v < 0 ? '-inf' : 'NaN')

/** Prints an expression back as text, with only the parentheses it needs: `2*x^2 - sin(x)` */
export function mathToString(expr: MathNode | string): string {
  const node = asNode(expr)
  const wrap = (n: MathNode, min: number) => (precOf(n) < min ? `(${mathToString(n)})` : mathToString(n))
  switch (node.type) {
    case 'num': return node.raw ?? fmtNum(node.value)
    case 'sym': return node.name
    case 'neg': return `-${wrap(node.arg, PREC.neg)}`
    case 'fact': return `${wrap(node.arg, PREC.atom)}!`
    case 'call': return `${node.name}(${node.args.map((a) => mathToString(a)).join(', ')})`
    case 'op': {
      const [a, b] = node.args
      const p = PREC[node.op]
      if (node.op === '^') return `${wrap(a, PREC.fact)}^${wrap(b, PREC.neg)}`
      const right = node.op === '-' || node.op === '/' ? wrap(b, p + 1) : wrap(b, p)
      return node.op === '*' ? `${wrap(a, p)}*${right}` : node.op === '/' ? `${wrap(a, p)}/${right}` : `${wrap(a, p)} ${node.op} ${right}`
    }
  }
}

const TEX_FNS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan', 'exp', 'ln', 'log', 'min', 'max', 'gcd'])
const TEX_GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'])
const UNICODE_TEX: Record<string, string> = { π: '\\pi', τ: '\\tau', φ: '\\varphi', '∞': '\\infty', θ: '\\theta', α: '\\alpha', β: '\\beta', λ: '\\lambda', μ: '\\mu', σ: '\\sigma', ω: '\\omega' }

function symTeX(name: string): string {
  if (name in UNICODE_TEX) return UNICODE_TEX[name]!
  if (name === 'inf' || name === 'infinity') return '\\infty'
  if (name === 'phi') return '\\varphi'
  if (TEX_GREEK.has(name)) return `\\${name}`
  // x1 → x_{1}, x_max → x_{max}
  const m = /^(\p{L}+?)_?(\p{N}+|_[\p{L}\p{N}]+)$/u.exec(name)
  if (m) { const sub = m[2]!.replace(/^_/, ''); return `${symTeX(m[1]!)}_{${/^\p{N}+$/u.test(sub) ? sub : `\\mathrm{${sub}}`}}` }
  return name.length === 1 ? name : `\\mathrm{${name}}`
}

/** Writes an expression as TeX for `MMath` / KaTeX: fractions, roots, powers, `\sin`, `\left| \right|` */
export function mathToTeX(expr: MathNode | string): string {
  const node = asNode(expr)
  const wrap = (n: MathNode, min: number) => (precOf(n) < min ? `\\left(${mathToTeX(n)}\\right)` : mathToTeX(n))
  switch (node.type) {
    case 'num': {
      const s = node.raw ?? fmtNum(node.value)
      const m = /^(.*?)e([+-]?\d+)$/i.exec(s)
      return m ? `${m[1]} \\times 10^{${+m[2]!}}` : s === 'inf' ? '\\infty' : s
    }
    case 'sym': return symTeX(node.name)
    case 'neg': return `-${wrap(node.arg, PREC.neg)}`
    case 'fact': return `${wrap(node.arg, PREC.atom)}!`
    case 'call': {
      const [a, b] = node.args
      switch (node.name) {
        case 'sqrt': return `\\sqrt{${mathToTeX(a!)}}`
        case 'cbrt': return `\\sqrt[3]{${mathToTeX(a!)}}`
        case 'root': return `\\sqrt[${mathToTeX(b!)}]{${mathToTeX(a!)}}`
        case 'abs': return `\\left|${mathToTeX(a!)}\\right|`
        case 'floor': return `\\left\\lfloor ${mathToTeX(a!)}\\right\\rfloor`
        case 'ceil': return `\\left\\lceil ${mathToTeX(a!)}\\right\\rceil`
        case 'exp': return node.args.length === 1 && precOf(a!) >= PREC.atom && a!.type !== 'call' ? `e^{${mathToTeX(a!)}}` : `\\exp\\left(${mathToTeX(a!)}\\right)`
        case 'log': if (b) return `\\log_{${mathToTeX(b)}}\\left(${mathToTeX(a!)}\\right)`; break
        case 'log2': return `\\log_{2}\\left(${mathToTeX(a!)}\\right)`
        case 'log10': return `\\log_{10}\\left(${mathToTeX(a!)}\\right)`
        case 'fact': return `${wrap(a!, PREC.atom)}!`
        case 'nCr': return `\\binom{${mathToTeX(a!)}}{${mathToTeX(b!)}}`
        case 'asin': return `\\arcsin\\left(${mathToTeX(a!)}\\right)`
        case 'acos': return `\\arccos\\left(${mathToTeX(a!)}\\right)`
        case 'atan': return `\\arctan\\left(${mathToTeX(a!)}\\right)`
      }
      const head = TEX_FNS.has(node.name) ? `\\${node.name}` : `\\operatorname{${node.name}}`
      // sin x for a plain symbol or number, sin(…) otherwise
      if (node.args.length === 1 && TEX_FNS.has(node.name) && (a!.type === 'sym' || (a!.type === 'num' && a!.value >= 0))) return `${head} ${mathToTeX(a!)}`
      return `${head}\\left(${node.args.map((x) => mathToTeX(x)).join(', ')}\\right)`
    }
    case 'op': {
      const [a, b] = node.args
      switch (node.op) {
        case '+': return `${mathToTeX(a)} + ${wrap(b, PREC['+'])}`
        case '-': return `${mathToTeX(a)} - ${wrap(b, PREC['-'] + 1)}`
        case '/': return `\\frac{${mathToTeX(a)}}{${mathToTeX(b)}}`
        case '^': {
          // (sin x)^2 → \sin^{2} x
          if (a.type === 'call' && TEX_FNS.has(a.name) && a.args.length === 1) {
            const inner = a.args[0]!
            const arg = inner.type === 'sym' || inner.type === 'num' ? ` ${mathToTeX(inner)}` : `\\left(${mathToTeX(inner)}\\right)`
            return `\\${a.name}^{${mathToTeX(b)}}${arg}`
          }
          return `${a.type === 'op' && a.op === '/' ? `\\left(${mathToTeX(a)}\\right)` : wrap(a, PREC.fact)}^{${mathToTeX(b)}}`
        }
        case '*': {
          const left = wrap(a, PREC['*'])
          const right = wrap(b, PREC['*'] + (b.type === 'neg' ? 1 : 0))
          // 2x, 2\sin x, x y: juxtapose unless a number follows (2 · 3) or the left side ends in a digit before a number
          const needsDot = b.type === 'num' || (b.type === 'op' && b.op === '^' && b.args[0].type === 'num') || b.type === 'neg' || (b.type === 'fact' && b.arg.type === 'num')
          return needsDot ? `${left} \\cdot ${right}` : `${left}${/[a-zA-Z}]$/.test(left) && /^[a-zA-Z]/.test(right) ? ' ' : ''}${right}`
        }
      }
    }
  }
  return ''
}

// ─── Derivative ─────────────────────────────────────────────────────────────────────────────────────────────────

const num = (value: number): MathNode => ({ type: 'num', value })
const sym = (name: string): MathNode => ({ type: 'sym', name })
const op = (o: '+' | '-' | '*' | '/' | '^', a: MathNode, b: MathNode): MathNode => ({ type: 'op', op: o, args: [a, b] })
const call = (name: string, ...args: MathNode[]): MathNode => ({ type: 'call', name, args })
const isNum = (n: MathNode, v?: number) => n.type === 'num' && (v === undefined || n.value === v)

/** Folds constants and drops the trivial parts (`0 + x`, `1·x`, `x^1`) */
export function simplifyMath(expr: MathNode | string): MathNode {
  const node = asNode(expr)
  switch (node.type) {
    case 'num':
    case 'sym': return node
    case 'neg': {
      const a = simplifyMath(node.arg)
      if (a.type === 'num') return num(-a.value)
      if (a.type === 'neg') return a.arg
      return { type: 'neg', arg: a }
    }
    case 'fact': {
      const a = simplifyMath(node.arg)
      return a.type === 'num' ? num(fact(a.value)) : { type: 'fact', arg: a }
    }
    case 'call': {
      const args = node.args.map(simplifyMath)
      return { type: 'call', name: node.name, args }
    }
    case 'op': {
      const a = simplifyMath(node.args[0])
      const b = simplifyMath(node.args[1])
      if (a.type === 'num' && b.type === 'num') {
        const v = compileNode(op(node.op, a, b), () => null)()
        // Keep exact-looking results only (2/3 stays a fraction)
        if (node.op !== '/' || Number.isInteger(v)) if (Number.isFinite(v) && Math.abs(v) < 1e15) return num(+v.toPrecision(15))
      }
      switch (node.op) {
        case '+':
          if (isNum(a, 0)) return b
          if (isNum(b, 0)) return a
          if (b.type === 'neg') return simplifyMath(op('-', a, b.arg))
          if (b.type === 'num' && b.value < 0) return op('-', a, num(-b.value))
          return op('+', a, b)
        case '-':
          if (isNum(b, 0)) return a
          if (isNum(a, 0)) return simplifyMath({ type: 'neg', arg: b })
          if (b.type === 'neg') return op('+', a, b.arg)
          if (sameNode(a, b)) return num(0)
          return op('-', a, b)
        case '*':
          if (isNum(a, 0) || isNum(b, 0)) return num(0)
          if (isNum(a, 1)) return b
          if (isNum(b, 1)) return a
          if (isNum(a, -1)) return simplifyMath({ type: 'neg', arg: b })
          if (isNum(b, -1)) return simplifyMath({ type: 'neg', arg: a })
          if (a.type === 'neg') return simplifyMath({ type: 'neg', arg: op('*', a.arg, b) })
          if (b.type === 'neg') return simplifyMath({ type: 'neg', arg: op('*', a, b.arg) })
          // constants first: x·3 → 3x; 2·(3x) → 6x
          if (b.type === 'num' && a.type !== 'num') return simplifyMath(op('*', b, a))
          if (a.type === 'num' && b.type === 'op' && b.op === '*' && b.args[0].type === 'num') return simplifyMath(op('*', num(a.value * b.args[0].value), b.args[1]))
          if (sameNode(a, b)) return op('^', a, num(2))
          return op('*', a, b)
        case '/':
          if (isNum(a, 0)) return num(0)
          if (isNum(b, 1)) return a
          if (sameNode(a, b)) return num(1)
          return op('/', a, b)
        case '^':
          if (isNum(b, 0)) return num(1)
          if (isNum(b, 1)) return a
          if (isNum(a, 1)) return num(1)
          if (a.type === 'op' && a.op === '^' && a.args[1].type === 'num' && b.type === 'num') return op('^', a.args[0], num(a.args[1].value * b.value))
          return op('^', a, b)
      }
    }
  }
}

function sameNode(a: MathNode, b: MathNode): boolean {
  if (a.type !== b.type) return false
  switch (a.type) {
    case 'num': return a.value === (b as typeof a).value
    case 'sym': return a.name === (b as typeof a).name
    case 'neg':
    case 'fact': return sameNode(a.arg, (b as typeof a).arg)
    case 'op': return a.op === (b as typeof a).op && sameNode(a.args[0], (b as typeof a).args[0]) && sameNode(a.args[1], (b as typeof a).args[1])
    case 'call': { const c = b as typeof a; return a.name === c.name && a.args.length === c.args.length && a.args.every((x, i) => sameNode(x, c.args[i]!)) }
  }
}

const dependsOn = (n: MathNode, v: string): boolean => mathVariables(n).includes(v)

/**
 * The derivative of an expression with respect to `variable` (default `x`), simplified: `derivativeMath('x^2 sin x')`
 * → `2x·sin(x) + x^2·cos(x)`. Throws for what has no derivative here (`floor`, `!`, your own functions)
 */
export function derivativeMath(expr: MathNode | string, variable = 'x'): MathNode {
  const node = asNode(expr, { variables: [variable] })
  return simplifyMath(d(node, variable))
}

function d(n: MathNode, v: string): MathNode {
  if (!dependsOn(n, v)) return num(0)
  switch (n.type) {
    case 'num': return num(0)
    case 'sym': return num(n.name === v ? 1 : 0)
    case 'neg': return { type: 'neg', arg: d(n.arg, v) }
    case 'fact': throw new MathExprError('No derivative for "!"', -1)
    case 'op': {
      const [a, b] = n.args
      switch (n.op) {
        case '+': return op('+', d(a, v), d(b, v))
        case '-': return op('-', d(a, v), d(b, v))
        case '*': return op('+', op('*', d(a, v), b), op('*', a, d(b, v)))
        case '/': return op('/', op('-', op('*', d(a, v), b), op('*', a, d(b, v))), op('^', b, num(2)))
        case '^':
          if (!dependsOn(b, v)) return op('*', op('*', b, op('^', a, simplifyMath(op('-', b, num(1))))), d(a, v))
          if (!dependsOn(a, v)) return op('*', op('*', n, call('ln', a)), d(b, v))
          // a^b = e^(b ln a)
          return op('*', n, op('+', op('*', d(b, v), call('ln', a)), op('/', op('*', b, d(a, v)), a)))
      }
      break
    }
    case 'call': {
      const a = n.args[0]!
      const da = d(a, v)
      const chain = (outer: MathNode) => op('*', outer, da)
      switch (n.name) {
        case 'sin': return chain(call('cos', a))
        case 'cos': return chain({ type: 'neg', arg: call('sin', a) })
        case 'tan': return chain(op('^', call('sec', a), num(2)))
        case 'sec': return chain(op('*', call('sec', a), call('tan', a)))
        case 'csc': return chain({ type: 'neg', arg: op('*', call('csc', a), call('cot', a)) })
        case 'cot': return chain({ type: 'neg', arg: op('^', call('csc', a), num(2)) })
        case 'asin': case 'arcsin': return chain(op('/', num(1), call('sqrt', op('-', num(1), op('^', a, num(2))))))
        case 'acos': case 'arccos': return chain({ type: 'neg', arg: op('/', num(1), call('sqrt', op('-', num(1), op('^', a, num(2))))) })
        case 'atan': case 'arctan': return chain(op('/', num(1), op('+', num(1), op('^', a, num(2)))))
        case 'sinh': return chain(call('cosh', a))
        case 'cosh': return chain(call('sinh', a))
        case 'tanh': return chain(op('-', num(1), op('^', call('tanh', a), num(2))))
        case 'exp': return chain(call('exp', a))
        case 'ln': return chain(op('/', num(1), a))
        case 'log': {
          const base = n.args[1] ?? num(10)
          return chain(op('/', num(1), op('*', a, call('ln', base))))
        }
        case 'log2': return chain(op('/', num(1), op('*', a, call('ln', num(2)))))
        case 'log10': return chain(op('/', num(1), op('*', a, call('ln', num(10)))))
        case 'sqrt': return chain(op('/', num(1), op('*', num(2), call('sqrt', a))))
        case 'cbrt': return chain(op('/', num(1), op('*', num(3), op('^', call('cbrt', a), num(2)))))
        case 'abs': return chain(call('sign', a))
      }
      throw new MathExprError(`No derivative for "${n.name}"`, -1)
    }
  }
  return num(0)
}

// ─── Numeric helpers ────────────────────────────────────────────────────────────────────────────────────────────

/** The integral of `f` from `a` to `b` (adaptive Simpson); NaN where it doesn't converge */
export function integrate(f: (x: number) => number, a: number, b: number, tolerance = 1e-9): number {
  if (a === b) return 0
  const simpson = (a: number, b: number, fa: number, fm: number, fb: number) => ((b - a) / 6) * (fa + 4 * fm + fb)
  const rec = (a: number, b: number, fa: number, fm: number, fb: number, whole: number, eps: number, depth: number): number => {
    const m = (a + b) / 2
    const lm = (a + m) / 2, rm = (m + b) / 2
    const flm = f(lm), frm = f(rm)
    const left = simpson(a, m, fa, flm, fm), right = simpson(m, b, fm, frm, fb)
    if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps) return left + right + (left + right - whole) / 15
    return rec(a, m, fa, flm, fm, left, eps / 2, depth - 1) + rec(m, b, fm, frm, fb, right, eps / 2, depth - 1)
  }
  const fa = f(a), fb = f(b), fm = f((a + b) / 2)
  return rec(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), tolerance, 40)
}

/** Where `f` crosses zero between `a` and `b` (sampled in `samples` steps, then bisected), in order */
export function findRoots(f: (x: number) => number, a: number, b: number, samples = 400): number[] {
  const roots: number[] = []
  const step = (b - a) / samples
  let x0 = a, y0 = f(a)
  for (let i = 1; i <= samples; i++) {
    const x1 = a + i * step, y1 = f(x1)
    if (y0 === 0) roots.push(x0)
    else if (Number.isFinite(y0) && Number.isFinite(y1) && Math.sign(y0) !== Math.sign(y1) && y1 !== 0) {
      let lo = x0, hi = x1, flo = y0
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2, fm = f(mid)
        if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm } else hi = mid
      }
      const r = (lo + hi) / 2
      // A sign change across a pole (tan x at π/2) isn't a root
      if (Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(y0), Math.abs(y1))) roots.push(r)
    }
    x0 = x1; y0 = y1
  }
  if (y0 === 0 && roots[roots.length - 1] !== x0) roots.push(x0)
  return roots
}

/** The slope of `f` at `x` (central difference) */
export function numericDerivative(f: (x: number) => number, x: number): number {
  const h = 1e-5 * Math.max(1, Math.abs(x))
  return (f(x + h) - f(x - h)) / (2 * h)
}

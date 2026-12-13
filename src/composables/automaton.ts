// Finite automata (DFA / NFA with ε-moves) as plain data, and what a course needs to do with them: run an input
// step by step (the trace MAutomaton animates), accept or reject, the ε-closure, the subset construction, completing
// a DFA with a trap state and minimizing it. Pure functions, no Vue: exported from `/math` beside MAutomaton.

export interface AutomatonState {
  id: string
  /** Shown instead of the id */
  label?: string
  /** An accepting (final) state */
  accept?: boolean
  /** Position in the diagram, px (laid out automatically when missing) */
  x?: number
  y?: number
}

export interface AutomatonTransition {
  from: string
  to: string
  /** The symbol read, several separated by commas (`'0,1'`), or `''` / `'ε'` for an ε-move */
  symbol: string
}

export interface Automaton {
  states: AutomatonState[]
  /** The start state's id */
  start: string | null
  transitions: AutomatonTransition[]
}

export interface AutomatonStep {
  /** Symbols read so far (0 = before reading anything) */
  index: number
  /** The symbol read to get here (null for the first step) */
  symbol: string | null
  /** The active states after reading it (and following ε-moves), sorted as in `states` */
  states: string[]
  /** Indexes (into `transitions`) of the transitions taken on this step, ε-moves included */
  transitions: number[]
}

export interface AutomatonRun {
  /** The input split into symbols */
  symbols: string[]
  /** One step per symbol read, plus the starting one */
  steps: AutomatonStep[]
  /** Whether an accepting state is active after the last symbol */
  accepted: boolean
  /** The step where no state was left active (the run is dead from there on), or -1 */
  deadAt: number
}

export const EPSILON = 'ε'

/** `''`, `ε`, `λ` and `eps` all mean an ε-move */
export function isEpsilon(symbol: string): boolean {
  const s = symbol.trim()
  return s === '' || s === 'ε' || s === 'λ' || s.toLowerCase() === 'eps'
}

/** The symbols of a transition's label: `'a, b'` → `['a', 'b']`; ε-moves come out as `'ε'` */
export function transitionSymbols(symbol: string): string[] {
  if (isEpsilon(symbol)) return [EPSILON]
  const parts = symbol.split(',').map((s) => s.trim())
  // A lone comma is a symbol of its own
  if (parts.every((p) => p === '')) return [',']
  return [...new Set(parts.map((p) => (p === '' ? EPSILON : isEpsilon(p) ? EPSILON : p)))]
}

/** The input alphabet: every symbol used on a transition, sorted, without ε */
export function automatonAlphabet(a: Automaton): string[] {
  const set = new Set<string>()
  for (const t of a.transitions) for (const s of transitionSymbols(t.symbol)) if (s !== EPSILON) set.add(s)
  return [...set].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))
}

/** `'dfa'` when no state has an ε-move or two transitions on the same symbol; `'nfa'` otherwise */
export function automatonKind(a: Automaton): 'dfa' | 'nfa' {
  const seen = new Set<string>()
  for (const t of a.transitions) {
    for (const s of transitionSymbols(t.symbol)) {
      if (s === EPSILON) return 'nfa'
      const key = `${t.from}\u0000${s}`
      if (seen.has(key)) return 'nfa'
      seen.add(key)
    }
  }
  return 'dfa'
}

/** Whether a DFA has a transition from every state on every symbol of `alphabet` (its own by default) */
export function isCompleteAutomaton(a: Automaton, alphabet = automatonAlphabet(a)): boolean {
  if (automatonKind(a) === 'nfa') return false
  const have = new Set<string>()
  for (const t of a.transitions) for (const s of transitionSymbols(t.symbol)) have.add(`${t.from}\u0000${s}`)
  return a.states.every((st) => alphabet.every((s) => have.has(`${st.id}\u0000${s}`)))
}

/** The states reachable from `states` through ε-moves alone (themselves included), with the ε-transitions taken */
export function epsilonClosure(a: Automaton, states: Iterable<string>): { states: Set<string>; transitions: number[] } {
  const out = new Set(states)
  const used: number[] = []
  const stack = [...out]
  while (stack.length) {
    const s = stack.pop()!
    a.transitions.forEach((t, i) => {
      if (t.from !== s || !transitionSymbols(t.symbol).includes(EPSILON)) return
      used.push(i)
      if (!out.has(t.to)) { out.add(t.to); stack.push(t.to) }
    })
  }
  return { states: out, transitions: [...new Set(used)] }
}

const ordered = (a: Automaton, set: Set<string>) => a.states.map((s) => s.id).filter((id) => set.has(id))

/** One step: the states reached from `current` on `symbol`, then their ε-closure, and the transitions taken */
export function automatonStep(a: Automaton, current: Iterable<string>, symbol: string): { states: string[]; transitions: number[] } {
  const from = new Set(current)
  const next = new Set<string>()
  const used: number[] = []
  a.transitions.forEach((t, i) => {
    if (from.has(t.from) && transitionSymbols(t.symbol).includes(symbol)) {
      next.add(t.to)
      used.push(i)
    }
  })
  const closure = epsilonClosure(a, next)
  return { states: ordered(a, closure.states), transitions: [...used, ...closure.transitions.filter((i) => !used.includes(i))] }
}

/**
 * Splits an input into symbols: an array is taken as is; a string with spaces splits on them; otherwise it's read
 * left to right taking the longest symbol of the alphabet that matches there (one character when none does), so
 * multi-character symbols like `a1` or `if` work without separators.
 */
export function tokenizeInput(a: Automaton, input: string | string[]): string[] {
  if (Array.isArray(input)) return input
  const text = input.trim()
  if (!text) return []
  if (/\s/.test(text)) return text.split(/\s+/)
  const alphabet = automatonAlphabet(a).sort((x, y) => y.length - x.length)
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    const hit = alphabet.find((s) => s.length > 1 && text.startsWith(s, i))
    if (hit) { out.push(hit); i += hit.length; continue }
    const ch = String.fromCodePoint(text.codePointAt(i)!)
    out.push(ch)
    i += ch.length
  }
  return out
}

/** Runs the automaton on an input and returns every step (what MAutomaton highlights) and the verdict */
export function runAutomaton(a: Automaton, input: string | string[]): AutomatonRun {
  const symbols = tokenizeInput(a, input)
  const startIds = a.start != null && a.states.some((s) => s.id === a.start) ? [a.start] : []
  const first = epsilonClosure(a, startIds)
  const steps: AutomatonStep[] = [{ index: 0, symbol: null, states: ordered(a, first.states), transitions: first.transitions }]
  let current = steps[0]!.states
  let deadAt = current.length ? -1 : 0
  symbols.forEach((sym, k) => {
    const r = automatonStep(a, current, sym)
    current = r.states
    steps.push({ index: k + 1, symbol: sym, states: r.states, transitions: r.transitions })
    if (!current.length && deadAt < 0) deadAt = k + 1
  })
  const accepting = new Set(a.states.filter((s) => s.accept).map((s) => s.id))
  return { symbols, steps, accepted: current.some((s) => accepting.has(s)), deadAt }
}

/** Whether the automaton accepts the input */
export function acceptsAutomaton(a: Automaton, input: string | string[]): boolean {
  return runAutomaton(a, input).accepted
}

/**
 * A DFA for the same language (subset construction). Each new state stands for a set of the old ones: its `label`
 * lists them (`{q0,q1}`), and its id is `S0`, `S1`… in discovery order from the start. The empty set appears as a
 * trap state only when `trap` is true (otherwise the DFA is left partial). Positions are not kept.
 */
export function determinizeAutomaton(a: Automaton, opts: { trap?: boolean } = {}): Automaton {
  const alphabet = automatonAlphabet(a)
  const name = (set: string[]) => `{${set.map((id) => a.states.find((s) => s.id === id)?.label ?? id).join(',')}}`
  const accepting = new Set(a.states.filter((s) => s.accept).map((s) => s.id))
  const startIds = a.start != null && a.states.some((s) => s.id === a.start) ? [a.start] : []
  const start = ordered(a, epsilonClosure(a, startIds).states)
  const ids = new Map<string, string>()
  const states: AutomatonState[] = []
  const transitions: AutomatonTransition[] = []
  const queue: string[][] = []
  const idOf = (set: string[]) => {
    const key = set.join('\u0000')
    let id = ids.get(key)
    if (!id) {
      id = `S${ids.size}`
      ids.set(key, id)
      states.push({ id, label: set.length ? name(set) : '∅', accept: set.some((s) => accepting.has(s)) })
      queue.push(set)
    }
    return id
  }
  if (!start.length && !opts.trap) return { states: [], start: null, transitions: [] }
  const startId = idOf(start)
  while (queue.length) {
    const set = queue.shift()!
    const from = ids.get(set.join('\u0000'))!
    for (const sym of alphabet) {
      const next = automatonStep(a, set, sym).states
      if (!next.length && !opts.trap) continue
      transitions.push({ from, to: idOf(next), symbol: sym })
    }
  }
  return { states, start: startId, transitions: mergeTransitions(transitions) }
}

/** Transitions between the same two states merged into one, their symbols joined with commas */
export function mergeTransitions(transitions: AutomatonTransition[]): AutomatonTransition[] {
  const map = new Map<string, AutomatonTransition>()
  for (const t of transitions) {
    const key = `${t.from}\u0000${t.to}`
    const prev = map.get(key)
    if (!prev) { map.set(key, { ...t }); continue }
    const syms = [...new Set([...transitionSymbols(prev.symbol), ...transitionSymbols(t.symbol)])]
    prev.symbol = syms.map((s) => (s === EPSILON ? 'ε' : s)).join(',')
  }
  return [...map.values()]
}

/** A DFA with every missing transition sent to a new trap state `trapId` (unchanged when already complete) */
export function completeAutomaton(a: Automaton, opts: { alphabet?: string[]; trapId?: string } = {}): Automaton {
  if (automatonKind(a) === 'nfa') throw new Error('completeAutomaton needs a DFA: determinize it first')
  const alphabet = opts.alphabet ?? automatonAlphabet(a)
  const trap = opts.trapId ?? '∅'
  const have = new Set<string>()
  for (const t of a.transitions) for (const s of transitionSymbols(t.symbol)) have.add(`${t.from}\u0000${s}`)
  const extra: AutomatonTransition[] = []
  for (const st of a.states) for (const s of alphabet) if (!have.has(`${st.id}\u0000${s}`)) extra.push({ from: st.id, to: trap, symbol: s })
  if (!extra.length) return a
  for (const s of alphabet) extra.push({ from: trap, to: trap, symbol: s })
  return {
    states: [...a.states, { id: trap, label: trap }],
    start: a.start,
    transitions: mergeTransitions([...a.transitions, ...extra]),
  }
}

/**
 * The minimal DFA for the same language (Moore's partition refinement): unreachable states dropped, equivalent
 * ones merged. An NFA is determinized first. The result is complete only if `trap` is true; otherwise the trap state
 * the minimization needs is removed again. Ids are `M0`, `M1`… from the start; labels list the merged states.
 */
export function minimizeAutomaton(a: Automaton, opts: { trap?: boolean } = {}): Automaton {
  let dfa = automatonKind(a) === 'nfa' ? determinizeAutomaton(a, { trap: true }) : a
  if (dfa.start == null) return { states: [], start: null, transitions: [] }
  const alphabet = automatonAlphabet(dfa)
  const TRAP = '\u0000trap'
  dfa = completeAutomaton(dfa, { alphabet, trapId: TRAP })
  const delta = new Map<string, string>()
  for (const t of dfa.transitions) for (const s of transitionSymbols(t.symbol)) delta.set(`${t.from}\u0000${s}`, t.to)
  // Reachable states from the start, in discovery order
  const reach: string[] = [dfa.start!]
  for (let i = 0; i < reach.length; i++) {
    for (const s of alphabet) {
      const to = delta.get(`${reach[i]}\u0000${s}`)!
      if (!reach.includes(to)) reach.push(to)
    }
  }
  const accept = new Set(dfa.states.filter((s) => s.accept).map((s) => s.id))
  let block = new Map(reach.map((id) => [id, accept.has(id) ? 1 : 0]))
  for (;;) {
    const sig = new Map<string, number>()
    const next = new Map<string, number>()
    for (const id of reach) {
      const key = [block.get(id), ...alphabet.map((s) => block.get(delta.get(`${id}\u0000${s}`)!))].join(',')
      if (!sig.has(key)) sig.set(key, sig.size)
      next.set(id, sig.get(key)!)
    }
    const same = new Set(next.values()).size === new Set(block.values()).size
    block = next
    if (same) break
  }
  // Blocks renumbered in discovery order from the start
  const order: number[] = []
  for (const id of reach) if (!order.includes(block.get(id)!)) order.push(block.get(id)!)
  const label = (id: string) => (id === TRAP ? '∅' : dfa.states.find((s) => s.id === id)?.label ?? id)
  const members = order.map((b) => reach.filter((id) => block.get(id) === b))
  const isTrap = (m: string[]) => !m.some((id) => accept.has(id)) && alphabet.every((s) => m.includes(delta.get(`${m[0]}\u0000${s}`)!))
  const keep = order.map((_, i) => opts.trap || !isTrap(members[i]!) || i === 0)
  const states: AutomatonState[] = []
  const transitions: AutomatonTransition[] = []
  members.forEach((m, i) => {
    if (!keep[i]) return
    states.push({ id: `M${i}`, label: m.length === 1 ? label(m[0]!) : `{${m.map(label).join(',')}}`, accept: m.some((id) => accept.has(id)) })
    for (const s of alphabet) {
      const j = order.indexOf(block.get(delta.get(`${m[0]}\u0000${s}`)!)!)
      if (keep[j]) transitions.push({ from: `M${i}`, to: `M${j}`, symbol: s })
    }
  })
  return { states, start: 'M0', transitions: mergeTransitions(transitions) }
}

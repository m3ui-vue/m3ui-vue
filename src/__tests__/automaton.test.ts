import { describe, expect, it } from 'vitest'
import {
  acceptsAutomaton,
  automatonAlphabet,
  automatonKind,
  completeAutomaton,
  determinizeAutomaton,
  epsilonClosure,
  isCompleteAutomaton,
  mergeTransitions,
  minimizeAutomaton,
  runAutomaton,
  tokenizeInput,
  transitionSymbols,
  type Automaton,
} from '../composables/automaton'

// Binary numbers divisible by 3
const div3: Automaton = {
  states: [{ id: 'r0', accept: true }, { id: 'r1' }, { id: 'r2' }],
  start: 'r0',
  transitions: [
    { from: 'r0', to: 'r0', symbol: '0' },
    { from: 'r0', to: 'r1', symbol: '1' },
    { from: 'r1', to: 'r2', symbol: '0' },
    { from: 'r1', to: 'r0', symbol: '1' },
    { from: 'r2', to: 'r1', symbol: '0' },
    { from: 'r2', to: 'r2', symbol: '1' },
  ],
}

// Strings over {a,b} ending in "ab"
const endsAb: Automaton = {
  states: [{ id: 'q0' }, { id: 'q1' }, { id: 'q2', accept: true }],
  start: 'q0',
  transitions: [
    { from: 'q0', to: 'q0', symbol: 'a,b' },
    { from: 'q0', to: 'q1', symbol: 'a' },
    { from: 'q1', to: 'q2', symbol: 'b' },
  ],
}

// a* followed by b*, with an ε-move between the two loops
const aStarBStar: Automaton = {
  states: [{ id: 'p', accept: false }, { id: 'q', accept: true }],
  start: 'p',
  transitions: [
    { from: 'p', to: 'p', symbol: 'a' },
    { from: 'p', to: 'q', symbol: 'ε' },
    { from: 'q', to: 'q', symbol: 'b' },
  ],
}

describe('automaton engine', () => {
  it('reads symbols, alphabets and the kind', () => {
    expect(transitionSymbols('a, b')).toEqual(['a', 'b'])
    expect(transitionSymbols('')).toEqual(['ε'])
    expect(transitionSymbols('λ')).toEqual(['ε'])
    expect(transitionSymbols(',')).toEqual([','])
    expect(automatonAlphabet(endsAb)).toEqual(['a', 'b'])
    expect(automatonKind(div3)).toBe('dfa')
    expect(automatonKind(endsAb)).toBe('nfa')
    expect(automatonKind(aStarBStar)).toBe('nfa')
    expect(isCompleteAutomaton(div3)).toBe(true)
  })

  it('runs a DFA step by step', () => {
    const run = runAutomaton(div3, '110')
    expect(run.symbols).toEqual(['1', '1', '0'])
    expect(run.steps.map((s) => s.states)).toEqual([['r0'], ['r1'], ['r0'], ['r0']])
    expect(run.steps[1]!.transitions).toEqual([1])
    expect(run.accepted).toBe(true)
    expect(acceptsAutomaton(div3, '111')).toBe(false) // 7
    expect(acceptsAutomaton(div3, '1001')).toBe(true) // 9
    expect(acceptsAutomaton(div3, '')).toBe(true)
  })

  it('runs an NFA with several active states and dies when none is left', () => {
    const run = runAutomaton(endsAb, 'aab')
    expect(run.steps.map((s) => s.states)).toEqual([['q0'], ['q0', 'q1'], ['q0', 'q1'], ['q0', 'q2']])
    expect(run.accepted).toBe(true)
    expect(acceptsAutomaton(endsAb, 'aba')).toBe(false)
    const dead = runAutomaton(aStarBStar, 'aba')
    expect(dead.deadAt).toBe(3)
    expect(dead.accepted).toBe(false)
  })

  it('follows ε-moves', () => {
    expect([...epsilonClosure(aStarBStar, ['p']).states]).toEqual(['p', 'q'])
    expect(runAutomaton(aStarBStar, '').steps[0]!.states).toEqual(['p', 'q'])
    expect(acceptsAutomaton(aStarBStar, 'aabb')).toBe(true)
    expect(acceptsAutomaton(aStarBStar, 'ba')).toBe(false)
  })

  it('tokenizes multi-character symbols and spaced input', () => {
    const a: Automaton = { states: [{ id: 's' }], start: 's', transitions: [{ from: 's', to: 's', symbol: 'if, x' }] }
    expect(tokenizeInput(a, 'ifxif')).toEqual(['if', 'x', 'if'])
    expect(tokenizeInput(a, 'if x  if')).toEqual(['if', 'x', 'if'])
    expect(tokenizeInput(a, ['x'])).toEqual(['x'])
  })

  it('determinizes by subset construction (same language)', () => {
    const dfa = determinizeAutomaton(endsAb)
    expect(automatonKind(dfa)).toBe('dfa')
    expect(dfa.states.map((s) => s.label)).toEqual(['{q0}', '{q0,q1}', '{q0,q2}'])
    for (const w of ['', 'a', 'ab', 'bab', 'abab', 'aab', 'abb', 'ba']) {
      expect(acceptsAutomaton(dfa, w)).toBe(acceptsAutomaton(endsAb, w))
    }
    const withTrap = determinizeAutomaton(aStarBStar, { trap: true })
    expect(isCompleteAutomaton(withTrap)).toBe(true)
    expect(withTrap.states.some((s) => s.label === '∅')).toBe(true)
  })

  it('completes a partial DFA with a trap state', () => {
    const partial: Automaton = { states: [{ id: 'a', accept: true }], start: 'a', transitions: [{ from: 'a', to: 'a', symbol: '0' }] }
    const full = completeAutomaton(partial, { alphabet: ['0', '1'] })
    expect(full.states.map((s) => s.id)).toEqual(['a', '∅'])
    expect(isCompleteAutomaton(full, ['0', '1'])).toBe(true)
    expect(acceptsAutomaton(full, '01')).toBe(false)
    expect(() => completeAutomaton(endsAb)).toThrow()
  })

  it('minimizes, merging equivalent states and dropping unreachable ones', () => {
    // Accepts strings with at least one 1; q1 and q2 are equivalent, q3 is unreachable
    const a: Automaton = {
      states: [{ id: 'q0' }, { id: 'q1', accept: true }, { id: 'q2', accept: true }, { id: 'q3' }],
      start: 'q0',
      transitions: [
        { from: 'q0', to: 'q0', symbol: '0' },
        { from: 'q0', to: 'q1', symbol: '1' },
        { from: 'q1', to: 'q2', symbol: '0,1' },
        { from: 'q2', to: 'q1', symbol: '0,1' },
        { from: 'q3', to: 'q0', symbol: '0,1' },
      ],
    }
    const min = minimizeAutomaton(a)
    expect(min.states).toHaveLength(2)
    expect(min.states[1]!.label).toBe('{q1,q2}')
    for (const w of ['', '0', '1', '0010', '000']) expect(acceptsAutomaton(min, w)).toBe(acceptsAutomaton(a, w))
    // The NFA ending in "ab" minimizes to 3 states
    expect(minimizeAutomaton(endsAb).states).toHaveLength(3)
    // A trap kept on request
    expect(minimizeAutomaton(aStarBStar, { trap: true }).states).toHaveLength(3)
    expect(minimizeAutomaton(aStarBStar).states).toHaveLength(2)
  })

  it('merges transitions between the same states', () => {
    expect(mergeTransitions([{ from: 'a', to: 'b', symbol: '0' }, { from: 'a', to: 'b', symbol: '1' }])).toEqual([{ from: 'a', to: 'b', symbol: '0,1' }])
  })
})

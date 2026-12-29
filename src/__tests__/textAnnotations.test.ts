import { describe, expect, it } from 'vitest'
import {
  annotationsFromCodePoints, annotationsToCodePoints, layoutAnnotations, paragraphRtl, reanchorAnnotations, snapTextRange,
  stepCharacter, stepWord,
} from '../composables/textAnnotations'

/** The range of a word in a text */
const at = (text: string, word: string) => ({ start: text.indexOf(word), end: text.indexOf(word) + word.length })
const slice = (text: string, r: { start: number; end: number } | null) => r && text.slice(r.start, r.end)

describe('snapTextRange', () => {
  const text = 'Hi Ana López, meet 👩🏽‍💻 and 🇦🇷🇧🇷.\n  Bye'
  it('grows to whole words and drops the spaces around', () => {
    expect(slice(text, snapTextRange(text, 4, 9))).toBe('Ana López')
    expect(slice(text, snapTextRange(text, 9, 4))).toBe('Ana López')
    expect(slice(text, snapTextRange(text, 2, 7))).toBe('Ana')
    expect(slice(text, snapTextRange(text, 4, 9, 'character'))).toBe('na Ló')
  })
  it('never splits an emoji', () => {
    const e = text.indexOf('👩')
    expect(slice(text, snapTextRange(text, e + 1, e + 3, 'character'))).toBe('👩🏽‍💻')
    const f = text.indexOf('🇧🇷')
    expect(slice(text, snapTextRange(text, f + 1, f + 2, 'character'))).toBe('🇧🇷')
  })
  it('gives null for nothing', () => {
    expect(snapTextRange(text, 3, 3)).toBeNull()
    expect(snapTextRange(text, 2, 3)).toBeNull()
    expect(snapTextRange('', 0, 5)).toBeNull()
  })
})

describe('steps', () => {
  it('moves by characters and words', () => {
    const text = 'a👍🏽b two'
    expect(stepCharacter(text, 1, 1)).toBe(5)
    expect(stepCharacter(text, 5, -1)).toBe(1)
    expect(stepCharacter(text, text.length, 1)).toBe(text.length)
    expect(stepCharacter(text, 0, -1)).toBe(0)
    expect(stepWord('one two three', 4, 1, 'end')).toBe(7)
    expect(stepWord('one two three', 6, -1, 'start')).toBe(4)
    expect(stepWord('one two three', 7, -1, 'end')).toBe(3)
    expect(stepWord('one two', 7, 1, 'end')).toBe(7)
  })
  it('reads each paragraph\'s direction', () => {
    const text = '1. Hello שלום\nשלום hello\n123'
    expect(paragraphRtl(text, 3)).toBe(false)
    expect(paragraphRtl(text, 20)).toBe(true)
    expect(paragraphRtl(text, text.length)).toBeNull()
  })
})

describe('reanchorAnnotations', () => {
  const move = (a: string, b: string, ...words: string[]) => {
    const r = reanchorAnnotations(a, b, words.map((w) => ({ id: w, ...at(a, w) })))
    return { kept: r.annotations.map((x) => b.slice(x.start, x.end)), lost: r.lost.map((x) => x.id) }
  }
  it('follows words around an edit', () => {
    expect(move('Ana met Bo in Rome', 'Yesterday Ana finally met Bo in old Rome', 'Ana', 'Bo', 'Rome')).toEqual({ kept: ['Ana', 'Bo', 'Rome'], lost: [] })
  })
  it('stretches and shrinks with what changed inside', () => {
    expect(move('the big old house', 'the big and old house', 'big old')).toEqual({ kept: ['big and old'], lost: [] })
    expect(move('the big old house', 'the big house', 'big old house')).toEqual({ kept: ['big house'], lost: [] })
  })
  it('does not take in text added right next to it', () => {
    expect(move('see Ana now', 'see Mariana Ana Paz now', 'Ana').kept).toEqual(['Ana'])
  })
  it('says which ones are gone', () => {
    expect(move('Ana met Bo', 'Ana met Carl', 'Ana', 'Bo')).toEqual({ kept: ['Ana'], lost: ['Bo'] })
    expect(move('Ana met Bo', '', 'Ana')).toEqual({ kept: [], lost: ['Ana'] })
  })
  it('keeps offsets right across lines, \\r\\n and emoji', () => {
    expect(move('one\r\ntwo Ana\r\nthree\r\nBo 😀 end', 'one\r\nnew line\r\ntwo Ana\r\nBo 😁 end', 'Ana', 'Bo', 'end').kept).toEqual(['Ana', 'Bo', 'end'])
    // 😀 and 😁 share their first half: a range on it is lost, not cut
    expect(move('a 😀 b', 'a 😁 b', '😀')).toEqual({ kept: [], lost: ['😀'] })
  })
  it('is quick with a long text', () => {
    const a = Array.from({ length: 5000 }, (_, i) => `Line ${i} with some words.`).join('\n')
    const b = a.replace('Line 2500 with', 'Line 2500 now with')
    const t = performance.now()
    const r = reanchorAnnotations(a, b, [at(a, 'Line 4000')])
    expect(b.slice(r.annotations[0]!.start, r.annotations[0]!.end)).toBe('Line 4000')
    expect(performance.now() - t).toBeLessThan(500)
  })
  it('keeps the same objects when nothing moved', () => {
    const a = { id: 'x', start: 0, end: 3 }
    expect(reanchorAnnotations('Ana met Bo', 'Ana met Bob', [a]).annotations[0]).toBe(a)
  })
})

it('translates offsets to and from code points', () => {
  const text = '👍 Ana 👩🏽‍💻 Bo'
  const units = [{ id: 'a', ...at(text, 'Ana') }, { id: 'b', ...at(text, 'Bo') }]
  const points = annotationsToCodePoints(text, units)
  const chars = [...text]
  expect(points.map((p) => chars.slice(p.start, p.end).join(''))).toEqual(['Ana', 'Bo'])
  expect(annotationsFromCodePoints(text, points)).toEqual(units)
})

describe('layoutAnnotations', () => {
  it('cuts where ranges start and end, shortest first, a lane each where they overlap', () => {
    const { segments, lanes, overlapping } = layoutAnnotations(20, [{ start: 0, end: 10 }, { start: 2, end: 5 }, { start: 8, end: 12 }, { start: 15, end: 18 }])
    expect(segments.map((s) => [s.start, s.end, s.items])).toEqual([
      [0, 2, [0]], [2, 5, [1, 0]], [5, 8, [0]], [8, 10, [2, 0]], [10, 12, [2]], [12, 15, []], [15, 18, [3]], [18, 20, []],
    ])
    expect(lanes).toEqual([1, 0, 0, 0])
    expect(overlapping).toEqual([true, true, true, false])
  })
  it('handles nothing, and ranges that do not fit the text', () => {
    expect(layoutAnnotations(0, []).segments).toEqual([])
    expect(layoutAnnotations(5, [{ start: 3, end: 9 }, { start: 2, end: 2 }]).segments).toEqual([{ start: 0, end: 5, items: [] }])
  })
})

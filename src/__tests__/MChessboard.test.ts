import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MChessboard from '../components/MChessboard.vue'
import { START_FEN } from '../composables/chess'

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect
const pe = (type: string, x: number, y: number, id = 1, pointerType = 'mouse') =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType, button: 0, bubbles: true })

// ── MChessboard ───────────────────────────────────────────────────────────

function board(props: Record<string, unknown> = {}) {
  const fen = ref((props.modelValue as string) ?? START_FEN)
  const w = mount({
    setup: () => () => h(MChessboard, { ...props, modelValue: fen.value, 'onUpdate:modelValue': (v: string) => (fen.value = v) }),
  }, { attachTo: document.body })
  mounted = w
  const b = w.findComponent(MChessboard)
  return { w, b, fen }
}
const sq = (w: VueWrapper, name: string) => w.get(`[data-square="${name}"]`)

describe('MChessboard', () => {
  it('draws the position with labelled squares', () => {
    const { w } = board()
    expect(w.findAll('[role="gridcell"]')).toHaveLength(64)
    expect(w.findAll('[data-piece]')).toHaveLength(32)
    expect(sq(w, 'e1').attributes('aria-label')).toBe('e1, White king')
    expect(sq(w, 'e4').attributes('aria-label')).toBe('e4, empty')
    // White at the bottom: a8 first
    expect(w.findAll('[role="gridcell"]')[0]!.attributes('data-square')).toBe('a8')
  })

  it('flips with orientation', () => {
    const { w } = board({ orientation: 'black' })
    expect(w.findAll('[role="gridcell"]')[0]!.attributes('data-square')).toBe('h1')
  })

  it('moves by clicking a piece and a legal target, emitting FEN and SAN', async () => {
    const { w, b, fen } = board()
    await sq(w, 'e2').trigger('pointerdown', { button: 0 })
    expect(sq(w, 'e2').attributes('data-selected')).toBe('true')
    expect(sq(w, 'e4').attributes('data-target')).toBe('true')
    expect(sq(w, 'e5').attributes('data-target')).toBeUndefined()
    await sq(w, 'e4').trigger('pointerdown', { button: 0 })
    expect(fen.value).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')
    expect((b.emitted('move')![0]![0] as { move: { san: string } }).move.san).toBe('e4')
    await nextTick()
    expect(sq(w, 'e2').attributes('data-last')).toBe('true')
    expect(sq(w, 'e4').attributes('data-last')).toBe('true')
  })

  it('only lets the playable side pick pieces', async () => {
    const { w } = board({ playable: 'black' })
    await sq(w, 'e2').trigger('pointerdown', { button: 0 })
    expect(sq(w, 'e2').attributes('data-selected')).toBeUndefined()
  })

  it('drags a piece onto a square', async () => {
    const { w, fen } = board()
    const grid = w.get('[role="grid"]').element as HTMLElement
    grid.getBoundingClientRect = () => rect(0, 0, 400, 400)
    const g1 = sq(w, 'g1').element
    // g1 is column 6, row 7 (50px squares)
    g1.dispatchEvent(pe('pointerdown', 325, 375))
    window.dispatchEvent(pe('pointermove', 300, 320))
    window.dispatchEvent(pe('pointermove', 275, 275))
    window.dispatchEvent(pe('pointerup', 275, 275))
    await flushPromises()
    expect(fen.value.split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R')
  })

  it('plays with the keyboard and announces the move', async () => {
    const { w, fen } = board()
    const e2 = sq(w, 'e2')
    await e2.trigger('focus')
    await e2.trigger('keydown', { key: 'Enter' })
    expect(w.text()).toContain('2 moves')
    await e2.trigger('keydown', { key: 'ArrowUp' })
    await sq(w, 'e3').trigger('keydown', { key: 'ArrowUp' })
    await sq(w, 'e4').trigger('keydown', { key: ' ' })
    expect(fen.value.split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR')
    await nextTick()
    expect(w.get('[aria-live]').text()).toBe('e4')
  })

  it('asks for the promotion piece', async () => {
    const { w, fen, b } = board({ modelValue: '7k/P7/8/8/8/8/8/K7 w - - 0 1' })
    await sq(w, 'a7').trigger('pointerdown', { button: 0 })
    await sq(w, 'a8').trigger('pointerdown', { button: 0 })
    expect(w.find('[role="listbox"]').exists()).toBe(true)
    await w.get('[data-promote="n"]').trigger('click')
    expect(fen.value.split(' ')[0]).toBe('N6k/8/8/8/8/8/8/K7')
    expect((b.emitted('move')![0]![0] as { move: { san: string } }).move.san).toBe('a8=N')
  })

  it('reports checkmate and animates an outside move one ply away', async () => {
    const { w, b, fen } = board({ modelValue: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2' })
    await sq(w, 'd8').trigger('pointerdown', { button: 0 })
    await sq(w, 'h4').trigger('pointerdown', { button: 0 })
    expect(b.emitted('game-over')![0]).toEqual(['checkmate'])
    await nextTick()
    expect(sq(w, 'e1').attributes('data-check')).toBe('true')
    // The parent sets a FEN one legal move from a fresh start: highlighted as that move
    fen.value = START_FEN
    await nextTick()
    fen.value = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq - 1 1'
    await nextTick()
    expect(sq(w, 'b1').attributes('data-last')).toBe('true')
    expect(sq(w, 'c3').attributes('data-last')).toBe('true')
  })
})

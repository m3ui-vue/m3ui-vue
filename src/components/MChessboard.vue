<script setup lang="ts">
/**
 * MChessboard — a playable chessboard on the library's own rules engine (`chess.ts`: legal moves, check, checkmate,
 * castling, en passant, promotion). The position is `v-model` as a FEN string. Move by dragging a piece (mouse, pen or
 * finger) or by clicking it and then its target; legal targets show as dots (rings on captures), the last move and a
 * king in check are highlighted, and a pawn reaching the last rank asks which piece to become. Fully keyboard
 * operable: arrows move between squares, Enter or Space picks a piece and drops it, Escape cancels; every move is
 * announced in algebraic notation. `orientation` flips the board; `playable` limits which side the user moves (the
 * other can be moved by your code with `move()` or by changing `v-model`, which also animates when the new FEN is one
 * legal move away). Pieces are the library's own simple drawings; the `piece` slot takes your own. The board sizes to
 * its container's width and stays left-to-right in RTL pages. Not an M3 component.
 *
 * @slot piece Draws a piece (`{ type, color, square }`) instead of the built-in drawing
 * @event update:modelValue The FEN after a move (v-model)
 * @event move Emitted with `{ move, fen }` after every move (the user's or `move()`'s)
 * @event game-over Emitted with the status ('checkmate', 'stalemate' or 'draw') when a move ends the game
 * @event select Emitted with the square of the piece the user picked up, or null when they put it back
 */
import { computed, nextTick, ref, watch } from 'vue'
import MChessPiece from './_MChessPiece.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { useDragPress } from '../composables/_useDragPress'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { playSamples, sampleSpring } from '../composables/_springAnimation'
import { haptic } from '../composables/haptics'
import {
  START_FEN, gameStatus, isValidFen, legalMoves, makeMove, parseFen, squareIndex, squareName, toFen,
  type ChessColor, type ChessMove, type ChessMoveInput, type ChessPieceType, type ChessPosition, type ChessPromotion,
  type ChessSquare, type ChessStatus,
} from '../composables/chess'

const props = withDefaults(
  defineProps<{
    /** The position as FEN (v-model) */
    modelValue?: string
    /** Which side is at the bottom */
    orientation?: 'white' | 'black'
    /** Which side the user may move: 'both', one color, or 'none' (a viewer) */
    playable?: 'both' | 'white' | 'black' | 'none'
    /** Show legal targets of the picked piece */
    showLegalMoves?: boolean
    /** File letters and rank numbers along the edges */
    coordinates?: boolean
    /** Highlight of the last move. Default: the last one made on this board; pass one (or null) to control it */
    lastMove?: { from: ChessSquare; to: ChessSquare } | null
    /** Promote straight to a queen instead of asking */
    autoQueen?: boolean
    /** Light squares: an M3 role or any CSS color */
    lightColor?: string
    /** Dark squares: an M3 role or any CSS color */
    darkColor?: string
    /** Accessible name (default: the locale's "Chessboard") */
    label?: string
  }>(),
  {
    modelValue: START_FEN,
    orientation: 'white',
    playable: 'both',
    showLegalMoves: true,
    coordinates: true,
    lastMove: undefined,
    autoQueen: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [fen: string]
  move: [e: { move: ChessMove; fen: string }]
  'game-over': [status: Exclude<ChessStatus, 'playing' | 'check'>]
  select: [square: ChessSquare | null]
}>()

defineSlots<{ piece?: (p: { type: ChessPieceType; color: ChessColor; square: ChessSquare }) => unknown }>()

const t = useLocale()
const rootEl = ref<HTMLElement | null>(null)

// ── Position ─────────────────────────────────────────────────────────────

const pos = ref<ChessPosition>(parseFen(isValidFen(props.modelValue) ? props.modelValue : START_FEN))
const ownLast = ref<{ from: ChessSquare; to: ChessSquare } | null>(null)
const last = computed(() => (props.lastMove === undefined ? ownLast.value : props.lastMove))
const status = computed(() => gameStatus(pos.value))
/** The FEN this board last emitted, so its own echo through v-model isn't treated as an outside change */
let emitted = ''

watch(() => props.modelValue, (fen) => {
  if (fen === emitted || !isValidFen(fen) || fen === toFen(pos.value)) return
  const next = parseFen(fen)
  // One legal move away: animate it as that move
  const placement = fen.split(' ')[0]
  const move = status.value === 'checkmate' || status.value === 'stalemate' ? undefined
    : legalMoves(pos.value).find((m) => {
      const r = makeMove(pos.value, m)
      return r && toFen(r.position).split(' ')[0] === placement && r.position.turn === next.turn
    })
  pos.value = next
  selected.value = null
  promotion.value = null
  ownLast.value = move ? { from: move.from, to: move.to } : null
  if (move) animateMove(move)
})

const flipped = computed(() => props.orientation === 'black')
/** Board indices (0 = a8) in display order, top-left to bottom-right */
const order = computed(() => {
  const a = Array.from({ length: 64 }, (_, i) => i)
  return flipped.value ? a.reverse() : a
})

const canMove = (color: ChessColor) =>
  props.playable === 'both' || (props.playable === 'white' && color === 'w') || (props.playable === 'black' && color === 'b')
const movable = (i: number) => {
  const p = pos.value.board[i]
  return !!p && p.color === pos.value.turn && canMove(p.color) && status.value !== 'checkmate' && status.value !== 'stalemate'
}

// ── Selection, targets, moving ───────────────────────────────────────────

const selected = ref<ChessSquare | null>(null)
const targets = computed(() => (selected.value ? legalMoves(pos.value, selected.value) : []))
const targetSet = computed(() => new Set(targets.value.map((m) => m.to)))
const promotion = ref<{ from: ChessSquare; to: ChessSquare } | null>(null)
const announcement = ref('')

function select(sq: ChessSquare | null) {
  if (selected.value === sq) return
  selected.value = sq
  emit('select', sq)
}

const colorName = (c: ChessColor) => (c === 'w' ? t.chessWhite : t.chessBlack)
const PIECE_KEYS = { p: 'chessPawn', n: 'chessKnight', b: 'chessBishop', r: 'chessRook', q: 'chessQueen', k: 'chessKing' } as const
const pieceName = (type: ChessPieceType, color: ChessColor) =>
  formatMessage(t.chessPiece, { color: colorName(color), piece: t[PIECE_KEYS[type]] }, t.lang)

function statusText(s: ChessStatus) {
  return s === 'check' ? t.chessCheck : s === 'checkmate' ? t.chessCheckmate : s === 'stalemate' ? t.chessStalemate : s === 'draw' ? t.chessDraw : ''
}

/** Plays a move: on the board, through v-model, and announced */
function commit(input: ChessMoveInput, animate = true): ChessMove | null {
  const r = makeMove(pos.value, input)
  if (!r) return null
  pos.value = r.position
  ownLast.value = { from: r.move.from, to: r.move.to }
  select(null)
  promotion.value = null
  const fen = toFen(r.position)
  emitted = fen
  emit('update:modelValue', fen)
  emit('move', { move: r.move, fen })
  const s = gameStatus(r.position)
  announcement.value = [r.move.san, statusText(s)].filter(Boolean).join('. ')
  if (s === 'checkmate' || s === 'stalemate' || s === 'draw') emit('game-over', s)
  if (animate) animateMove(r.move)
  else if (r.move.castle) animateRook(r.move)
  return r.move
}

/** Tries from → to for the user; asks for the promotion piece when one is needed */
function tryMove(from: ChessSquare, to: ChessSquare, animate = true): boolean {
  const moves = legalMoves(pos.value, from).filter((m) => m.to === to)
  if (!moves.length) return false
  if (moves[0]!.promotion && !props.autoQueen) {
    promotion.value = { from, to }
    selected.value = from
    return true
  }
  commit({ from, to, promotion: 'q' }, animate)
  return true
}

function choosePromotion(piece: ChessPromotion) {
  const p = promotion.value
  if (!p) return
  commit({ ...p, promotion: piece })
  focusSquare(squareIndex(p.to))
}
const promotionEl = ref<HTMLElement | null>(null)
watch(promotion, (p) => { if (p) nextTick(() => promotionEl.value?.querySelector<HTMLElement>('button')?.focus()) })
function onPromotionKey(e: KeyboardEvent, k: number) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const buttons = promotionEl.value?.querySelectorAll<HTMLElement>('button')
  const step = (e.key === 'ArrowDown') === (promotionChoices.value[0]!.row === 0) ? 1 : -1
  buttons?.[(k + step + 4) % 4]?.focus()
}
function cancelPromotion() {
  promotion.value = null
  select(null)
}

// ── Animation: pieces glide from their old square (in square units, so nothing is measured) ──

const pieceEls = new Map<number, HTMLElement>()
function setPieceEl(i: number, el: unknown) {
  if (el) pieceEls.set(i, el as HTMLElement)
  else pieceEls.delete(i)
}

/** Display offset, in squares, of board index `from` relative to `to` */
function squareDelta(from: number, to: number) {
  const s = flipped.value ? -1 : 1
  return { x: ((from % 8) - (to % 8)) * s, y: (Math.floor(from / 8) - Math.floor(to / 8)) * s }
}

function glide(i: number, from: { x: number; y: number }, unit: '%' | 'px' = '%') {
  nextTick(() => {
    const el = pieceEls.get(i)
    if (!el || shouldReduceMotion() || (!from.x && !from.y)) return
    const f = unit === '%' ? 100 : 1
    const samples = sampleSpring(1, 0, 0, DEFAULT_SPATIAL, 0.002)
    playSamples(el, samples, (v) => ({ transform: `translate(${from.x * f * v}${unit}, ${from.y * f * v}${unit})` }))
  })
}

function animateRook(m: ChessMove) {
  const to = squareIndex(m.to)
  const rookFrom = m.castle === 'k' ? to + 1 : to - 2
  const rookTo = m.castle === 'k' ? to - 1 : to + 1
  glide(rookTo, squareDelta(rookFrom, rookTo))
}

function animateMove(m: ChessMove) {
  const from = squareIndex(m.from)
  const to = squareIndex(m.to)
  glide(to, squareDelta(from, to))
  if (m.castle) animateRook(m)
}

// ── Pointer: drag or click ───────────────────────────────────────────────

interface Drag { from: number; wasSelected: boolean; rect: DOMRect }
const dragging = ref<number | null>(null)
const hover = ref<number | null>(null)
let suppressClick = false

function indexAt(x: number, y: number, rect: DOMRect): number {
  const c = Math.floor(((x - rect.left) / rect.width) * 8)
  const r = Math.floor(((y - rect.top) / rect.height) * 8)
  if (c < 0 || c > 7 || r < 0 || r > 7) return -1
  return order.value[r * 8 + c]!
}

const boardEl = ref<HTMLElement | null>(null)
const press = useDragPress<Drag>(rootEl, {
  activate: (p) => {
    dragging.value = p.data.from
    haptic('longPress')
  },
  move: (p) => {
    const el = pieceEls.get(p.data.from)
    if (el) el.style.transform = `translate(${p.x - p.startX}px, ${p.y - p.startY}px) scale(1.12)`
    const i = indexAt(p.x, p.y, p.data.rect)
    hover.value = i >= 0 && targetSet.value.has(squareName(i)) ? i : null
  },
  end: (p, ok) => {
    const from = p.data.from
    const el = pieceEls.get(from)
    const dx = p.x - p.startX
    const dy = p.y - p.startY
    if (el) el.style.transform = ''
    dragging.value = null
    hover.value = null
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    const to = ok ? indexAt(p.x, p.y, p.data.rect) : -1
    if (to >= 0 && to !== from && tryMove(squareName(from), squareName(to), false)) {
      // Lands from where it was dropped
      if (!promotion.value) {
        const cell = p.data.rect.width / 8
        const d = squareDelta(from, to)
        glide(to, { x: d.x * cell + dx, y: d.y * cell + dy }, 'px')
      }
      return
    }
    if (to >= 0 && to !== from) haptic('reject')
    glide(from, { x: dx, y: dy }, 'px')
  },
  release: (p) => {
    // A plain click on the piece that was already picked up puts it back
    if (p.data.wasSelected && !promotion.value) select(null)
  },
})

function onPointerDown(e: PointerEvent, i: number) {
  if (e.button !== 0 || promotion.value) return
  const sq = squareName(i)
  focusIndex.value = i
  if (selected.value && targetSet.value.has(sq)) {
    e.preventDefault()
    tryMove(selected.value, sq)
    return
  }
  if (!movable(i)) {
    select(null)
    return
  }
  const wasSelected = selected.value === sq
  select(sq)
  press.start(e, { from: i, wasSelected, rect: boardEl.value!.getBoundingClientRect() }, { instant: true })
}

function onClickCapture(e: MouseEvent) {
  if (suppressClick) e.stopPropagation()
}

// ── Keyboard: a grid of squares with a roving tabindex ──────────────────

const focusIndex = ref(squareIndex(props.orientation === 'black' ? 'e7' : 'e2'))
const focusVisible = ref(false)
const squareEls = new Map<number, HTMLElement>()
function setSquareEl(i: number, el: unknown) {
  if (el) squareEls.set(i, el as HTMLElement)
  else squareEls.delete(i)
}
function focusSquare(i: number) {
  focusIndex.value = i
  squareEls.get(i)?.focus()
}

function onKeydown(e: KeyboardEvent) {
  if (promotion.value) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancelPromotion()
      focusSquare(focusIndex.value)
    }
    return
  }
  const at = order.value.indexOf(focusIndex.value)
  let r = Math.floor(at / 8)
  let c = at % 8
  const k = e.key
  if (k === 'ArrowUp') r--
  else if (k === 'ArrowDown') r++
  else if (k === 'ArrowLeft') c--
  else if (k === 'ArrowRight') c++
  else if (k === 'Home') c = 0
  else if (k === 'End') c = 7
  else if (k === ' ' || k === 'Enter') {
    e.preventDefault()
    const i = focusIndex.value
    const sq = squareName(i)
    if (selected.value && targetSet.value.has(sq)) tryMove(selected.value, sq)
    else if (selected.value === sq) select(null)
    else if (movable(i)) {
      select(sq)
      const p = pos.value.board[i]!
      announcement.value = formatMessage(t.chessPicked, { piece: pieceName(p.type, p.color), square: sq, count: targets.value.length }, t.lang)
    } else haptic('reject')
    return
  } else if (k === 'Escape' && selected.value) {
    e.preventDefault()
    e.stopPropagation()
    select(null)
    return
  } else return
  e.preventDefault()
  r = Math.min(7, Math.max(0, r))
  c = Math.min(7, Math.max(0, c))
  focusSquare(order.value[r * 8 + c]!)
}

function onSquareFocus(e: FocusEvent, i: number) {
  focusIndex.value = i
  focusVisible.value = (e.target as HTMLElement).matches?.(':focus-visible') ?? true
}

function squareLabel(i: number) {
  const p = pos.value.board[i]
  const sq = squareName(i)
  const content = p ? pieceName(p.type, p.color) : t.chessEmpty
  const extra = selected.value && targetSet.value.has(sq) ? `, ${t.chessTarget}` : ''
  return `${sq}, ${content}${extra}`
}

// ── Look ─────────────────────────────────────────────────────────────────

const checkIndex = computed(() =>
  status.value === 'check' || status.value === 'checkmate'
    ? pos.value.board.findIndex((p) => p?.type === 'k' && p.color === pos.value.turn)
    : -1,
)
const lastSet = computed(() => new Set(last.value ? [squareIndex(last.value.from), squareIndex(last.value.to)] : []))
const isDark = (i: number) => ((i % 8) + Math.floor(i / 8)) % 2 === 1
const ROLES = /^(primary|secondary|tertiary|error|success|warning|info|surface)/
const cssColor = (c: string | undefined) => (c ? (ROLES.test(c) ? `var(--color-${c})` : c) : undefined)
const boardStyle = computed(() => ({
  '--m3-chess-light': cssColor(props.lightColor),
  '--m3-chess-dark': cssColor(props.darkColor),
}))

const promotionChoices = computed(() => {
  const p = promotion.value
  if (!p) return []
  const to = squareIndex(p.to)
  const color = pos.value.board[squareIndex(p.from)]?.color ?? 'w'
  const col = order.value.indexOf(to) % 8
  // The picker hangs from the target square toward the board's middle
  const top = order.value.indexOf(to) < 32
  return (['q', 'n', 'r', 'b'] as const).map((type, k) => ({ type, color, col, row: top ? k : 7 - k }))
})

const turnText = computed(() => {
  const s = statusText(status.value)
  const turn = formatMessage(t.chessTurn, { color: colorName(pos.value.turn) }, t.lang)
  return status.value === 'checkmate' || status.value === 'stalemate' || status.value === 'draw' ? s : s ? `${turn}. ${s}` : turn
})

defineExpose({
  /** Plays a move (squares, SAN or UCI) whatever `playable` says; returns it, or null when illegal */
  move: (input: ChessMoveInput) => commit(input),
  /** The legal moves of the side to move (or of one square) */
  legalMoves: (from?: ChessSquare) => legalMoves(pos.value, from),
  /** Back to the starting position (or `fen`) */
  reset: (fen = START_FEN) => {
    pos.value = parseFen(fen)
    ownLast.value = null
    select(null)
    promotion.value = null
    emitted = toFen(pos.value)
    emit('update:modelValue', emitted)
  },
  status: () => status.value,
})
</script>

<template>
  <div
    ref="rootEl"
    class="m3-chessboard"
    dir="ltr"
    :style="boardStyle"
    @click.capture="onClickCapture"
  >
    <div
      ref="boardEl"
      role="grid"
      :aria-label="label ?? t.chessBoard"
      :aria-description="turnText"
      class="relative grid aspect-square w-full select-none grid-cols-8 grid-rows-8 overflow-hidden rounded-md [-webkit-touch-callout:none]"
      :data-turn="pos.turn"
      :data-status="status"
      @keydown="onKeydown"
      @focusout="focusVisible = false"
    >
      <div v-for="row in 8" :key="row" role="row" class="contents">
        <div
          v-for="i in order.slice((row - 1) * 8, row * 8)"
          :key="i"
          :ref="(el) => setSquareEl(i, el)"
          role="gridcell"
          class="relative outline-none"
          :class="[isDark(i) ? 'm3-chess-dark' : 'm3-chess-light', movable(i) && !promotion ? 'cursor-grab touch-none' : '', selected && targetSet.has(squareName(i)) ? 'cursor-pointer' : '']"
          :tabindex="i === focusIndex ? 0 : -1"
          :aria-label="squareLabel(i)"
          :aria-selected="selected === squareName(i) || undefined"
          :data-square="squareName(i)"
          :data-last="lastSet.has(i) || undefined"
          :data-selected="selected === squareName(i) || undefined"
          :data-target="(selected && targetSet.has(squareName(i))) || undefined"
          :data-check="i === checkIndex || undefined"
          @pointerdown="onPointerDown($event, i)"
          @focus="onSquareFocus($event, i)"
        >
          <span v-if="lastSet.has(i)" aria-hidden="true" class="absolute inset-0 bg-tertiary/35" />
          <span v-if="selected === squareName(i)" aria-hidden="true" class="absolute inset-0 bg-secondary/45" />
          <span v-if="i === checkIndex" aria-hidden="true" class="m3-chess-check absolute inset-0" />
          <span v-if="hover === i" aria-hidden="true" class="absolute inset-0 shadow-[inset_0_0_0_4px_var(--color-on-surface)] opacity-60" />
          <!-- Coordinates on the bottom row and the first column -->
          <template v-if="coordinates">
            <span
              v-if="order.indexOf(i) >= 56"
              aria-hidden="true"
              class="pointer-events-none absolute bottom-0.5 end-1 text-[clamp(8px,2.2cqw,13px)] font-medium leading-none"
              :class="isDark(i) ? 'm3-chess-on-dark' : 'm3-chess-on-light'"
            >{{ 'abcdefgh'[i % 8] }}</span>
            <span
              v-if="order.indexOf(i) % 8 === 0"
              aria-hidden="true"
              class="pointer-events-none absolute start-1 top-0.5 text-[clamp(8px,2.2cqw,13px)] font-medium leading-none"
              :class="isDark(i) ? 'm3-chess-on-dark' : 'm3-chess-on-light'"
            >{{ 8 - Math.floor(i / 8) }}</span>
          </template>
          <span
            v-if="pos.board[i]"
            :ref="(el) => setPieceEl(i, el)"
            aria-hidden="true"
            class="absolute inset-[6%] block will-change-transform"
            :class="dragging === i ? 'z-20 cursor-grabbing' : 'z-10'"
            :data-piece="pos.board[i]!.color + pos.board[i]!.type"
          >
            <slot name="piece" :type="pos.board[i]!.type" :color="pos.board[i]!.color" :square="squareName(i)">
              <MChessPiece :type="pos.board[i]!.type" :color="pos.board[i]!.color" />
            </slot>
          </span>
          <span
            v-if="showLegalMoves && selected && targetSet.has(squareName(i))"
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 z-[15] grid place-items-center"
          >
            <span v-if="pos.board[i] || (pos.enPassant === squareName(i) && pos.board[squareIndex(selected)]?.type === 'p')" class="size-[86%] rounded-full border-[0.45em] border-on-surface/25" data-capture />
            <span v-else class="size-[30%] rounded-full bg-on-surface/25" data-dot />
          </span>
          <span v-if="focusVisible && focusIndex === i" aria-hidden="true" class="pointer-events-none absolute inset-0 z-30 shadow-[inset_0_0_0_3px_var(--color-secondary)]" data-chess-focus />
        </div>
      </div>

      <!-- Promotion picker over the target column -->
      <div v-if="promotion" class="absolute inset-0 z-40 bg-scrim/32" @pointerdown.self="cancelPromotion" />
      <div
        v-if="promotion"
        ref="promotionEl"
        role="listbox"
        :aria-label="t.chessPromote"
        class="absolute z-50 flex flex-col overflow-hidden rounded-md bg-surface-container-high shadow-elevation-3"
        :class="promotionChoices[0]!.row === 0 ? 'top-0' : 'bottom-0 flex-col-reverse'"
        :style="{ left: `${promotionChoices[0]!.col * 12.5}%`, width: '12.5%' }"
      >
        <button
          v-for="(c, k) in promotionChoices"
          :key="c.type"
          type="button"
          role="option"
          :aria-selected="false"
          :aria-label="pieceName(c.type, c.color)"
          class="relative aspect-square w-full p-[6%] outline-none hover:bg-on-surface/8 focus-visible:shadow-[inset_0_0_0_3px_var(--color-secondary)]"
          :data-promote="c.type"
          @click="choosePromotion(c.type)"
          @keydown="onPromotionKey($event, k)"
        >
          <slot name="piece" :type="c.type" :color="c.color" square="">
            <MChessPiece :type="c.type" :color="c.color" />
          </slot>
        </button>
      </div>
    </div>
    <div class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  </div>
</template>

<style>
@layer base {
  .m3-chessboard {
    container-type: inline-size;
    width: 100%;
    max-width: 640px;
    --m3-chess-light: color-mix(in srgb, var(--color-primary-container) 45%, var(--color-surface-container-lowest));
    --m3-chess-dark: color-mix(in srgb, var(--color-primary) 62%, var(--color-surface-container));
  }
  .m3-chess-light { background: var(--m3-chess-light); }
  .m3-chess-dark { background: var(--m3-chess-dark); }
  .m3-chess-on-light { color: var(--m3-chess-dark); }
  .m3-chess-on-dark { color: var(--m3-chess-light); }
  .m3-chess-check {
    background: radial-gradient(circle, color-mix(in srgb, var(--color-error) 85%, transparent) 0%, color-mix(in srgb, var(--color-error) 40%, transparent) 45%, transparent 72%);
  }
}
</style>

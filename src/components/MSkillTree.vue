<script lang="ts">
import type { ShapeName } from './MShape.vue'

/** A node of `MSkillTree` */
export interface SkillTreeNode {
  id: string
  label: string
  description?: string
  /** Material Symbols icon name */
  icon?: string
  /** Column, in grid units (fractions allowed) */
  x: number
  /** Row, in grid units */
  y: number
  /** Ids of the nodes that must be unlocked first (all of them) */
  requires?: string[]
  /** Points one rank costs (default 1) */
  cost?: number
  /** Ranks the node can take (default 1) */
  maxRank?: number
  /** Unlocked color: an M3 role or any CSS color (default the tree's `color`) */
  color?: string
  /** M3 expressive shape of the node (default the tree's `shape`) */
  shape?: ShapeName
}

export type SkillTreeNodeState = 'locked' | 'available' | 'unlocked' | 'maxed'
</script>

<script setup lang="ts">
/**
 * MSkillTree — a talent tree: nodes placed on a grid, joined to their prerequisites. A node is locked until all the
 * nodes it requires are unlocked, available once they are (and there are points to spend), unlocked after spending
 * on it, maxed at its last rank. Clicking (or Enter / Space on) an available node spends its cost: the node springs,
 * bursts, and the line from its prerequisites lights up. Each node has a rich tooltip with its description, rank, cost
 * and missing requirements. Large trees pan and zoom (MZoomable: drag, pinch, Ctrl + wheel, the corner buttons) and
 * fit the view at first. Keyboard: Tab into the tree, arrows jump to the nearest node in that direction (the view
 * follows), Enter or Space unlocks, Delete refunds with `refundable`. Ranks are `v-model` (`{ [id]: rank }`) and the
 * points left are `v-model:points`. Laid out physically (not mirrored in RTL), like a diagram. Not an M3 component.
 *
 * @slot node Content of a node (`{ node, state, rank }`) instead of its icon
 * @slot tooltip Tooltip content (`{ node, state, rank, missing }`) instead of the built-in one
 * @event update:modelValue The ranks after an unlock or refund (v-model)
 * @event update:points The points left (v-model:points)
 * @event unlock Emitted with `{ node, rank }` after a rank is bought
 * @event refund Emitted with `{ node, rank }` after a rank is refunded
 * @event reject Emitted with `{ node, reason }` when a locked or maxed node, or one the points don't cover, is clicked
 */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import MZoomable from './MZoomable.vue'
import MShape from './MShape.vue'
import MIcon from './MIcon.vue'
import MTooltip from './MTooltip.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { resolveColor } from '../composables/_gameMotion'
import { playBurst } from '../composables/_gameBurst'
import { haptic } from '../composables/haptics'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    nodes: SkillTreeNode[]
    /** Ranks bought, by node id (v-model) */
    modelValue?: Record<string, number>
    /** Points left to spend (v-model:points). Unset: unlimited */
    points?: number
    /** Px between grid units */
    spacing?: number
    /** Node size in px */
    nodeSize?: number
    /** Unlocked color: an M3 role or any CSS color */
    color?: string
    /** Node shape (M3 expressive shapes) */
    shape?: ShapeName
    /** Allow refunding a rank (right click, Delete / Backspace) when no unlocked node depends on it */
    refundable?: boolean
    /** No buying or refunding */
    readonly?: boolean
    /** Pan and zoom the tree (off: it's drawn at its size and scrolls with the page) */
    zoomable?: boolean
    /** Accessible name (default: the locale's "Skill tree") */
    label?: string
  }>(),
  { modelValue: () => ({}), points: undefined, spacing: 96, nodeSize: 56, color: 'primary', shape: 'Cookie6Sided', refundable: false, readonly: false, zoomable: true },
)

const emit = defineEmits<{
  'update:modelValue': [ranks: Record<string, number>]
  'update:points': [points: number]
  unlock: [e: { node: SkillTreeNode; rank: number }]
  refund: [e: { node: SkillTreeNode; rank: number }]
  reject: [e: { node: SkillTreeNode; reason: 'locked' | 'maxed' | 'points' }]
}>()

defineSlots<{
  node?: (p: { node: SkillTreeNode; state: SkillTreeNodeState; rank: number }) => unknown
  tooltip?: (p: { node: SkillTreeNode; state: SkillTreeNodeState; rank: number; missing: SkillTreeNode[] }) => unknown
}>()

const t = useLocale()
const byId = computed(() => new Map(props.nodes.map((n) => [n.id, n])))
const rankOf = (n: SkillTreeNode) => Math.max(0, props.modelValue[n.id] ?? 0)
const maxOf = (n: SkillTreeNode) => Math.max(1, n.maxRank ?? 1)
const costOf = (n: SkillTreeNode) => Math.max(0, n.cost ?? 1)
const missingOf = (n: SkillTreeNode) => (n.requires ?? []).map((id) => byId.value.get(id)).filter((r): r is SkillTreeNode => !!r && rankOf(r) < 1)
const affordable = (n: SkillTreeNode) => props.points === undefined || props.points >= costOf(n)

function stateOf(n: SkillTreeNode): SkillTreeNodeState {
  const r = rankOf(n)
  if (r >= maxOf(n)) return 'maxed'
  if (r > 0) return 'unlocked'
  return missingOf(n).length ? 'locked' : 'available'
}
/** Can buy a rank right now */
const buyable = (n: SkillTreeNode) => !props.readonly && stateOf(n) !== 'locked' && stateOf(n) !== 'maxed' && affordable(n)

// ── Geometry ─────────────────────────────────────────────────────────────

const pad = computed(() => props.nodeSize)
const minX = computed(() => Math.min(0, ...props.nodes.map((n) => n.x)))
const minY = computed(() => Math.min(0, ...props.nodes.map((n) => n.y)))
const cx = (n: SkillTreeNode) => pad.value + (n.x - minX.value) * props.spacing
const cy = (n: SkillTreeNode) => pad.value + (n.y - minY.value) * props.spacing
const width = computed(() => (props.nodes.length ? Math.max(...props.nodes.map(cx)) : 0) + pad.value)
const height = computed(() => (props.nodes.length ? Math.max(...props.nodes.map(cy)) : 0) + pad.value)

const edges = computed(() => {
  const out: { key: string; from: SkillTreeNode; to: SkillTreeNode; lit: boolean; ready: boolean }[] = []
  for (const n of props.nodes) {
    for (const id of n.requires ?? []) {
      const from = byId.value.get(id)
      if (!from) continue
      const fromOn = rankOf(from) > 0
      out.push({ key: `${id}>${n.id}`, from, to: n, lit: fromOn && rankOf(n) > 0, ready: fromOn && rankOf(n) === 0 })
    }
  }
  return out
})

/** A gentle S-curve between two nodes (straight when aligned) */
function edgePath(a: SkillTreeNode, b: SkillTreeNode) {
  const x1 = cx(a), y1 = cy(a), x2 = cx(b), y2 = cy(b)
  if (x1 === x2 || y1 === y2) return `M${x1} ${y1} L${x2} ${y2}`
  const my = (y1 + y2) / 2
  return Math.abs(y2 - y1) >= Math.abs(x2 - x1)
    ? `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`
    : `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`
}

const colorsOf = (n: SkillTreeNode) => resolveColor(n.color ?? props.color)!

// ── Buying and refunding ─────────────────────────────────────────────────

const nodeEls = new Map<string, HTMLElement>()
const edgeEls = new Map<string, SVGPathElement>()
let anims: Animation[] = []
const announcement = ref('')

function lightEdges(n: SkillTreeNode) {
  if (shouldReduceMotion()) return
  for (const id of n.requires ?? []) {
    const el = edgeEls.get(`${id}>${n.id}`)
    if (!el?.animate) continue
    const len = typeof el.getTotalLength === 'function' ? el.getTotalLength() || 200 : 200
    const a = el.animate([{ strokeDasharray: `${len}`, strokeDashoffset: `${len}` }, { strokeDasharray: `${len}`, strokeDashoffset: '0' }], { duration: 420, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
    a.finished.catch(() => {})
    anims.push(a)
  }
}

function buy(n: SkillTreeNode) {
  const s = stateOf(n)
  if (props.readonly) return
  if (s === 'locked' || s === 'maxed' || !affordable(n)) {
    emit('reject', { node: n, reason: s === 'locked' ? 'locked' : s === 'maxed' ? 'maxed' : 'points' })
    announcement.value = s === 'locked'
      ? formatMessage(t.skillTreeRequires, { names: missingOf(n).map((m) => m.label).join(', ') }, t.lang)
      : s === 'maxed' ? t.skillTreeMaxed : t.skillTreeNotEnough
    haptic('reject')
    const el = nodeEls.get(n.id)?.querySelector('[data-burst-pop]')
    if (el && (el as HTMLElement).animate && !shouldReduceMotion()) {
      ;(el as HTMLElement).animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: 240 }).finished.catch(() => {})
    }
    return
  }
  const rank = rankOf(n) + 1
  emit('update:modelValue', { ...props.modelValue, [n.id]: rank })
  if (props.points !== undefined) emit('update:points', props.points - costOf(n))
  emit('unlock', { node: n, rank })
  haptic('confirm')
  announcement.value = formatMessage(t.skillTreeUnlockedMsg, { name: n.label, rank, max: maxOf(n) }, t.lang)
  nextTick(() => {
    anims.push(...playBurst(nodeEls.get(n.id), { distance: props.nodeSize * 0.7 }))
    if (rank === 1) lightEdges(n)
  })
}

/** Unlocked nodes that need `n` (refunding its last rank would orphan them) */
const dependents = (n: SkillTreeNode) => props.nodes.filter((m) => rankOf(m) > 0 && (m.requires ?? []).includes(n.id))

function refund(n: SkillTreeNode) {
  const r = rankOf(n)
  if (!props.refundable || props.readonly || r < 1 || (r === 1 && dependents(n).length)) {
    if (props.refundable && r === 1) haptic('reject')
    return
  }
  const next = { ...props.modelValue }
  if (r === 1) delete next[n.id]
  else next[n.id] = r - 1
  emit('update:modelValue', next)
  if (props.points !== undefined) emit('update:points', props.points + costOf(n))
  emit('refund', { node: n, rank: r - 1 })
  announcement.value = formatMessage(t.skillTreeRefunded, { name: n.label }, t.lang)
}

function onContextMenu(e: MouseEvent, n: SkillTreeNode) {
  if (!props.refundable || props.readonly) return
  e.preventDefault()
  refund(n)
}

// ── Keyboard: a roving tabindex, arrows to the nearest node that way ────

const zoomEl = ref<InstanceType<typeof MZoomable> | null>(null)
const focusId = ref<string | null>(null)
const tabId = computed(() => focusId.value ?? (props.nodes.find((n) => stateOf(n) === 'available') ?? props.nodes[0])?.id)

function nearest(from: SkillTreeNode, dx: number, dy: number) {
  let best: SkillTreeNode | null = null
  let bestScore = Infinity
  for (const n of props.nodes) {
    if (n === from) continue
    const vx = n.x - from.x
    const vy = n.y - from.y
    const along = vx * dx + vy * dy
    if (along <= 0.01) continue
    const across = Math.abs(vx * dy - vy * dx)
    // Trees are laid out in rows: up / down go to the nearest row first, left / right stay in the row first
    const score = dy ? along * 10 + across : across * 10 + along
    if (score < bestScore) { bestScore = score; best = n }
  }
  return best
}

function onKeydown(e: KeyboardEvent, n: SkillTreeNode) {
  const dirs: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
  const d = dirs[e.key]
  if (d) {
    e.preventDefault()
    // MZoomable pans on arrows: here they move between nodes
    e.stopPropagation()
    const next = nearest(n, d[0], d[1])
    if (next) focusNode(next)
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    e.stopPropagation()
    buy(n)
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && props.refundable) {
    e.preventDefault()
    refund(n)
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    const list = [...props.nodes].sort((a, b) => a.y - b.y || a.x - b.x)
    const target = e.key === 'Home' ? list[0] : list[list.length - 1]
    if (target) focusNode(target)
  }
}

function focusNode(n: SkillTreeNode) {
  focusId.value = n.id
  const el = nodeEls.get(n.id)?.querySelector<HTMLElement>('button')
  el?.focus({ preventScroll: true })
  if (props.zoomable) zoomEl.value?.panTo({ x: cx(n), y: cy(n) })
}

// ── Texts ────────────────────────────────────────────────────────────────

const stateText = (s: SkillTreeNodeState) =>
  s === 'locked' ? t.skillTreeLocked : s === 'available' ? t.skillTreeAvailable : s === 'maxed' ? t.skillTreeMaxed : t.skillTreeUnlocked
const rankText = (n: SkillTreeNode) => formatMessage(t.skillTreeRank, { rank: rankOf(n), max: maxOf(n) }, t.lang)
const costText = (n: SkillTreeNode) => formatMessage(t.skillTreeCost, { count: costOf(n) }, t.lang)
function nodeLabel(n: SkillTreeNode) {
  const s = stateOf(n)
  const parts = [n.label, stateText(s)]
  if (maxOf(n) > 1) parts.push(rankText(n))
  if (s !== 'maxed') parts.push(costText(n))
  const missing = missingOf(n)
  if (missing.length) parts.push(formatMessage(t.skillTreeRequires, { names: missing.map((m) => m.label).join(', ') }, t.lang))
  return parts.join(', ')
}

onBeforeUnmount(() => anims.forEach((a) => a.cancel()))
</script>

<template>
  <component
    :is="zoomable ? MZoomable : 'div'"
    ref="zoomEl"
    class="m3-skill-tree"
    :class="zoomable ? '' : 'relative overflow-auto'"
    v-bind="zoomable ? { fitContent: true, fitPadding: 8, controls: true, bounds: 'visible', contentWidth: width, contentHeight: height, maxZoom: 2.5, minZoom: 0.3, doubleTap: false, label: label ?? t.skillTreeLabel } : {}"
  >
    <div
      role="group"
      :aria-label="label ?? t.skillTreeLabel"
      class="relative"
      :style="{ width: `${width}px`, height: `${height}px` }"
    >
      <svg class="pointer-events-none absolute inset-0 overflow-visible" :width="width" :height="height" aria-hidden="true">
        <path
          v-for="e in edges"
          :key="e.key"
          :ref="(el) => (el ? edgeEls.set(e.key, el as SVGPathElement) : edgeEls.delete(e.key))"
          :d="edgePath(e.from, e.to)"
          fill="none"
          stroke-linecap="round"
          :stroke-width="e.lit ? 4 : 3"
          :stroke-dasharray="e.lit || e.ready ? undefined : '2 7'"
          :style="{ stroke: e.lit ? colorsOf(e.to).fill : e.ready ? 'var(--color-on-surface-variant)' : 'var(--color-outline-variant)' }"
          :data-edge="e.key"
          :data-lit="e.lit || undefined"
        />
      </svg>

      <div
        v-for="n in nodes"
        :key="n.id"
        :ref="(el) => (el ? nodeEls.set(n.id, el as HTMLElement) : nodeEls.delete(n.id))"
        class="absolute"
        :style="{ left: `${cx(n) - nodeSize / 2}px`, top: `${cy(n) - nodeSize / 2}px`, width: `${nodeSize}px`, height: `${nodeSize}px` }"
        :data-node="n.id"
        :data-state="stateOf(n)"
      >
        <!-- Burst: ring and sparks behind the node -->
        <span aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center">
          <span data-burst-ring class="absolute inset-0 rounded-full border-[3px] opacity-0" :style="{ borderColor: colorsOf(n).fill }" />
          <span v-for="i in 10" :key="i" data-burst-spark class="absolute size-2 rounded-full opacity-0" :style="{ background: colorsOf(n).fill }" />
        </span>
        <MTooltip rich :placement="'top'" class="block size-full">
          <button
            type="button"
            class="group relative block size-full rounded-full outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
            :class="buyable(n) ? 'cursor-pointer' : 'cursor-default'"
            :tabindex="tabId === n.id ? 0 : -1"
            :aria-label="nodeLabel(n)"
            :aria-disabled="!buyable(n) || undefined"
            @click="buy(n)"
            @contextmenu="onContextMenu($event, n)"
            @keydown="onKeydown($event, n)"
            @focus="focusId = n.id"
          >
            <span data-burst-pop class="relative grid size-full place-items-center transition-[filter] duration-200" :style="{ filter: stateOf(n) === 'locked' ? 'saturate(0)' : undefined }">
              <MShape
                :shape="n.shape ?? shape"
                class="absolute inset-0 size-full transition-opacity"
                :fill="stateOf(n) === 'unlocked' || stateOf(n) === 'maxed' ? colorsOf(n).fill : stateOf(n) === 'available' ? 'var(--color-surface-container-highest)' : 'var(--color-surface-container)'"
              />
              <!-- Available: a ring in the node's color, breathing -->
              <span
                v-if="stateOf(n) === 'available' && !readonly"
                aria-hidden="true"
                class="m3-skill-ready pointer-events-none absolute -inset-1 rounded-full border-2"
                :class="affordable(n) ? '' : 'opacity-40'"
                :style="{ borderColor: colorsOf(n).fill }"
              />
              <span
                class="relative grid place-items-center"
                :style="{ color: stateOf(n) === 'unlocked' || stateOf(n) === 'maxed' ? colorsOf(n).text : stateOf(n) === 'available' ? 'var(--color-on-surface)' : 'var(--color-on-surface-variant)' }"
              >
                <slot name="node" :node="n" :state="stateOf(n)" :rank="rankOf(n)">
                  <MIcon :name="stateOf(n) === 'locked' && !n.icon ? 'lock' : n.icon ?? 'star'" :size="Math.round(nodeSize * 0.42)" :filled="stateOf(n) !== 'locked'" />
                </slot>
              </span>
              <!-- State layer -->
              <span aria-hidden="true" class="pointer-events-none absolute inset-[8%] rounded-full bg-on-surface opacity-0 transition-opacity group-hover:opacity-[0.08] group-active:opacity-[0.12]" />
            </span>
            <span
              v-if="maxOf(n) > 1"
              aria-hidden="true"
              class="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full px-1.5 text-label-small font-bold tabular-nums shadow-elevation-1"
              :class="rankOf(n) > 0 ? 'bg-inverse-surface text-inverse-on-surface' : 'bg-surface-container-high text-on-surface-variant'"
              data-rank
            >{{ rankOf(n) }}/{{ maxOf(n) }}</span>
          </button>
          <template #content>
            <slot name="tooltip" :node="n" :state="stateOf(n)" :rank="rankOf(n)" :missing="missingOf(n)">
              <div class="flex max-w-64 flex-col gap-1">
                <div class="flex items-baseline justify-between gap-3">
                  <span class="text-title-small text-on-surface">{{ n.label }}</span>
                  <span class="shrink-0 text-label-small text-on-surface-variant">{{ stateText(stateOf(n)) }}</span>
                </div>
                <p v-if="n.description" class="text-body-medium text-on-surface-variant">{{ n.description }}</p>
                <p class="text-label-medium text-on-surface-variant">
                  <span v-if="maxOf(n) > 1">{{ rankText(n) }} · </span>
                  <span v-if="stateOf(n) !== 'maxed'">{{ costText(n) }}</span>
                </p>
                <p v-if="missingOf(n).length" class="text-label-medium text-error">
                  {{ formatMessage(t.skillTreeRequires, { names: missingOf(n).map((m) => m.label).join(', ') }, t.lang) }}
                </p>
              </div>
            </slot>
          </template>
        </MTooltip>
      </div>
    </div>
    <div class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  </component>
</template>

<style>
@layer base {
  .m3-skill-tree {
    display: block;
    width: 100%;
  }
  .m3-skill-ready {
    animation: m3-skill-ready 1.8s ease-in-out infinite;
  }
  @keyframes m3-skill-ready {
    0%, 100% { transform: scale(1); opacity: 0.9; }
    50% { transform: scale(1.08); opacity: 0.45; }
  }
  @media (prefers-reduced-motion: reduce) {
    .m3-skill-ready { animation: none; }
  }
  :root[data-m3-motion='reduce'] .m3-skill-ready { animation: none; }
}
</style>

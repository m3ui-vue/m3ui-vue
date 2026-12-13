<script setup lang="ts">
/**
 * A finite automaton (DFA or NFA, ε-moves included) as a state diagram you can read, edit and run: start arrow,
 * double-ringed accepting states, transitions with their symbols (several between the same two states share one
 * arrow, self-loops sit above the state), and a simulator that reads an input one symbol at a time, lighting the
 * active states and the transitions just taken, then says whether it's accepted.
 *
 * `editable` adds a tool palette: add states with a tap, drag from one state to another (or onto itself) for a
 * transition, select one to rename it, change its symbols, make it accepting or the start, or delete it. The
 * automaton is a plain JSON `v-model` (`Automaton`); the engine underneath (`runAutomaton`, `determinizeAutomaton`,
 * `minimizeAutomaton`…) is exported from `/math` too. SVG, no dependencies. Not an M3 spec component.
 *
 * @slot default Drawn over the diagram (your own controls); its gestures leave it alone
 * @event update:modelValue The automaton after an edit, or a drag of a state (v-model)
 * @event update:input The input string typed in the simulator (v-model:input)
 * @event update:position How many symbols have been read (v-model:position)
 * @event result The run reached the end of the input: `{ input, accepted }`
 * @event state-click A state was clicked or tapped (or Enter on it): its id
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import MIconButton from './MIconButton.vue'
import MPlotControls from './_MPlotControls.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { useZoomPan } from '../composables/_useZoomPan'
import { arrowPath } from '../composables/flowPaths'
import { layoutLayered } from '../composables/flowLayout'
import { graphEdgeGeometry, layoutCircular, type GraphPositions } from '../composables/graph'
import type { FlowEdge, FlowNode } from '../composables/useFlow'
import {
  automatonAlphabet,
  automatonKind,
  runAutomaton,
  transitionSymbols,
  EPSILON,
  type Automaton,
  type AutomatonState,
} from '../composables/automaton'

export type AutomatonTool = 'move' | 'state' | 'transition'

const props = withDefaults(
  defineProps<{
    /** The automaton (v-model) */
    modelValue?: Automaton
    /** Edit it: tool palette, add / delete states and transitions, rename, accepting / start toggles */
    editable?: boolean
    /** Show the simulator: input field, tape, step controls and the verdict */
    simulate?: boolean
    /** The input to run (v-model:input) */
    input?: string
    /** Symbols read so far (v-model:position) */
    position?: number
    /** Milliseconds per symbol while playing */
    speed?: number
    /** Where states without x / y go: left to right in layers from the start, or on a circle */
    layout?: 'layered' | 'circular'
    /** State radius, px */
    stateRadius?: number
    /** Space between states for the layout, px */
    distance?: number
    /** States can be dragged (an edit only when `editable`; otherwise just the view) */
    draggable?: boolean
    /** Pan and zoom */
    zoomable?: boolean
    /** What the mouse wheel does: pan, zoom, or scroll the page (Ctrl + wheel always zooms) */
    wheel?: 'pan' | 'zoom' | 'page'
    /** Zoom buttons */
    controls?: boolean
    /** The DFA / NFA chip */
    showKind?: boolean
    /** The tool when editing (v-model:tool) */
    tool?: AutomatonTool
    /** Accessible description of the diagram */
    ariaLabel?: string
  }>(),
  {
    modelValue: () => ({ states: [], start: null, transitions: [] }),
    editable: false,
    simulate: true,
    input: undefined,
    position: undefined,
    speed: 700,
    layout: 'layered',
    stateRadius: 24,
    distance: 130,
    draggable: true,
    zoomable: true,
    wheel: 'page',
    controls: true,
    showKind: true,
    tool: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [Automaton]
  'update:input': [string]
  'update:position': [number]
  'update:tool': [AutomatonTool]
  result: [{ input: string; accepted: boolean }]
  'state-click': [string]
}>()

const locale = useLocale()
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLElement | null>(null)
const content = ref<SVGGElement | null>(null)
const tape = ref<HTMLElement | null>(null)

const A = computed(() => props.modelValue)
const R = computed(() => props.stateRadius)
const labelOf = (id: string) => A.value.states.find((s) => s.id === id)?.label || id
/** A state's radius: `stateRadius`, or more for a long label (the subset construction's `{q0,q1,q3}`) */
const radii = computed(() => Object.fromEntries(A.value.states.map((s) => [s.id, Math.max(R.value, Math.ceil((s.label || s.id).length * 3.9 + 9))])))
const rOf = (id: string) => radii.value[id] ?? R.value

// ─── Positions ───
const pos = shallowRef<GraphPositions>({})

function computeLayout(fresh = false): GraphPositions {
  const ns = A.value.states
  const own = (s: AutomatonState) => !fresh && s.x != null && s.y != null
  if (ns.length && ns.every(own)) return Object.fromEntries(ns.map((s) => [s.id, { x: s.x!, y: s.y! }]))
  let auto: GraphPositions
  if (props.layout === 'circular') {
    auto = layoutCircular(ns, { spacing: props.distance })
  } else {
    const d = (id: string) => rOf(id) * 2
    // The start state first, so it lands in the first layer
    const order = [...ns].sort((a, b) => (a.id === A.value.start ? -1 : b.id === A.value.start ? 1 : 0))
    const flowNodes: FlowNode[] = order.map((s) => ({ id: s.id, position: { x: 0, y: 0 }, width: d(s.id), height: d(s.id) }))
    const flowEdges: FlowEdge[] = A.value.transitions
      .filter((t) => t.from !== t.to)
      .map((t, i) => ({ id: `t${i}`, source: t.from, target: t.to }))
    const sizes = new Map(ns.map((s) => [s.id, { width: d(s.id), height: d(s.id) }]))
    const r = layoutLayered(flowNodes, flowEdges, { sizes, direction: 'LR', gap: props.distance * 0.5, levelGap: props.distance * 0.75 })
    auto = Object.fromEntries(ns.map((s) => [s.id, r[s.id] ? { x: r[s.id]!.x + rOf(s.id), y: r[s.id]!.y + rOf(s.id) } : { x: 0, y: 0 }]))
  }
  return Object.fromEntries(ns.map((s) => [s.id, own(s) ? { x: s.x!, y: s.y! } : auto[s.id]!]))
}

const shapeKey = computed(() => `${props.layout}|${A.value.states.map((s) => s.id).join(',')}|${A.value.transitions.map((t) => `${t.from}>${t.to}`).join(',')}`)
let first = true
let mounted = false
let skipRelayout = false
function relayout() {
  pos.value = computeLayout()
  if (!mounted) return
  if (first) { first = false; zp.refresh() } else zp.fit()
}
watch(shapeKey, () => {
  // An edit made here (a state added where it was tapped) keeps the view where it is
  if (skipRelayout) { skipRelayout = false; pos.value = { ...pos.value, ...computeLayout() }; return }
  relayout()
})
// Positions given in the model follow it
watch(() => A.value.states, (ns) => {
  let changed = false
  const next = { ...pos.value }
  for (const s of ns) {
    if (s.x != null && s.y != null && (next[s.id]?.x !== s.x || next[s.id]?.y !== s.y)) {
      next[s.id] = { x: s.x, y: s.y }
      changed = true
    }
  }
  if (changed) pos.value = next
}, { deep: true })

// ─── View ───
function contentRect() {
  const ps = Object.values(pos.value)
  if (!ps.length) return null
  const r = Math.max(R.value, ...Object.values(radii.value)) + 12
  const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y)
  // Room for the start arrow on the left and the loops above
  let x = Math.min(...xs) - r - 40, y = Math.min(...ys) - r - R.value * 1.6
  let width = Math.max(...xs) + r - x, height = Math.max(...ys) + r - y
  const minW = R.value * 12, minH = R.value * 7
  if (width < minW) { x -= (minW - width) / 2; width = minW }
  if (height < minH) { y -= (minH - height) / 2; height = minH }
  return { x, y, width, height }
}

const zp = useZoomPan({
  el: canvas,
  contentRect,
  onChange: (vp) => { content.value?.setAttribute('transform', `translate(${vp.x} ${vp.y}) scale(${vp.zoom})`) },
  minZoom: () => 0.25,
  maxZoom: () => 3,
  wheel: () => props.wheel,
  enabled: () => props.zoomable,
  home: () => 'fit',
  fitPadding: () => 20,
  canStart: (e) => !(e.target as Element | null)?.closest?.('[data-automaton-node], [data-automaton-edge]'),
})

onMounted(() => {
  mounted = true
  relayout()
})

// ─── Simulation ───
const inputText = ref(props.input ?? '')
watch(() => props.input, (v) => { if (v != null && v !== inputText.value) inputText.value = v })
const run = computed(() => runAutomaton(A.value, inputText.value))
const total = computed(() => run.value.symbols.length)
const step = ref(Math.min(props.position ?? 0, total.value))
watch(() => props.position, (p) => { if (p != null) step.value = Math.max(0, Math.min(p, total.value)) })
watch([inputText, () => JSON.stringify([A.value.start, A.value.transitions, A.value.states.map((s) => [s.id, s.accept])])], () => {
  stop()
  setStep(0)
})
const current = computed(() => (props.simulate ? run.value.steps[Math.min(step.value, total.value)] : undefined))
const finished = computed(() => props.simulate && step.value >= total.value)
const activeSet = computed(() => new Set(current.value?.states ?? []))
const firedSet = computed(() => new Set(current.value?.transitions ?? []))
const accepted = computed(() => run.value.accepted)

function setStep(n: number) {
  const v = Math.max(0, Math.min(n, total.value))
  if (v === step.value) return
  step.value = v
  emit('update:position', v)
  if (v === total.value) emit('result', { input: inputText.value, accepted: accepted.value })
}

let timer: ReturnType<typeof setInterval> | null = null
const playing = ref(false)
function play() {
  if (playing.value) return
  if (step.value >= total.value) setStep(0)
  playing.value = true
  timer = setInterval(() => {
    setStep(step.value + 1)
    if (step.value >= total.value) stop()
  }, props.speed)
}
function stop() {
  if (timer) clearInterval(timer)
  timer = null
  playing.value = false
}
onBeforeUnmount(stop)

function onInput(e: Event) {
  inputText.value = (e.target as HTMLInputElement).value
  emit('update:input', inputText.value)
}

// Keep the current tape cell in view (scrolling the strip itself, not the page)
watch(step, async () => {
  await nextTick()
  const strip = tape.value
  const cell = strip?.querySelector<HTMLElement>('[data-current]')
  if (!strip || !cell) return
  const left = cell.offsetLeft - strip.clientWidth / 2 + cell.offsetWidth / 2
  strip.scrollTo?.({ left, behavior: 'smooth' })
})

const stepText = computed(() => formatMessage(locale.automatonStepOf, { n: step.value, total: total.value }, locale.lang))
const activeText = computed(() => (current.value && current.value.states.length ? '{' + current.value.states.map(labelOf).join(', ') + '}' : '∅'))

const announcement = computed(() => {
  if (!props.simulate) return ''
  const st = current.value
  const parts = [stepText.value]
  if (st?.symbol != null) parts.push(locale.automatonRead.replace('{symbol}', st.symbol))
  parts.push(st && st.states.length ? locale.automatonActiveStates.replace('{states}', st.states.map(labelOf).join(', ')) : locale.automatonNoStates)
  if (finished.value) parts.push(accepted.value ? locale.automatonAccepted : locale.automatonRejected)
  return parts.join('. ')
})

// ─── Edges (transitions between the same two states share one arrow) ───
interface EdgeGroup { key: string; from: string; to: string; indexes: number[]; symbols: string[] }
const groups = computed<EdgeGroup[]>(() => {
  const map = new Map<string, EdgeGroup>()
  A.value.transitions.forEach((t, i) => {
    const key = `${t.from}>${t.to}`
    let g = map.get(key)
    if (!g) { g = { key, from: t.from, to: t.to, indexes: [], symbols: [] }; map.set(key, g) }
    g.indexes.push(i)
    for (const s of transitionSymbols(t.symbol)) if (!g.symbols.includes(s)) g.symbols.push(s)
  })
  return [...map.values()]
})

const closedArrow = (x: number, y: number, angle: number, size: number) => arrowPath(x, y, angle, size, true)
const edgeShapes = computed(() => {
  const P = pos.value
  const keys = new Set(groups.value.map((g) => g.key))
  return groups.value.map((g) => {
    const a = P[g.from], b = P[g.to]
    if (!a || !b) return null
    const self = g.from === g.to
    const bend = !self && keys.has(`${g.to}>${g.from}`) ? 0.2 : 0
    const geo = graphEdgeGeometry(a, b, rOf(g.from), { directed: true, bend, self, arrow: closedArrow, rb: rOf(g.to) })
    const fired = g.indexes.some((i) => firedSet.value.has(i))
    return { ...geo, key: g.key, from: g.from, to: g.to, text: g.symbols.join(', '), fired, eps: g.symbols.includes(EPSILON) }
  }).filter((x): x is NonNullable<typeof x> => !!x)
})

const startArrow = computed(() => {
  const s = A.value.start ? pos.value[A.value.start] : undefined
  if (!s) return null
  const x2 = s.x - rOf(A.value.start!) - 2
  return { d: `M${x2 - 34},${s.y}L${x2},${s.y}`, head: arrowPath(x2, s.y, 0, 10, true) }
})

const kind = computed(() => automatonKind(A.value))

// ─── Selection and editing ───
const toolState = ref<AutomatonTool>(props.tool ?? 'move')
watch(() => props.tool, (t) => { if (t) toolState.value = t })
function setTool(t: AutomatonTool) {
  toolState.value = t
  link.value = null
  emit('update:tool', t)
}
const tools: AutomatonTool[] = ['move', 'state', 'transition']
const TOOL_ICONS: Record<AutomatonTool, string> = { move: 'arrow_selector_tool', state: 'add_circle', transition: 'arrow_right_alt' }
const toolName = (t: AutomatonTool) => ({ move: locale.automatonToolMove, state: locale.automatonToolState, transition: locale.automatonToolTransition })[t]

type Selection = { kind: 'state'; id: string } | { kind: 'edge'; key: string } | null
const selection = ref<Selection>(null)
const selState = computed(() => (selection.value?.kind === 'state' ? A.value.states.find((s) => s.id === (selection.value as { id: string }).id) ?? null : null))
const selEdge = computed(() => (selection.value?.kind === 'edge' ? groups.value.find((g) => g.key === (selection.value as { key: string }).key) ?? null : null))
watch(shapeKey, () => {
  if (selection.value?.kind === 'state' && !selState.value) selection.value = null
  if (selection.value?.kind === 'edge' && !selEdge.value) selection.value = null
})

function commit(next: Automaton) {
  emit('update:modelValue', next)
}
const clone = (): Automaton => ({ states: A.value.states.map((s) => ({ ...s })), start: A.value.start, transitions: A.value.transitions.map((t) => ({ ...t })) })

function newStateId() {
  const ids = new Set(A.value.states.map((s) => s.id))
  let n = A.value.states.length
  while (ids.has(`q${n}`)) n++
  return `q${n}`
}

function addState(x: number, y: number) {
  const next = clone()
  const id = newStateId()
  next.states.push({ id, x: Math.round(x), y: Math.round(y) })
  if (!next.start) next.start = id
  // Positions of the rest are kept as they are on screen, so nothing else moves
  next.states = next.states.map((s) => (s.x != null && s.y != null ? s : { ...s, ...(pos.value[s.id] ? { x: Math.round(pos.value[s.id]!.x), y: Math.round(pos.value[s.id]!.y) } : {}) }))
  skipRelayout = true
  pos.value = { ...pos.value, [id]: { x, y } }
  commit(next)
  selection.value = { kind: 'state', id }
}

function addTransition(from: string, to: string) {
  const existing = groups.value.find((g) => g.from === from && g.to === to)
  if (!existing) {
    const next = clone()
    const alphabet = automatonAlphabet(A.value)
    // A symbol the source state doesn't use yet, so a DFA stays one
    const used = new Set(A.value.transitions.filter((t) => t.from === from).flatMap((t) => transitionSymbols(t.symbol)))
    const symbol = alphabet.find((s) => !used.has(s)) ?? alphabet[0] ?? 'a'
    next.transitions.push({ from, to, symbol })
    next.states = next.states.map((s) => (s.x != null && s.y != null ? s : { ...s, ...(pos.value[s.id] ? { x: Math.round(pos.value[s.id]!.x), y: Math.round(pos.value[s.id]!.y) } : {}) }))
    skipRelayout = true
    commit(next)
  }
  selection.value = { kind: 'edge', key: `${from}>${to}` }
  nextTick(() => symbolsField.value?.select())
}

function deleteSelection() {
  const sel = selection.value
  if (!sel || !props.editable) return
  const next = clone()
  if (sel.kind === 'state') {
    next.states = next.states.filter((s) => s.id !== sel.id)
    next.transitions = next.transitions.filter((t) => t.from !== sel.id && t.to !== sel.id)
    if (next.start === sel.id) next.start = next.states[0]?.id ?? null
  } else {
    next.transitions = next.transitions.filter((t) => `${t.from}>${t.to}` !== sel.key)
  }
  skipRelayout = true
  selection.value = null
  commit(next)
  canvas.value?.focus()
}

function toggleAccept(id: string) {
  const next = clone()
  next.states = next.states.map((s) => (s.id === id ? { ...s, accept: !s.accept } : s))
  commit(next)
}
function makeStart(id: string) {
  if (A.value.start === id) return
  commit({ ...clone(), start: id })
}
function rename(id: string, label: string) {
  const next = clone()
  next.states = next.states.map((s) => (s.id === id ? { ...s, label: label.trim() || undefined } : s))
  commit(next)
}
function setSymbols(key: string, text: string) {
  const g = groups.value.find((x) => x.key === key)
  if (!g) return
  const next = clone()
  const keepAt = g.indexes[0]!
  next.transitions = next.transitions
    .map((t, i) => (i === keepAt ? { ...t, symbol: text.trim() === '' ? 'ε' : text } : t))
    .filter((_, i) => i === keepAt || !g.indexes.includes(i))
  commit(next)
}
const symbolsField = ref<HTMLInputElement | null>(null)

// ─── Pointer: dragging states, drawing transitions ───
let drag: { id: string; pointerId: number; dx: number; dy: number; moved: boolean; sx: number; sy: number } | null = null
const draggingId = ref<string | null>(null)
const link = ref<{ from: string; x: number; y: number } | null>(null)
let linkPointer = -1

function stateAt(x: number, y: number): string | null {
  let best: string | null = null
  let bestD = Infinity
  for (const s of A.value.states) {
    const p = pos.value[s.id]
    if (!p) continue
    const d = Math.hypot(p.x - x, p.y - y)
    if (d <= rOf(s.id) + 6 && d < bestD) { best = s.id; bestD = d }
  }
  return best
}

function onNodeDown(e: PointerEvent, id: string) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  e.stopPropagation()
  ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  const p = zp.toContent(e.clientX, e.clientY)
  if (props.editable && toolState.value === 'transition') {
    linkPointer = e.pointerId
    link.value = { from: id, x: p.x, y: p.y }
    return
  }
  const c = pos.value[id]!
  drag = { id, pointerId: e.pointerId, dx: c.x - p.x, dy: c.y - p.y, moved: false, sx: e.clientX, sy: e.clientY }
}

function onNodeMove(e: PointerEvent) {
  if (link.value && e.pointerId === linkPointer) {
    const p = zp.toContent(e.clientX, e.clientY)
    link.value = { ...link.value, x: p.x, y: p.y }
    return
  }
  if (!drag || e.pointerId !== drag.pointerId) return
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (e.pointerType === 'touch' ? 8 : 4)) return
  if (!props.draggable) return
  drag.moved = true
  draggingId.value = drag.id
  const p = zp.toContent(e.clientX, e.clientY)
  pos.value = { ...pos.value, [drag.id]: { x: p.x + drag.dx, y: p.y + drag.dy } }
}

function onNodeUp(e: PointerEvent) {
  if (link.value && e.pointerId === linkPointer) {
    const from = link.value.from
    link.value = null
    linkPointer = -1
    if (e.type === 'pointercancel') return
    const p = zp.toContent(e.clientX, e.clientY)
    const to = stateAt(p.x, p.y)
    if (to) addTransition(from, to)
    return
  }
  if (!drag || e.pointerId !== drag.pointerId) return
  const d = drag
  drag = null
  draggingId.value = null
  if (d.moved) commitPositions()
  else if (e.type !== 'pointercancel') pickState(d.id)
}

function commitPositions() {
  if (!props.editable) return
  const next = clone()
  next.states = next.states.map((s) => (pos.value[s.id] ? { ...s, x: Math.round(pos.value[s.id]!.x), y: Math.round(pos.value[s.id]!.y) } : s))
  commit(next)
}

function pickState(id: string) {
  selection.value = props.editable ? { kind: 'state', id } : null
  emit('state-click', id)
}

let lastTap = { id: '', t: 0 }
function onNodeClick(id: string) {
  // Double tap / double click toggles accepting
  const now = Date.now()
  if (props.editable && lastTap.id === id && now - lastTap.t < 350) { toggleAccept(id); lastTap = { id: '', t: 0 }; return }
  lastTap = { id, t: now }
}

function onEdgeClick(key: string) {
  if (!props.editable) return
  selection.value = { kind: 'edge', key }
}

function onCanvasClick(e: MouseEvent) {
  if ((e.target as Element | null)?.closest?.('[data-automaton-node], [data-automaton-edge], [data-plot-control]')) return
  if (props.editable && toolState.value === 'state') {
    const p = zp.toContent(e.clientX, e.clientY)
    addState(p.x, p.y)
    return
  }
  selection.value = null
}

// ─── Keyboard ───
let keyLinkFrom: string | null = null
function onNodeKey(e: KeyboardEvent, id: string) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    if (props.editable && toolState.value === 'transition') {
      if (!keyLinkFrom) { keyLinkFrom = id; link.value = { from: id, x: pos.value[id]!.x + R.value * 2, y: pos.value[id]!.y } }
      else { const from = keyLinkFrom; keyLinkFrom = null; link.value = null; addTransition(from, id) }
      return
    }
    pickState(id)
    return
  }
  if (e.key === 'Escape' && keyLinkFrom) { keyLinkFrom = null; link.value = null; e.stopPropagation(); return }
  if ((e.key === 'Delete' || e.key === 'Backspace') && props.editable) {
    e.preventDefault()
    selection.value = { kind: 'state', id }
    deleteSelection()
    return
  }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  if (!d || !props.draggable) return
  e.preventDefault()
  const stepPx = e.shiftKey ? 50 : 10
  const c = pos.value[id]!
  pos.value = { ...pos.value, [id]: { x: c.x + d[0]! * stepPx, y: c.y + d[1]! * stepPx } }
  commitPositions()
}

function onEdgeKey(e: KeyboardEvent, key: string) {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdgeClick(key) }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && props.editable) { e.preventDefault(); selection.value = { kind: 'edge', key }; deleteSelection() }
}

function onPaletteKey(e: KeyboardEvent) {
  const i = tools.indexOf(toolState.value)
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  if (!d) return
  e.preventDefault()
  // The palette follows reading order: in RTL, ArrowLeft moves forward
  const rtl = getComputedStyle(e.currentTarget as Element).direction === 'rtl' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
  const next = tools[(i + (rtl ? -d : d) + tools.length) % tools.length]!
  setTool(next)
  nextTick(() => (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[tabindex="0"]')?.focus())
}

const stateAria = (s: AutomatonState) => {
  const flags = [
    s.id === A.value.start ? locale.automatonStart : '',
    s.accept ? locale.automatonAccepting : '',
    activeSet.value.has(s.id) ? locale.automatonActive : '',
  ].filter(Boolean)
  return [locale.automatonState.replace('{label}', s.label || s.id), ...flags].join(', ')
}
const edgeAria = (e: { from: string; to: string; text: string }) =>
  locale.automatonEdge.replace('{from}', labelOf(e.from)).replace('{to}', labelOf(e.to)).replace('{symbols}', e.text)

const hint = computed(() => (toolState.value === 'state' ? locale.automatonHintState : toolState.value === 'transition' ? locale.automatonHintTransition : ''))
const describe = computed(() => props.ariaLabel ?? locale.automatonLabel)

const nodeClass = (s: AutomatonState) => ({
  'is-active': activeSet.value.has(s.id),
  'is-accepted': finished.value && accepted.value && activeSet.value.has(s.id) && !!s.accept,
  'is-selected': selection.value?.kind === 'state' && selection.value.id === s.id,
  'is-link': link.value?.from === s.id,
})

defineExpose({
  /** Reads the next symbol */
  step: () => setStep(step.value + 1),
  /** Goes back one symbol */
  back: () => setStep(step.value - 1),
  /** Back to the start of the input */
  reset: () => { stop(); setStep(0) },
  /** Reads the rest of the input in one go */
  runToEnd: () => { stop(); setStep(total.value) },
  play,
  pause: stop,
  /** Fits the diagram in view, animated */
  fit: () => zp.fit(),
  /** Lays the states out again, ignoring their x / y (written back when `editable`) */
  relayout: () => {
    pos.value = computeLayout(true)
    commitPositions()
    zp.fit()
  },
})
</script>

<template>
  <div ref="root" class="m3-automaton flex flex-col gap-3">
    <div
      ref="canvas"
      class="m3-plot-surface m3-automaton-canvas"
      :class="[draggingId ? 'cursor-grabbing' : editable && toolState === 'state' ? 'cursor-crosshair' : '']"
      style="touch-action: none"
      tabindex="0"
      :role="editable ? 'application' : 'group'"
      :aria-label="describe"
      :aria-roledescription="locale.automatonLabel"
      @click="onCanvasClick"
      @keydown.delete="deleteSelection"
    >
      <svg class="absolute inset-0 block size-full select-none" dir="ltr">
        <g ref="content">
          <g v-if="startArrow" class="m3-automaton-start" aria-hidden="true">
            <path :d="startArrow.d" />
            <path :d="startArrow.head" class="m3-automaton-head" />
          </g>
          <g
            v-for="s in edgeShapes"
            :key="'e' + s.key"
            class="m3-automaton-edge"
            :class="{ 'is-fired': s.fired, 'is-selected': selection?.kind === 'edge' && selection.key === s.key, 'is-eps': s.eps }"
            data-automaton-edge
            data-zoom-pan-ignore
            :tabindex="editable ? 0 : undefined"
            :role="editable ? 'button' : undefined"
            :aria-label="edgeAria(s)"
            @click.stop="onEdgeClick(s.key)"
            @keydown="onEdgeKey($event, s.key)"
          >
            <path v-if="editable" :d="s.d" class="m3-automaton-hit" />
            <path :d="s.d" class="m3-automaton-line" />
            <path :d="s.head" class="m3-automaton-head" />
            <text :x="s.lx" :y="s.ly" dy="0.35em" text-anchor="middle" class="m3-automaton-symbols">{{ s.text }}</text>
          </g>
          <path
            v-if="link && pos[link.from]"
            :d="`M${pos[link.from]!.x},${pos[link.from]!.y}L${link.x},${link.y}`"
            class="m3-automaton-preview"
          />
          <g
            v-for="s in A.states"
            :key="s.id"
            :transform="`translate(${pos[s.id]?.x ?? 0} ${pos[s.id]?.y ?? 0})`"
            class="m3-automaton-node"
            :class="[nodeClass(s), draggable ? 'cursor-grab' : 'cursor-pointer']"
            data-automaton-node
            data-zoom-pan-ignore
            tabindex="0"
            role="button"
            :aria-label="stateAria(s)"
            :aria-pressed="editable ? selection?.kind === 'state' && selection.id === s.id : undefined"
            @pointerdown="onNodeDown($event, s.id)"
            @pointermove="onNodeMove"
            @pointerup="onNodeUp"
            @pointercancel="onNodeUp"
            @click.stop="onNodeClick(s.id)"
            @keydown="onNodeKey($event, s.id)"
          >
            <circle :r="rOf(s.id) + 5" class="m3-automaton-ring" />
            <circle :r="rOf(s.id)" class="m3-automaton-disc" />
            <circle v-if="s.accept" :r="rOf(s.id) - 4.5" class="m3-automaton-accept" />
            <text dy="0.35em" text-anchor="middle" class="m3-automaton-label">{{ s.label || s.id }}</text>
          </g>
        </g>
      </svg>

      <div v-if="showKind && A.states.length" class="pointer-events-none absolute top-2 end-2 z-[1] rounded-sm bg-secondary-container px-2 py-0.5 text-label-medium text-on-secondary-container">
        {{ kind === 'dfa' ? locale.automatonDfa : locale.automatonNfa }}
      </div>

      <div
        v-if="editable"
        class="m3-automaton-palette absolute top-2 start-2 z-[1] flex gap-0.5 rounded-full bg-surface-container p-1 shadow-elevation-1"
        role="toolbar"
        :aria-label="locale.automatonTools"
        data-plot-control
        @keydown="onPaletteKey"
        @click.stop
      >
        <MIconButton
          v-for="t in tools"
          :key="t"
          :icon="TOOL_ICONS[t]"
          size="sm"
          :checked="toolState === t"
          :label="toolName(t)"
          :title="toolName(t)"
          :tabindex="toolState === t ? 0 : -1"
          @update:checked="setTool(t)"
        />
      </div>

      <!-- Inspector for the selection -->
      <div
        v-if="editable && (selState || selEdge)"
        class="absolute bottom-2 start-2 z-[1] flex max-w-[calc(100%-4.5rem)] flex-wrap items-center gap-1 rounded-lg bg-surface-container-high p-1.5 shadow-elevation-2"
        data-plot-control
        @click.stop
        @keydown.stop
      >
        <template v-if="selState">
          <input
            :key="'n' + selState.id"
            class="m3-automaton-field w-24"
            :value="selState.label ?? ''"
            :placeholder="selState.id"
            :aria-label="locale.automatonName"
            @change="rename(selState.id, ($event.target as HTMLInputElement).value)"
            @keydown.enter="rename(selState.id, ($event.target as HTMLInputElement).value)"
          />
          <MIconButton icon="adjust" size="sm" :checked="!!selState.accept" :label="locale.automatonSetAccept" :title="locale.automatonSetAccept" @update:checked="toggleAccept(selState.id)" />
          <MIconButton icon="login" size="sm" :checked="A.start === selState.id" :label="locale.automatonSetStart" :title="locale.automatonSetStart" @update:checked="makeStart(selState.id)" />
        </template>
        <template v-else-if="selEdge">
          <input
            ref="symbolsField"
            :key="'s' + selEdge.key"
            class="m3-automaton-field w-32"
            dir="ltr"
            :value="selEdge.symbols.join(', ')"
            :aria-label="locale.automatonSymbols"
            :title="locale.automatonSymbols"
            @change="setSymbols(selEdge.key, ($event.target as HTMLInputElement).value)"
            @keydown.enter="setSymbols(selEdge.key, ($event.target as HTMLInputElement).value)"
          />
        </template>
        <MIconButton icon="delete" size="sm" :label="locale.automatonDelete" :title="locale.automatonDelete" @click="deleteSelection" />
      </div>

      <div v-else-if="editable && hint" class="pointer-events-none absolute bottom-2 start-2 z-[1] max-w-[calc(100%-4.5rem)] rounded-sm bg-inverse-surface/90 px-2 py-1 text-body-small text-inverse-on-surface">
        {{ hint }}
      </div>

      <MPlotControls v-if="controls && zoomable" @zoom="(f) => zp.zoomBy(f)" @reset="zp.fit()" />

      <div class="contents" data-zoom-pan-ignore data-plot-control>
        <slot />
      </div>
    </div>

    <!-- Simulator -->
    <div v-if="simulate" class="m3-automaton-sim flex flex-col gap-2 rounded-lg bg-surface-container-low p-3">
      <div class="flex flex-wrap items-center gap-2">
        <label class="flex min-w-0 flex-1 basis-40 items-center gap-2">
          <span class="text-label-large text-on-surface-variant">{{ locale.automatonInput }}</span>
          <input class="m3-automaton-field min-w-0 flex-1 font-mono" dir="ltr" :value="inputText" spellcheck="false" autocomplete="off" @input="onInput" />
        </label>
        <div class="flex items-center gap-0.5" dir="ltr">
          <MIconButton icon="first_page" size="sm" :disabled="step === 0" :label="locale.automatonReset" :title="locale.automatonReset" @click="stop(); setStep(0)" />
          <MIconButton icon="skip_previous" size="sm" :disabled="step === 0" :label="locale.automatonBack" :title="locale.automatonBack" @click="stop(); setStep(step - 1)" />
          <MIconButton
            :icon="playing ? 'pause' : 'play_arrow'"
            variant="filled"
            size="sm"
            :disabled="!total"
            :label="playing ? locale.automatonPause : locale.automatonPlay"
            :title="playing ? locale.automatonPause : locale.automatonPlay"
            @click="playing ? stop() : play()"
          />
          <MIconButton icon="skip_next" size="sm" :disabled="finished" :label="locale.automatonForward" :title="locale.automatonForward" @click="stop(); setStep(step + 1)" />
          <MIconButton icon="last_page" size="sm" :disabled="finished" :label="locale.automatonRunAll" :title="locale.automatonRunAll" @click="stop(); setStep(total)" />
        </div>
      </div>
      <div class="flex items-center gap-3">
        <div ref="tape" class="m3-automaton-tape flex min-w-0 flex-1 gap-1 overflow-x-auto py-1" dir="ltr" aria-hidden="true">
          <span
            v-for="(sym, i) in run.symbols"
            :key="i"
            class="m3-automaton-cell"
            :class="{ 'is-read': i < step - 1 || (finished && i < step), 'is-current': i === step - 1 }"
            :data-current="i === step - 1 ? '' : undefined"
          >{{ sym }}</span>
          <span v-if="!run.symbols.length" class="m3-automaton-cell is-empty">{{ EPSILON }}</span>
        </div>
        <span
          v-if="finished"
          class="shrink-0 rounded-full px-3 py-1 text-label-large"
          :class="accepted ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'"
        >{{ accepted ? locale.automatonAccepted : locale.automatonRejected }}</span>
      </div>
      <div class="text-body-small text-on-surface-variant">
        {{ stepText }} ·
        <span dir="ltr">{{ activeText }}</span>
      </div>
      <div class="sr-only" aria-live="polite">{{ announcement }}</div>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-plot-surface.m3-automaton-canvas {
    height: 340px;
  }
}
.m3-automaton-line {
  fill: none;
  stroke: var(--color-outline);
  stroke-width: 2;
  stroke-linecap: round;
  transition: stroke 150ms, stroke-width 150ms;
}
.m3-automaton-head {
  fill: var(--color-outline);
  stroke: var(--color-outline);
  stroke-width: 1;
  stroke-linejoin: round;
  transition: fill 150ms, stroke 150ms;
}
.m3-automaton-start path:first-child {
  fill: none;
  stroke: var(--color-on-surface-variant);
  stroke-width: 2;
}
.m3-automaton-start .m3-automaton-head {
  fill: var(--color-on-surface-variant);
  stroke: var(--color-on-surface-variant);
}
.m3-automaton-edge.is-eps .m3-automaton-line {
  stroke-dasharray: 6 4;
}
.m3-automaton-edge.is-fired .m3-automaton-line {
  stroke: var(--color-primary);
  stroke-width: 3.5;
}
.m3-automaton-edge.is-fired .m3-automaton-head {
  fill: var(--color-primary);
  stroke: var(--color-primary);
}
.m3-automaton-edge.is-selected .m3-automaton-line {
  stroke: var(--color-secondary);
  stroke-width: 3;
}
.m3-automaton-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 16;
  cursor: pointer;
}
.m3-automaton-edge {
  outline: none;
}
.m3-automaton-edge:focus-visible .m3-automaton-line {
  stroke: var(--color-secondary);
  stroke-width: 3;
}
.m3-automaton-symbols {
  fill: var(--color-on-surface-variant);
  font-size: 13px;
  font-family: var(--font-mono, ui-monospace, monospace);
  paint-order: stroke;
  stroke: var(--color-surface-container-lowest);
  stroke-width: 4px;
  stroke-linejoin: round;
}
.m3-automaton-edge.is-fired .m3-automaton-symbols {
  fill: var(--color-primary);
  font-weight: 600;
}
.m3-automaton-node {
  outline: none;
}
.m3-automaton-disc {
  fill: var(--color-surface-container-high);
  stroke: var(--color-outline);
  stroke-width: 2;
  transition: fill 200ms, stroke 200ms;
}
.m3-automaton-accept {
  fill: none;
  stroke: var(--color-outline);
  stroke-width: 2;
  transition: stroke 200ms;
}
.m3-automaton-label {
  fill: var(--color-on-surface);
  font-size: 13px;
  font-weight: 500;
  pointer-events: none;
}
.m3-automaton-ring {
  fill: none;
  stroke: transparent;
  stroke-width: 2.5;
}
.m3-automaton-node.is-active .m3-automaton-disc {
  fill: var(--color-primary);
  stroke: var(--color-primary);
}
.m3-automaton-node.is-active .m3-automaton-accept {
  stroke: var(--color-on-primary);
}
.m3-automaton-node.is-active .m3-automaton-label {
  fill: var(--color-on-primary);
}
.m3-automaton-node.is-accepted .m3-automaton-disc {
  fill: var(--color-success);
  stroke: var(--color-success);
}
.m3-automaton-node.is-accepted .m3-automaton-accept {
  stroke: var(--color-on-success);
}
.m3-automaton-node.is-accepted .m3-automaton-label {
  fill: var(--color-on-success);
}
.m3-automaton-node.is-selected .m3-automaton-ring,
.m3-automaton-node.is-link .m3-automaton-ring,
.m3-automaton-node:focus-visible .m3-automaton-ring {
  stroke: var(--color-secondary);
}
.m3-automaton-preview {
  stroke: var(--color-secondary);
  stroke-width: 2;
  stroke-dasharray: 5 4;
  fill: none;
  pointer-events: none;
}
.m3-automaton-field {
  height: 36px;
  padding-inline: 10px;
  border-radius: var(--radius-sm, 8px);
  background-color: var(--color-surface-container-highest);
  color: var(--color-on-surface);
  font-size: var(--text-body-medium, 14px);
  outline: 1px solid var(--color-outline-variant);
  outline-offset: -1px;
  caret-color: var(--color-primary);
}
.m3-automaton-field:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.m3-automaton-tape {
  scrollbar-width: thin;
}
.m3-automaton-cell {
  display: inline-flex;
  min-width: 32px;
  height: 36px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  padding-inline: 6px;
  border-radius: var(--radius-sm, 8px);
  background-color: var(--color-surface-container-highest);
  color: var(--color-on-surface);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: var(--text-title-medium, 16px);
  transition: background-color 200ms, color 200ms, transform 200ms;
}
.m3-automaton-cell.is-read {
  color: var(--color-on-surface-variant);
  opacity: 0.6;
}
.m3-automaton-cell.is-current {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
  transform: translateY(-2px);
}
.m3-automaton-cell.is-empty {
  color: var(--color-on-surface-variant);
}
</style>

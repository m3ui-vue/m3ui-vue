<script setup lang="ts">
/**
 * Wires between MConnectionPorts placed anywhere in its content: cards of your own, the rows of two lists (mapping
 * fields), a patch bay. Draws each connection (`v-model`) as an SVG wire that follows its ports when the layout
 * changes (resizes, scrolls, content moving; `live` for ports that move by animation or transform). Drag from a
 * port to draw a new wire: valid targets light up and the wire snaps to the nearest within `connectionRadius`. Or
 * tap a port, or focus it and press Enter, then do the same on the other end; Escape cancels. A wire is selected by
 * clicking or focusing it: Delete/Backspace, or its delete button, removes it (Delete on a port removes all of its
 * wires). Not an M3 spec component; MFlow is the full node editor (zoom, pan, node dragging), built on the same
 * port core.
 * @slot default The content, with MConnectionPorts in it
 * @slot wire Draws a wire yourself, inside the SVG: `{ connection, path, sourceX, sourceY, targetX, targetY, selected, color }`
 * @event connect A wire was drawn: the new connection (also added to the `v-model`)
 * @event disconnect A wire was removed: its connection
 * @event connect-start A wire started being drawn from a port: `{ port }`
 * @event connect-end The wire was dropped: `{ connection }`, null when it connected nothing
 */
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import {
  CONNECTION_LAYER_KEY,
  checkConnection,
  connectionKey,
  type ConnectionPortInfo,
  type PortConnection,
} from '../composables/_connections'
import { nearestPort, OPPOSITE_SIDE, portCenter, portPath, resolveSide, wireColor, type PortLook, type PortRoute, type PortSide } from '../composables/_ports'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useEscapeStack } from '../composables/_useEscapeStack'

const props = withDefaults(defineProps<{
  /** The connections; works unbound too */
  modelValue?: PortConnection[]
  /** How wires are drawn */
  route?: PortRoute
  /** Whether a connection may be made, after the ports' own rules (types, kinds, `max`, no duplicates) */
  isValidConnection?: (c: PortConnection, ports: { source: ConnectionPortInfo; target: ConnectionPortInfo }) => boolean
  /** How close to a port a dragged wire snaps to it, px */
  connectionRadius?: number
  /** Wires over the content, or under it */
  wires?: 'above' | 'below'
  /** Wire width, px */
  wireWidth?: number
  /** Re-measure every frame, for ports that move by animation or transform (which no observer sees) */
  live?: boolean
  /** No new wires, no deleting */
  disabled?: boolean
}>(), {
  modelValue: undefined,
  route: 'bezier',
  isValidConnection: undefined,
  connectionRadius: 24,
  wires: 'above',
  wireWidth: 2,
  live: false,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [PortConnection[]]
  connect: [PortConnection]
  disconnect: [PortConnection]
  'connect-start': [{ port: string }]
  'connect-end': [{ connection: PortConnection | null }]
}>()

defineSlots<{
  default?: () => unknown
  wire?: (scope: { connection: PortConnection; path: string; sourceX: number; sourceY: number; targetX: number; targetY: number; selected: boolean; color: string }) => unknown
}>()

const locale = useLocale()
const root = ref<HTMLElement>()
const svg = ref<SVGSVGElement>()

// ── Connections: a local copy of the v-model ─────────────────────────────────────────────────────────────
const local = shallowRef<PortConnection[]>(props.modelValue ?? [])
watch(() => props.modelValue, (v) => { if (v) local.value = v })
function commit(next: PortConnection[]) {
  local.value = next
  emit('update:modelValue', next)
}

// ── Ports and where they are ─────────────────────────────────────────────────────────────────────────────
type Reg = { id: () => string; el: HTMLElement; info: () => ConnectionPortInfo }
const regs = new Set<Reg>()
type Placed = ConnectionPortInfo & { x: number; y: number }
const ports = shallowRef(new Map<string, Placed>())
const size = ref({ width: 0, height: 0 })

function measure() {
  const r = root.value
  if (!r) return
  const box = r.getBoundingClientRect()
  // Content coordinates: the wires scroll with the content when the layer itself scrolls
  const origin = { left: box.left + r.clientLeft - r.scrollLeft, top: box.top + r.clientTop - r.scrollTop }
  const next = new Map<string, Placed>()
  for (const reg of regs) next.set(reg.id(), { ...reg.info(), ...portCenter(reg.el, origin) })
  const prev = ports.value
  let same = prev.size === next.size
  if (same) {
    for (const [id, p] of next) {
      const q = prev.get(id)
      if (!q || q.x !== p.x || q.y !== p.y || q.side !== p.side || q.connectable !== p.connectable || q.label !== p.label || q.type !== p.type || q.max !== p.max || q.kind !== p.kind || q.group !== p.group || q.accepts?.join() !== p.accepts?.join()) { same = false; break }
    }
  }
  if (!same) ports.value = next
  const w = Math.max(r.scrollWidth, r.clientWidth)
  const h = Math.max(r.scrollHeight, r.clientHeight)
  if (size.value.width !== w || size.value.height !== h) size.value = { width: w, height: h }
}
let frame = 0
function queue() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    measure()
    if (props.live) queue()
  })
}
watch(() => props.live, (v) => v && queue())

let ro: ResizeObserver | undefined
let mo: MutationObserver | undefined
function observe(el: HTMLElement) {
  ro?.observe(el)
  // A port's box is usually a card: it can grow without the port's own size changing
  if (el.parentElement && el.parentElement !== root.value) ro?.observe(el.parentElement)
}

function register(id: () => string, el: HTMLElement, info: () => ConnectionPortInfo) {
  const reg = { id, el, info }
  regs.add(reg)
  observe(el)
  queue()
  return () => {
    regs.delete(reg)
    ro?.unobserve(el)
    queue()
  }
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(queue)
    ro.observe(root.value!)
    regs.forEach((r) => observe(r.el))
  }
  if (typeof MutationObserver !== 'undefined') {
    // Content moving without resizing (a row added above a card, a class that shifts it); not the wires redrawing
    mo = new MutationObserver((list) => {
      if (list.some((m) => !svg.value?.contains(m.target))) queue()
    })
    mo.observe(root.value!, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] })
  }
  window.addEventListener('resize', queue)
  // Any scroll: the layer's, the page's, or a list's inside it moving its ports
  document.addEventListener('scroll', queue, true)
  measure()
})
onBeforeUnmount(() => {
  ro?.disconnect()
  mo?.disconnect()
  window.removeEventListener('resize', queue)
  document.removeEventListener('scroll', queue, true)
  if (frame) cancelAnimationFrame(frame)
  endDrag()
})

// ── Wires ────────────────────────────────────────────────────────────────────────────────────────────────
const selected = ref<string | null>(null)
const labelOf = (id: string) => ports.value.get(id)?.label ?? id

function ends(a: Placed, b: { x: number; y: number }, aSide: PortSide, bSide: PortSide) {
  return { sourceX: a.x, sourceY: a.y, sourcePosition: aSide, targetX: b.x, targetY: b.y, targetPosition: bSide }
}
const wires = computed(() => {
  const out = []
  for (const c of local.value) {
    const s = ports.value.get(c.source)
    const t = ports.value.get(c.target)
    if (!s || !t) continue
    const e = ends(s, t, resolveSide(s.side, s, t, 'source'), resolveSide(t.side, t, s, 'target'))
    const geo = portPath(props.route, e)
    const key = connectionKey(c)
    const isSel = selected.value === key
    out.push({
      key,
      connection: c,
      ...e,
      path: geo.path,
      labelX: geo.labelX,
      labelY: geo.labelY,
      selected: isSel,
      color: isSel ? 'var(--color-primary)' : wireColor(c.color),
      deletable: !props.disabled && c.deletable !== false,
      label: formatMessage(locale.flowEdge, { source: labelOf(c.source), target: labelOf(c.target) }, locale.lang),
    })
  }
  return out
})

function remove(keys: string[]) {
  const gone = local.value.filter((c) => keys.includes(connectionKey(c)))
  if (!gone.length) return
  commit(local.value.filter((c) => !keys.includes(connectionKey(c))))
  gone.forEach((c) => emit('disconnect', c))
  if (selected.value && keys.includes(selected.value)) selected.value = null
  const c = gone[0]!
  announce(gone.length === 1
    ? formatMessage(locale.connectionRemoved, { source: labelOf(c.source), target: labelOf(c.target) }, locale.lang)
    : formatMessage(locale.flowDeleted, { count: String(gone.length) }, locale.lang))
}
function onWireKey(key: string, e: KeyboardEvent) {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return
  const w = wires.value.find((x) => x.key === key)
  if (!w?.deletable) return
  e.preventDefault()
  remove([key])
}
// A click anywhere but on a wire (or its delete button) clears the selection
function onRootDown(e: PointerEvent) {
  const t = e.target as Element | null
  if (!t?.closest?.('[data-connection-wire], [data-connection-delete]')) selected.value = null
}

// ── Announcements ────────────────────────────────────────────────────────────────────────────────────────
const announcement = ref('')
function announce(m: string) {
  announcement.value = ''
  nextTick(() => (announcement.value = m))
}

// ── Drawing a wire: a drag, or picking both ends (tap or keyboard) ───────────────────────────────────────
const picked = ref<string | null>(null)
const drag = shallowRef<{ from: string; to: { x: number; y: number }; candidate: string | null; valid: boolean } | null>(null)
let gesture: { id: number; from: string; sx: number; sy: number; slop: number; active: boolean } | null = null

const fromPort = computed(() => drag.value?.from ?? picked.value)
function check(from: string, to: string) {
  const a = ports.value.get(from)
  const b = ports.value.get(to)
  return a && b ? checkConnection(a, b, local.value, props.isValidConnection) : null
}
const connected = computed(() => new Set(local.value.flatMap((c) => [c.source, c.target])))
const validTargets = computed(() => {
  const from = fromPort.value
  const out = new Set<string>()
  if (!from) return out
  for (const id of ports.value.keys()) if (check(from, id)?.valid) out.add(id)
  return out
})
function lookOf(id: string): PortLook {
  const d = drag.value
  if (id === fromPort.value) return 'picked'
  if (d && d.candidate === id) return d.valid ? 'valid' : 'invalid'
  if (validTargets.value.has(id)) return 'target'
  return connected.value.has(id) ? 'connected' : 'idle'
}

function toLocal(cx: number, cy: number) {
  const r = root.value!
  const box = r.getBoundingClientRect()
  return { x: cx - box.left - r.clientLeft + r.scrollLeft, y: cy - box.top - r.clientTop + r.scrollTop }
}

function onPortDown(id: string, e: PointerEvent) {
  if (props.disabled || e.button !== 0 || gesture) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement | null)?.focus?.({ preventScroll: true })
  measure()
  gesture = { id: e.pointerId, from: id, sx: e.clientX, sy: e.clientY, slop: e.pointerType === 'touch' ? 8 : 4, active: false }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}
function onMove(e: PointerEvent) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  if (!g.active) {
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < g.slop) return
    g.active = true
    picked.value = null
    document.body.style.userSelect = 'none'
    emit('connect-start', { port: g.from })
  }
  const p = toLocal(e.clientX, e.clientY)
  const from = g.from
  const near = nearestPort([...ports.value.values()].filter((q) => q.id !== from && check(from, q.id)), p.x, p.y, props.connectionRadius)
  const candidate = near?.port.id ?? null
  const valid = !!candidate && !!check(from, candidate)?.valid
  drag.value = { from, to: valid ? { x: near!.port.x, y: near!.port.y } : p, candidate, valid }
}
function onUp(e: PointerEvent) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  const d = drag.value
  endDrag()
  if (!g.active) return pick(g.from)
  const c = d?.candidate && d.valid ? check(d.from, d.candidate)!.connection : null
  emit('connect-end', { connection: c ? add(c) : null })
}
function onCancel(e: PointerEvent) {
  if (gesture && e.pointerId === gesture.id) {
    const active = gesture.active
    endDrag()
    if (active) emit('connect-end', { connection: null })
  }
}
function endDrag() {
  if (gesture?.active) document.body.style.userSelect = ''
  gesture = null
  drag.value = null
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
}

function add(c: PortConnection): PortConnection {
  const made = { ...c, id: c.id ?? `${c.source}->${c.target}` }
  commit([...local.value, made])
  emit('connect', made)
  announce(formatMessage(locale.flowConnected, { source: labelOf(made.source), target: labelOf(made.target) }, locale.lang))
  return made
}

// Tap or Enter: the first port picked waits for its other end; the same one again cancels
function pick(id: string) {
  if (props.disabled) return
  const from = picked.value
  if (!from) {
    picked.value = id
    announce(formatMessage(locale.connectionPicked, { port: labelOf(id) }, locale.lang))
    return
  }
  if (from === id) return cancelPick()
  const r = check(from, id)
  if (r?.valid) {
    picked.value = null
    add(r.connection)
  } else {
    announce(formatMessage(locale.connectionInvalid, { source: labelOf(from), target: labelOf(id) }, locale.lang))
  }
}
function cancelPick() {
  picked.value = null
  announce(locale.connectionCancelled)
}
useEscapeStack(() => !!picked.value || !!drag.value, () => {
  if (drag.value) {
    endDrag()
    emit('connect-end', { connection: null })
    announce(locale.connectionCancelled)
  } else cancelPick()
})

function onPortKey(id: string, e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    measure()
    pick(id)
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && !props.disabled) {
    const keys = local.value.filter((c) => (c.source === id || c.target === id) && c.deletable !== false).map(connectionKey)
    if (keys.length) {
      e.preventDefault()
      remove(keys)
    }
  }
}

// The wire being drawn: from the port it started at to the pointer (or the port it snapped to)
const preview = computed(() => {
  const d = drag.value
  if (!d) return null
  const a = ports.value.get(d.from)
  if (!a) return null
  const b = d.candidate && d.valid ? ports.value.get(d.candidate) : null
  const aSide = resolveSide(a.side, a, d.to, a.type === 'target' ? 'target' : 'source')
  const bSide = b ? resolveSide(b.side, b, a, 'target') : OPPOSITE_SIDE[aSide]
  // Drawn from a target, it runs backwards: its path is the same either way
  return { path: portPath(props.route, ends(a, d.to, aSide, bSide)).path, valid: d.valid }
})

provide(CONNECTION_LAYER_KEY, { register, refresh: queue, lookOf, onPortDown, onPortKey, picked })

defineExpose({
  /** Re-measures the ports now (after moving them in a way no observer sees) */
  update: measure,
  /** Cancels a wire being drawn or a picked port */
  cancel: () => { endDrag(); picked.value = null },
})
</script>

<template>
  <div ref="root" class="m3-connection-layer relative isolate" @pointerdown.capture="onRootDown">
    <slot />
    <svg
      ref="svg"
      class="pointer-events-none absolute top-0 left-0 overflow-visible"
      :class="props.wires === 'below' ? '-z-10' : 'z-[5]'"
      :width="size.width"
      :height="size.height"
      :viewBox="`0 0 ${size.width || 1} ${size.height || 1}`"
    >
      <g
        v-for="w in wires"
        :key="w.key"
        class="m3-connection-wire outline-none"
        :data-connection-wire="w.key"
        :tabindex="w.deletable ? 0 : undefined"
        :role="w.deletable ? 'button' : 'img'"
        :aria-label="w.label"
        :aria-pressed="w.deletable ? w.selected : undefined"
        @focus="selected = w.key"
        @click="selected = w.key"
        @keydown="onWireKey(w.key, $event)"
      >
        <!-- A wide invisible stroke takes the clicks -->
        <path :d="w.path" fill="none" stroke="transparent" stroke-width="16" :style="{ pointerEvents: 'stroke' }" :class="w.deletable && 'cursor-pointer'" />
        <path v-if="w.selected" :d="w.path" fill="none" stroke-width="10" stroke-linecap="round" class="m3-connection-wire-halo stroke-primary/24" />
        <slot
          name="wire"
          :connection="w.connection"
          :path="w.path"
          :source-x="w.sourceX"
          :source-y="w.sourceY"
          :target-x="w.targetX"
          :target-y="w.targetY"
          :selected="w.selected"
          :color="w.color"
        >
          <path
            :d="w.path"
            fill="none"
            stroke-linecap="round"
            class="m3-connection-wire-line transition-[stroke] duration-150 motion-reduce:transition-none"
            :stroke-dasharray="w.connection.dashed ? '6 4' : undefined"
            :style="{ stroke: w.color, strokeWidth: `${props.wireWidth + (w.selected ? 1 : 0)}px` }"
          />
        </slot>
      </g>
      <!-- The selected wire's delete button, for touch (no Delete key) -->
      <template v-for="w in wires" :key="`x-${w.key}`">
        <g
          v-if="w.selected && w.deletable"
          data-connection-delete
          role="button"
          :aria-label="locale.flowDeleteEdge"
          class="cursor-pointer"
          :transform="`translate(${w.labelX} ${w.labelY})`"
          :style="{ pointerEvents: 'all' }"
          @pointerdown.stop
          @click.stop="remove([w.key])"
        >
          <circle r="24" fill="transparent" />
          <circle r="12" class="fill-error-container stroke-surface" stroke-width="2" />
          <path d="M -4 -4 L 4 4 M 4 -4 L -4 4" stroke-width="2" stroke-linecap="round" class="stroke-on-error-container" />
        </g>
      </template>
      <path
        v-if="preview"
        class="m3-connection-preview fill-none"
        :class="preview.valid ? 'stroke-primary' : 'stroke-outline'"
        :d="preview.path"
        :stroke-width="props.wireWidth"
        stroke-linecap="round"
        :stroke-dasharray="preview.valid ? undefined : '6 4'"
      />
    </svg>
    <div class="sr-only" aria-live="polite">{{ announcement }}</div>
  </div>
</template>

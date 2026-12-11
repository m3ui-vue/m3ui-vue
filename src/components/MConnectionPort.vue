<script setup lang="ts">
/**
 * A point wires connect to, anywhere inside an MConnectionLayer: on a card, at the end of a list row, on a patch
 * bay. Drag from it to a compatible port to draw a wire, or tap/press Enter on it and then on the other end. Sits
 * centered on a side of its nearest positioned ancestor (`position`), or in the text flow with `inline`. MFlowHandle
 * is the same port for MFlow nodes.
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CONNECTION_LAYER_KEY, type ConnectionPortInfo } from '../composables/_connections'
import { PORT_PLACE, portDotClasses, type PortPlacement } from '../composables/_ports'
import { isRtl } from '../composables/_rtl'
import { TOUCH_TARGET } from '../composables/_touchTarget'

const props = withDefaults(defineProps<{
  /** Its id, unique in its layer: connections name their ends by it */
  id: string
  /** `source`: wires leave it; `target`: they arrive; `both`: either way (a patch-bay jack) */
  type?: 'source' | 'target' | 'both'
  /** Its side, where wires leave or arrive; `start`/`end` follow the text direction; default `end` for a source, `start` for a target, `auto` (the side facing the other end) for both */
  position?: 'start' | 'end' | 'top' | 'bottom' | 'left' | 'right' | 'auto'
  /** The kind of value it carries; a target takes wires of its own kind (or of any, without one) */
  kind?: string
  /** Kinds it takes besides its own; `'*'` for any */
  accepts?: string | string[]
  /** The most wires it takes */
  max?: number
  /** Ports of one group (one card, one list) never connect to each other */
  group?: string
  /** Off, no wire can be drawn to or from it (it's dimmed) */
  connectable?: boolean
  /** What screen readers call it; default its id */
  label?: string
  /** Sits in the text flow (a list row, a jack panel) instead of on its box's side */
  inline?: boolean
}>(), {
  type: 'both',
  position: undefined,
  kind: undefined,
  accepts: undefined,
  max: Infinity,
  group: undefined,
  connectable: true,
  label: undefined,
  inline: false,
})

const layer = inject(CONNECTION_LAYER_KEY, null)
const el = ref<HTMLElement>()
const placement = computed(() => props.position ?? (props.type === 'source' ? 'end' : props.type === 'target' ? 'start' : 'auto'))
// start/end on the box: logical classes, so the dot follows the nearest dir like the wires do
const LOGICAL_PLACE = {
  start: 'top-1/2 start-0 -translate-y-1/2 -translate-x-1/2 m3-rtl:translate-x-1/2',
  end: 'top-1/2 end-0 -translate-y-1/2 translate-x-1/2 m3-rtl:-translate-x-1/2',
}
const placeClass = computed(() => {
  const p = placement.value
  return p === 'start' || p === 'end' ? LOGICAL_PLACE[p] : PORT_PLACE[p]
})
const picked = computed(() => layer?.picked.value === props.id)
const look = computed(() => layer?.lookOf(props.id) ?? 'idle')
const canConnect = computed(() => props.connectable && !!layer)

function info(): ConnectionPortInfo {
  const p = placement.value
  let side: PortPlacement
  if (p === 'start' || p === 'end') side = (p === 'end') !== isRtl(el.value) ? 'right' : 'left'
  else side = p
  return {
    id: props.id,
    type: props.type,
    kind: props.kind,
    accepts: props.accepts == null ? undefined : Array.isArray(props.accepts) ? props.accepts : [props.accepts],
    max: props.max,
    group: props.group,
    connectable: props.connectable,
    label: props.label ?? props.id,
    side,
  }
}

let unregister: (() => void) | undefined
onMounted(() => {
  if (layer) unregister = layer.register(() => props.id, el.value!, info)
})
onBeforeUnmount(() => unregister?.())
watch(() => [props.type, props.position, props.kind, props.accepts, props.max, props.group, props.connectable, props.label], () => layer?.refresh(), { deep: true })
</script>

<template>
  <span
    ref="el"
    role="button"
    :tabindex="canConnect ? 0 : -1"
    :aria-label="label ?? id"
    :aria-pressed="picked"
    :aria-disabled="!canConnect || undefined"
    class="m3-connection-port z-10 box-border shrink-0 outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
    :class="[
      inline ? 'relative inline-block align-middle' : ['absolute', placeClass],
      TOUCH_TARGET,
      ...portDotClasses(look, true),
      !canConnect && 'pointer-events-none opacity-38',
    ]"
    :style="{ touchAction: 'none' }"
    :data-connection-port="id"
    :data-port-type="type"
    @pointerdown="canConnect && layer?.onPortDown(id, $event)"
    @keydown="canConnect && layer?.onPortKey(id, $event)"
  />
</template>

<script setup lang="ts">
/**
 * A connection point on a node in MFlow: drag from it to another node's handle to connect them. Sits centered on
 * its node's side (`position`); move it with your own classes or style (it's measured where it ends up). Give
 * each an `id` when a node has several of a type. Only inside a node (MFlowNode, or a `#node-<type>` slot).
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { FLOW_KEY, FLOW_NODE_KEY, type FlowPosition } from '../composables/useFlow'
import { PORT_PLACE, portDotClasses } from '../composables/_ports'
import { globalDefault } from '../composables/_useDefaults'
import { schemeSpring, useSpring } from '../composables/_useSpring'
import MShape from './MShape.vue'

const props = withDefaults(defineProps<{
  /** `source`: edges leave from it; `target`: they arrive */
  type?: 'source' | 'target'
  /** Its side; `'auto'` sits in the node's middle (or where you put it) and each edge leaves or arrives on the side facing its other end */
  position?: FlowPosition | 'auto'
  id?: string
  connectable?: boolean
  /**
   * M3 Expressive's look: a small bar along the side that springs longer under the pointer, and turns into a shape
   * while a connection leaves from it or would land on it. An expressive MFlowNode sets it on its own handles;
   * `createM3UI({ expressive: true })` turns it on
   */
  expressive?: boolean
}>(), {
  expressive: () => globalDefault('MFlowHandle', 'expressive', false),
  type: 'source',
  position: undefined,
  id: undefined,
  connectable: true,
})

const flow = inject(FLOW_KEY, null)
const state = inject(FLOW_NODE_KEY, null)
const el = ref<HTMLElement>()
const side = computed<FlowPosition | 'auto'>(() => props.position ?? (props.type === 'source' ? (flow?.direction.value === 'vertical' ? 'bottom' : 'right') : (flow?.direction.value === 'vertical' ? 'top' : 'left')))
const canConnect = computed(() => props.connectable && !!flow?.nodesConnectable.value && state?.node.value.connectable !== false)
const key = computed(() => `${state?.id}:${props.id ?? ''}:${props.type}`)
const candidate = computed(() => flow?.connectionTarget.value?.key === key.value ? flow.connectionTarget.value : null)

// The same port core as MConnectionPort: placement and the look of each state of a connection drag
const look = computed(() => (candidate.value ? (candidate.value.valid ? 'valid' : 'invalid') : 'idle'))

// The expressive look, drawn inside a box that never changes size: the handle's center is measured, and edges end there.
// A bar along the side (a dot for 'auto'); held by a connection it shrinks away under a shape that springs in
const over = ref(false)
const held = computed(() => look.value === 'valid' || (!!flow && flow.connectionSource.value === key.value))
const bar = ref<HTMLElement>()
const shape = ref<HTMLElement>()
const SHAPE = 24
const { snap } = useSpring(
  () => {
    if (!props.expressive) return [0, 0, 0]
    if (held.value) return [6, 6, SHAPE]
    const grown = canConnect.value && (over.value || look.value === 'invalid')
    if (side.value === 'auto') return grown ? [14, 14, 0] : [10, 10, 0]
    return grown ? [8, 24, 0] : [6, 14, 0]
  },
  ([thick, long, size]) => {
    if (bar.value) {
      const flat = side.value === 'top' || side.value === 'bottom'
      bar.value.style.width = `${Math.max(0, flat ? long! : thick!)}px`
      bar.value.style.height = `${Math.max(0, flat ? thick! : long!)}px`
    }
    if (shape.value) shape.value.style.transform = `scale(${Math.max(0, size!) / SHAPE})`
  },
  schemeSpring('fastSpatial', () => 'expressive'),
)
// Turned on live (a ref in createM3UI): the bar only exists after this render
watch(() => props.expressive, snap, { flush: 'post' })
const barColor = computed(() => (look.value === 'invalid' ? 'bg-error' : over.value || held.value || state?.selected.value ? 'bg-primary' : 'bg-outline'))

let unregister: (() => void) | undefined
onMounted(() => {
  if (!flow || !state) return
  unregister = flow.registerHandle(state.id, el.value!, () => ({ id: props.id ?? null, type: props.type, position: side.value, connectable: canConnect.value }))
})
onBeforeUnmount(() => unregister?.())
</script>

<template>
  <div
    ref="el"
    class="m3-flow-handle absolute z-10"
    :class="[
      PORT_PLACE[side],
      ...(expressive
        ? ['flex size-2.5 items-center justify-center before:absolute before:-inset-2.5 before:rounded-full', canConnect ? 'cursor-crosshair' : 'opacity-0']
        : portDotClasses(look, canConnect)),
    ]"
    :data-flow-handle="type"
    :data-handle-id="id"
    :data-flow-connectable="canConnect"
    aria-hidden="true"
    @pointerenter="over = $event.pointerType !== 'touch'"
    @pointerleave="over = false"
  >
    <template v-if="expressive">
      <!-- The surface-colored rim keeps it apart from the card's border, like the slider's handle from its track -->
      <span ref="bar" class="m3-flow-handle-bar pointer-events-none absolute rounded-full ring-2 ring-surface transition-[background-color] duration-150 motion-reduce:transition-none" :class="barColor" />
      <span ref="shape" class="m3-flow-handle-shape pointer-events-none absolute text-primary" :style="{ width: `${SHAPE}px`, height: `${SHAPE}px` }">
        <MShape v-if="canConnect" shape="Sunny" class="size-full" />
      </span>
    </template>
  </div>
</template>

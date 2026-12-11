<script setup lang="ts">
/**
 * A connection point on a node in MFlow: drag from it to another node's handle to connect them. Sits centered on
 * its node's side (`position`); move it with your own classes or style (it's measured where it ends up). Give
 * each an `id` when a node has several of a type. Only inside a node (MFlowNode, or a `#node-<type>` slot).
 */
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { FLOW_KEY, FLOW_NODE_KEY, type FlowPosition } from '../composables/useFlow'
import { PORT_PLACE, portDotClasses } from '../composables/_ports'

const props = withDefaults(defineProps<{
  /** `source`: edges leave from it; `target`: they arrive */
  type?: 'source' | 'target'
  /** Its side; `'auto'` sits in the node's middle (or where you put it) and each edge leaves or arrives on the side facing its other end */
  position?: FlowPosition | 'auto'
  id?: string
  connectable?: boolean
}>(), {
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
    :class="[PORT_PLACE[side], ...portDotClasses(look, canConnect)]"
    :data-flow-handle="type"
    :data-handle-id="id"
    :data-flow-connectable="canConnect"
    aria-hidden="true"
  />
</template>

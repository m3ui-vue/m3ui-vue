<script lang="ts">
/** The status of an agent or a tool in a run */
export type AgentStatus = 'idle' | 'running' | 'done' | 'error'

/** An agent, tool, model or person taking part in a run */
export interface AgentGraphNode {
  id: string
  /** Its name */
  label: string
  /** What it is: picks the default icon (agent `smart_toy`, tool `build`, model `neurology`, human `person`, data `database`) */
  kind?: 'agent' | 'tool' | 'model' | 'human' | 'data' | (string & {})
  /** A Material Symbol instead of the kind's */
  icon?: string
  /** Where it is in the run */
  status?: AgentStatus
  /** A line under the name (default: the status) */
  subtitle?: string
  /** What the details panel shows: a string, or an object as a JSON tree */
  detail?: unknown
  /** How long it ran, already formatted ("2.4 s") */
  duration?: string
}

/** A channel between two nodes: who hands work or messages to whom */
export interface AgentGraphLink {
  id?: string
  source: string
  target: string
  /** A short label on the edge ("plan", "results") */
  label?: string
  /** A message is in flight on it: the edge animates in primary */
  active?: boolean
  /** It failed: the edge turns to the error color */
  error?: boolean
}
</script>

<script setup lang="ts">
/**
 * A multi-agent or workflow run drawn as a graph on MFlow: agents, tools and models as nodes with their live status
 * (idle, running with a pulse and a spinner, done, failed), edges that animate while a message is in flight on
 * them, laid out automatically (layered) and fitted to view as the run grows. Click a node for its details panel
 * (its `detail` as text or a JSON tree). Not an M3 component (built from M3 pieces). From
 * `@m3ui-vue/m3ui-vue/flow`. Pan, zoom and the controls work as in MFlow; the graph itself is read-only.
 *
 * @slot node Replaces a node's content inside its card; `node`, `selected`
 * @slot details Replaces the details panel's body; `node`, `close()`
 * @slot default Drawn over the canvas, like MFlow's (panels of yours)
 * @event node-click A node was clicked (it also becomes `selected`)
 */
import { computed, ref, watch } from 'vue'
import MFlow from './MFlow.vue'
import MFlowNode from './MFlowNode.vue'
import MFlowControls from './MFlowControls.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MJsonViewer from './MJsonViewer.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import type { FlowEdge, FlowNode } from '../composables/useFlow'
import { useLocale } from '../composables/useLocale'
import { RUN_STATUS_KEY, RUN_STATUS_LOOK } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** The agents, tools and models */
    nodes: AgentGraphNode[]
    /** Who talks to whom */
    links: AgentGraphLink[]
    /** Which way the run flows */
    direction?: 'horizontal' | 'vertical'
    /** Shows MFlow's zoom / fit controls */
    controls?: boolean
    /** Shows the details panel for the selected node */
    details?: boolean
    /** Accessible name (default: the locale's "Agent run") */
    label?: string
    /** The smallest zoom the automatic fit goes down to, so labels stay legible; a longer run starts at its first node and pans */
    minFitZoom?: number
  }>(),
  { direction: 'horizontal', controls: true, details: true, minFitZoom: 0.7 },
)

/** The selected node's id (v-model:selected) */
const selected = defineModel<string | null>('selected', { default: null })
const emit = defineEmits<{ 'node-click': [node: AgentGraphNode] }>()

const t = useLocale()

const KIND_ICON: Record<string, string> = { agent: 'smart_toy', tool: 'build', model: 'neurology', human: 'person', data: 'database' }
const STATUS_COLOR: Record<AgentStatus, 'primary' | 'secondary' | 'tertiary' | 'error' | 'neutral'> = {
  idle: 'neutral',
  running: 'primary',
  done: 'secondary',
  error: 'error',
}

// Positions live here (MFlow's layout writes them back), so a status change keeps the layout
const flowNodes = ref<FlowNode<AgentGraphNode>[]>([])
watch(
  () => props.nodes,
  (list) => {
    const old = new Map(flowNodes.value.map((n) => [n.id, n]))
    flowNodes.value = list.map((a) => ({
      id: a.id,
      type: 'agent',
      position: old.get(a.id)?.position ?? { x: 0, y: 0 },
      data: a,
      connectable: false,
      deletable: false,
    }))
  },
  { immediate: true, deep: true },
)

const flowEdges = computed<FlowEdge[]>(() =>
  props.links.map((l, i) => ({
    id: l.id ?? `${l.source}>${l.target}#${i}`,
    source: l.source,
    target: l.target,
    label: l.label,
    animated: l.active || false,
    color: l.error ? 'var(--color-error)' : l.active ? 'var(--color-primary)' : undefined,
    width: l.active ? 2.5 : undefined,
    labelTone: l.error ? 'error' : l.active ? 'primary' : 'neutral',
    selectable: false,
    deletable: false,
    reconnectable: false,
  })),
)

const current = computed(() => props.nodes.find((n) => n.id === selected.value) ?? null)
const statusOf = (n: AgentGraphNode): AgentStatus => n.status ?? 'idle'
const statusText = (s: AgentStatus) => t[RUN_STATUS_KEY[s]]
const isTree = (v: unknown) => v !== null && typeof v === 'object'

function onNodeClick(node: FlowNode) {
  const a = props.nodes.find((n) => n.id === node.id)
  if (!a) return
  selected.value = a.id
  emit('node-click', a)
}
</script>

<template>
  <div class="m3-agent-graph relative overflow-hidden rounded-xl bg-surface-container-lowest" role="group" :aria-label="label ?? t.aiAgentGraph">
    <MFlow
      v-model:nodes="flowNodes"
      :edges="flowEdges"
      :direction="direction"
      layout="layered"
      fit-view
      :fit-options="{ minZoom: minFitZoom, align: 'start' }"
      :nodes-connectable="false"
      :edges-reconnectable="false"
      :delete-keys="null"
      :history="false"
      :label="label ?? t.aiAgentGraph"
      class="absolute inset-0"
      @node-click="onNodeClick"
    >
      <template #node-agent="{ node, data }">
        <MFlowNode
          :label="data.label"
          :subtitle="data.subtitle ?? statusText(statusOf(data))"
          :icon="data.icon ?? KIND_ICON[data.kind ?? 'agent'] ?? 'smart_toy'"
          :color="STATUS_COLOR[statusOf(data)]"
          :variant="node.id === selected ? 'filled' : 'outlined'"
          class="m3-agent-graph__node"
          :class="statusOf(data) === 'running' && 'm3-agent-graph__node--running'"
          :data-status="statusOf(data)"
        >
          <template #trailing>
            <span class="flex size-6 items-center justify-center" :aria-label="statusText(statusOf(data))" role="img">
              <MCircleProgressBar v-if="statusOf(data) === 'running'" indeterminate :size="20" :thickness="2.5" hide-label aria-hidden="true" />
              <MIcon
                v-else
                :name="RUN_STATUS_LOOK[statusOf(data)].icon"
                :size="20"
                :filled="RUN_STATUS_LOOK[statusOf(data)].filled"
                :class="RUN_STATUS_LOOK[statusOf(data)].color"
              />
            </span>
          </template>
          <slot name="node" :node="data" :selected="node.id === selected">
            <p v-if="data.duration" class="px-3 pb-2 text-label-small tabular-nums text-on-surface-variant">{{ data.duration }}</p>
          </slot>
        </MFlowNode>
      </template>

      <MFlowControls v-if="controls" position="bottom-left" :lock="false" :history="false" :delete="false" />
      <slot />
    </MFlow>

    <Transition
      enter-active-class="transition-[opacity,transform] duration-200 ease-out"
      enter-from-class="opacity-0 translate-y-2"
      leave-active-class="transition-[opacity,transform] duration-150 ease-in"
      leave-to-class="opacity-0 translate-y-2"
    >
      <aside
        v-if="details && current"
        class="absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] flex-col overflow-hidden rounded-2xl bg-surface-container-high shadow-elevation-2 sm:inset-x-auto sm:end-2 sm:top-2 sm:bottom-2 sm:max-h-none sm:w-80"
        :aria-label="current.label"
      >
        <header class="flex items-center gap-2 py-2 pe-1 ps-4">
          <MIcon :name="current.icon ?? KIND_ICON[current.kind ?? 'agent'] ?? 'smart_toy'" :size="20" class="shrink-0 text-on-surface-variant" />
          <h4 class="min-w-0 flex-1 truncate text-title-small text-on-surface">{{ current.label }}</h4>
          <MIconButton icon="close" size="sm" :label="t.close" @click="selected = null" />
        </header>
        <div class="flex items-center gap-2 px-4 pb-2 text-label-medium">
          <span class="inline-flex items-center gap-1" :class="RUN_STATUS_LOOK[statusOf(current)].color">
            <MIcon :name="RUN_STATUS_LOOK[statusOf(current)].icon" :size="16" :filled="RUN_STATUS_LOOK[statusOf(current)].filled" />
            {{ statusText(statusOf(current)) }}
          </span>
          <span v-if="current.duration" class="tabular-nums text-on-surface-variant">· {{ current.duration }}</span>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4 text-body-medium text-on-surface-variant" data-flow-nowheel>
          <slot name="details" :node="current" :close="() => (selected = null)">
            <MJsonViewer v-if="isTree(current.detail)" :data="current.detail" :root-name="current.label" :expand-depth="2" />
            <p v-else-if="current.detail != null" class="whitespace-pre-wrap">{{ String(current.detail) }}</p>
          </slot>
        </div>
      </aside>
    </Transition>
  </div>
</template>

<style>
@layer base {
  .m3-agent-graph {
    height: 24rem;
  }
}
.m3-agent-graph__node--running {
  animation: m3-agent-pulse 1.6s ease-in-out infinite;
}
@keyframes m3-agent-pulse {
  0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary) 35%, transparent); }
  50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--color-primary) 0%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .m3-agent-graph__node--running { animation: none; }
}
:root[data-m3-motion='reduce'] .m3-agent-graph__node--running { animation: none; }
</style>

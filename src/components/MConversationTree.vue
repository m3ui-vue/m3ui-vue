<script setup lang="ts">
/**
 * A map of a branching AI conversation: one dot per message (user and assistant in their own colors), one row per
 * turn, and every edit or regenerated reply branching off to the side, with the thread on screen (the path to the
 * active leaf) drawn in primary. Click a dot to jump to that branch (its newest leaf). Not an M3 component (built from
 * M3 pieces). Keyboard: the arrows walk the tree (up / down along a thread, left / right between versions), Enter
 * opens the focused branch. The data is a flat list of `ConversationNode`s; `conversationTree` helpers
 * (`conversationPath`, `switchBranch`, `branchFrom`…) work on the same list.
 *
 * @slot node Replaces a dot's content; `node`, `active` (on the thread), `current` (the active leaf)
 * @event select A node was chosen (before `active` moves to its leaf)
 */
import { computed, nextTick, ref } from 'vue'
import { useLocale } from '../composables/useLocale'
import {
  conversationPath,
  conversationSiblings,
  deepestLeaf,
  indexConversation,
  layoutConversationTree,
  type ConversationNode,
} from '../composables/conversationTree'

const props = withDefaults(
  defineProps<{
    /** The messages */
    nodes: ConversationNode[]
    /** Space between columns, in px */
    colGap?: number
    /** Space between rows, in px */
    rowGap?: number
    /** Dot diameter, in px */
    dotSize?: number
    /** Accessible name (default: the locale's "Conversation branches") */
    label?: string
  }>(),
  { colGap: 24, rowGap: 22, dotSize: 12 },
)

/** The active leaf's id: the end of the thread on screen (v-model:active) */
const active = defineModel<string | undefined>('active')
const emit = defineEmits<{ select: [node: ConversationNode] }>()

const t = useLocale()
const layout = computed(() => layoutConversationTree(props.nodes))
const index = computed(() => indexConversation(props.nodes))
const leaf = computed(() => {
  if (active.value && index.value.byId.has(active.value)) return active.value
  const root = index.value.children.get(null)?.[0]
  return root ? deepestLeaf(props.nodes, root.id) : undefined
})
const pathIds = computed(() => new Set(conversationPath(props.nodes, leaf.value).map((n) => n.id)))

const PAD = 10
const x = (col: number) => PAD + props.dotSize / 2 + col * props.colGap
const y = (row: number) => PAD + props.dotSize / 2 + row * props.rowGap
const width = computed(() => PAD * 2 + props.dotSize + Math.max(0, layout.value.cols - 1) * props.colGap)
const height = computed(() => PAD * 2 + props.dotSize + Math.max(0, layout.value.rows - 1) * props.rowGap)

const dots = computed(() =>
  props.nodes
    .filter((n) => layout.value.positions.has(n.id))
    .map((n) => {
      const p = layout.value.positions.get(n.id)!
      return { node: n, cx: x(p.col), cy: y(p.row), onPath: pathIds.value.has(n.id), current: n.id === leaf.value }
    }),
)
const edges = computed(() =>
  dots.value
    .filter((d) => d.node.parentId && layout.value.positions.has(d.node.parentId))
    .map((d) => {
      const p = layout.value.positions.get(d.node.parentId!)!
      const px = x(p.col)
      const py = y(p.row)
      const my = (py + d.cy) / 2
      const path = px === d.cx ? `M${px},${py}L${d.cx},${d.cy}` : `M${px},${py}C${px},${my} ${d.cx},${my - props.rowGap * 0.15} ${d.cx},${d.cy}`
      return { id: d.node.id, path, onPath: d.onPath && pathIds.value.has(d.node.parentId!) }
    }),
)

const ROLE_NAME = computed<Record<string, string>>(() => ({ user: t.aiYou, assistant: t.aiAssistant }))
function nodeLabel(n: ConversationNode) {
  const who = ROLE_NAME.value[n.role ?? ''] ?? n.role ?? ''
  const text = (n.content ?? '').replace(/\s+/g, ' ').trim()
  return [who, text.length > 80 ? `${text.slice(0, 80)}…` : text].filter(Boolean).join(': ')
}
const dotColor = (n: ConversationNode) => (n.role === 'user' ? 'secondary' : n.role === 'assistant' ? 'primary' : 'tertiary')

// ── Choosing and keyboard ────────────────────────────────────────────────────
const focused = ref<string | undefined>()
const rootEl = ref<HTMLElement>()
const tabStop = computed(() => (focused.value && index.value.byId.has(focused.value) ? focused.value : leaf.value))

function choose(n: ConversationNode) {
  emit('select', n)
  active.value = deepestLeaf(props.nodes, n.id, pathIds.value)
  focused.value = n.id
}

function focusNode(id: string | undefined) {
  if (!id) return
  focused.value = id
  nextTick(() => rootEl.value?.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(id)}"]`)?.focus())
}

function onKeydown(e: KeyboardEvent, n: ConversationNode) {
  // A drawing: physical, like the charts (versions always step to the right)
  const key = e.key
  const kids = index.value.children.get(n.id) ?? []
  const sibs = conversationSiblings(props.nodes, n.id)
  const i = sibs.findIndex((s) => s.id === n.id)
  if (key === 'ArrowUp') focusNode(n.parentId ?? undefined)
  else if (key === 'ArrowDown') focusNode((kids.find((k) => pathIds.value.has(k.id)) ?? kids[0])?.id)
  else if (key === 'ArrowLeft') focusNode(sibs[i - 1]?.id)
  else if (key === 'ArrowRight') focusNode(sibs[i + 1]?.id)
  else if (key === 'Home') focusNode(index.value.children.get(null)?.[0]?.id)
  else if (key === 'End') focusNode(leaf.value)
  else if (key === 'Enter' || key === ' ') choose(n)
  else return
  e.preventDefault()
}
</script>

<template>
  <div
    ref="rootEl"
    class="m3-conversation-tree relative overflow-auto"
    role="tree"
    :aria-label="label ?? t.aiConversationTree"
  >
    <div class="relative" dir="ltr" :style="{ width: `${width}px`, height: `${height}px` }">
      <svg class="pointer-events-none absolute inset-0" :width="width" :height="height" aria-hidden="true" dir="ltr">
        <path
          v-for="e in edges"
          :key="e.id"
          :d="e.path"
          fill="none"
          stroke-linecap="round"
          :stroke="e.onPath ? 'var(--color-primary)' : 'var(--color-outline-variant)'"
          :stroke-width="e.onPath ? 2.5 : 1.5"
          class="transition-[stroke] duration-300"
        />
      </svg>
      <button
        v-for="d in dots"
        :key="d.node.id"
        type="button"
        role="treeitem"
        :data-node-id="d.node.id"
        :tabindex="d.node.id === tabStop ? 0 : -1"
        :aria-label="nodeLabel(d.node)"
        :aria-selected="d.current"
        :aria-current="d.current ? 'true' : undefined"
        :title="nodeLabel(d.node)"
        class="m3-conversation-tree__dot absolute flex items-center justify-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
        :style="{
          left: `${d.cx - 12}px`,
          top: `${d.cy - 12}px`,
          width: '24px',
          height: '24px',
          '--m3-dot': `var(--color-${dotColor(d.node)})`,
        }"
        :data-role="d.node.role"
        :data-on-path="d.onPath || undefined"
        @click="choose(d.node)"
        @keydown="onKeydown($event, d.node)"
        @focus="focused = d.node.id"
      >
        <slot name="node" :node="d.node" :active="d.onPath" :current="d.current">
          <span
            class="block rounded-full border-2 transition-[background-color,transform,box-shadow] duration-300"
            :class="d.current && 'scale-125'"
            :style="{
              width: `${dotSize}px`,
              height: `${dotSize}px`,
              borderColor: d.onPath ? 'var(--m3-dot)' : 'var(--color-outline)',
              backgroundColor: d.onPath ? 'var(--m3-dot)' : 'var(--color-surface)',
              boxShadow: d.current ? '0 0 0 3px color-mix(in srgb, var(--m3-dot) 30%, transparent)' : undefined,
            }"
          />
        </slot>
      </button>
    </div>
  </div>
</template>

<style>
.m3-conversation-tree__dot::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 9999px;
  background: var(--color-on-surface);
  opacity: 0;
  transition: opacity 150ms;
}
.m3-conversation-tree__dot:hover::before { opacity: 0.08; }
.m3-conversation-tree__dot:active::before { opacity: 0.1; }
</style>

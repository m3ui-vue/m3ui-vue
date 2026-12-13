<script setup lang="ts">
/**
 * The "‹ 2/3 ›" switch under a message that has several versions (it was edited, or its reply regenerated): the
 * arrows move the thread to the previous or next version, followed down to that version's newest reply. Not an M3
 * component (built from M3 pieces). Put it in MAiMessage's `#actions` (or `#footer`) slot with the message's id;
 * it hides itself while the message has a single version. Works on the same `ConversationNode` list as
 * MConversationTree.
 *
 * @event change The thread moved to another version: the new active leaf's id
 */
import { computed } from 'vue'
import MIconButton from './MIconButton.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { branchPosition, switchBranch, type ConversationNode } from '../composables/conversationTree'

const props = withDefaults(
  defineProps<{
    /** The whole conversation */
    nodes: ConversationNode[]
    /** The message (on the active thread) whose versions it switches */
    nodeId: string
    /** Show it even when there's a single version */
    alwaysShow?: boolean
    /** Disables the arrows (e.g. while a reply streams) */
    disabled?: boolean
  }>(),
  { alwaysShow: false, disabled: false },
)

/** The active leaf's id (v-model:active) */
const active = defineModel<string | undefined>('active')
const emit = defineEmits<{ change: [leafId: string] }>()

const t = useLocale()
const pos = computed(() => branchPosition(props.nodes, props.nodeId))

function go(delta: number) {
  const next = switchBranch(props.nodes, active.value ?? props.nodeId, props.nodeId, delta)
  if (next === active.value) return
  active.value = next
  emit('change', next)
}
</script>

<template>
  <div
    v-if="alwaysShow || pos.count > 1"
    class="m3-branch-navigator inline-flex items-center text-label-medium tabular-nums text-on-surface-variant"
    role="group"
    :aria-label="formatMessage(t.aiBranch, { index: pos.index, count: pos.count }, t.lang)"
  >
    <MIconButton icon="chevron_left" size="xs" :label="t.aiPrevBranch" :disabled="disabled || pos.index <= 1" @click="go(-1)" />
    <span class="min-w-8 text-center" aria-hidden="true">{{ pos.index }}/{{ pos.count }}</span>
    <MIconButton icon="chevron_right" size="xs" :label="t.aiNextBranch" :disabled="disabled || pos.index >= pos.count" @click="go(1)" />
  </div>
</template>

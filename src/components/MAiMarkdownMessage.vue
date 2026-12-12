<script setup lang="ts">
/**
 * MAiMessage with its text rendered as markdown (MMarkdown: headings, lists, tables, links, highlighted code blocks
 * with a copy button), re-rendered as each streamed chunk arrives. Lives in `@m3ui-vue/m3ui-vue/markdown` so
 * markdown-it stays out of the main entry. Not an M3 component.
 *
 * @slot default Above the text: MThinking, MToolCallCard, attachments
 * @slot avatar Replaces the avatar
 * @slot footer Below the text, above the actions
 * @slot actions Extra buttons at the end of the actions row; `content`
 * @event copy The copy action wrote `content` to the clipboard
 * @event regenerate The regenerate action (or the error's retry) was pressed
 * @event update:feedback The thumbs changed (`'up'`, `'down'` or `null`)
 */
import { computed } from 'vue'
import MAiMessage from './MAiMessage.vue'
import MMarkdown from './MMarkdown.vue'
import type { AiMessageProps } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<
    AiMessageProps & {
      /** Convert single newlines to `<br>` */
      breaks?: boolean
      /** Turn bare URLs into links */
      linkify?: boolean
    }
  >(),
  { role: 'assistant', content: '', streaming: false, smooth: false, feedback: null, breaks: true, linkify: true },
)

const emit = defineEmits<{
  copy: [text: string]
  regenerate: []
  'update:feedback': [value: 'up' | 'down' | null]
}>()

const messageProps = computed(() => {
  const { breaks: _b, linkify: _l, ...rest } = props
  return rest
})
</script>

<template>
  <MAiMessage
    v-bind="messageProps"
    @copy="emit('copy', $event)"
    @regenerate="emit('regenerate')"
    @update:feedback="emit('update:feedback', $event)"
  >
    <template v-if="$slots.default" #default><slot /></template>
    <template v-if="$slots.avatar" #avatar><slot name="avatar" /></template>
    <template #content="{ content: text }">
      <MMarkdown
        v-if="text"
        :source="text"
        :breaks="breaks"
        :linkify="linkify"
        copy-code
        class="m3-ai-markdown"
        :class="role === 'user' ? '!text-inherit' : ''"
      />
    </template>
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
    <template v-if="$slots.actions" #actions="scope"><slot name="actions" v-bind="scope" /></template>
  </MAiMessage>
</template>

<style>
.m3-ai-markdown > :first-child { margin-top: 0; }
.m3-ai-markdown > :last-child { margin-bottom: 0; }
</style>

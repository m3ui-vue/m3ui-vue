<script lang="ts">
export type { AiMessageAction } from '../composables/_aiKit'
</script>

<script setup lang="ts">
/**
 * One message of an AI chat. Not an M3 component (built from M3 pieces). An `assistant` reply is full-width text with
 * an optional avatar and an actions row (copy, regenerate, thumbs up/down); a `user` message is a bubble at the end
 * side. While `streaming`, a cursor follows the text and the actions wait; append each chunk to `content` as it
 * arrives (`smooth` reveals bursty chunks at an even pace). Fenced ``` code blocks get their own box with a copy
 * button; for full markdown use `MAiMarkdownMessage` from `@m3ui-vue/m3ui-vue/markdown`, or render `content` yourself
 * in the `#content` slot.
 *
 * @slot default Above the text: MThinking, MToolCallCard, attachments
 * @slot content Replaces the text rendering; `content` (the text shown so far) and `streaming`
 * @slot avatar Replaces the avatar
 * @slot footer Below the text, above the actions: sources, follow-up chips
 * @slot actions Extra buttons at the end of the actions row; `content`
 * @event copy The copy action wrote `content` to the clipboard
 * @event regenerate The regenerate action (or the error's retry) was pressed
 * @event update:feedback The thumbs changed (`'up'`, `'down'` or `null` when pressed again)
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import MAvatar from './MAvatar.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MCopyButton from './MCopyButton.vue'
import MAiCodeBlock from './_MAiCodeBlock.vue'
import { useLocale } from '../composables/useLocale'
import { splitCodeFences, type AiMessageAction, type AiMessageProps } from '../composables/_aiKit'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<AiMessageProps>(),
  { role: 'assistant', content: '', streaming: false, smooth: false, feedback: null },
)

const emit = defineEmits<{
  copy: [text: string]
  regenerate: []
  'update:feedback': [value: 'up' | 'down' | null]
}>()

const t = useLocale()
const isUser = computed(() => props.role === 'user')
const actionList = computed<AiMessageAction[]>(() => props.actions ?? (isUser.value ? [] : ['copy', 'regenerate', 'like', 'dislike']))

// Smooth reveal: how many characters of `content` are on screen
const revealed = ref(props.content.length)
let raf = 0
let last = 0
function step(time: number) {
  const dt = last ? Math.min(0.1, (time - last) / 1000) : 1 / 60
  last = time
  const target = props.content.length
  const backlog = target - revealed.value
  if (backlog <= 0) {
    raf = 0
    last = 0
    return
  }
  // ~60 chars/s at least, and the backlog drains in about a third of a second
  revealed.value = Math.min(target, revealed.value + Math.max(1, Math.ceil(Math.max(60, backlog * 3) * dt)))
  raf = requestAnimationFrame(step)
}
watch(
  () => props.content,
  (text, old) => {
    const smooth = props.smooth && !shouldReduceMotion() && typeof requestAnimationFrame !== 'undefined'
    // Replaced rather than appended to (another message, an edit): no catching up
    if (!smooth || !text.startsWith(old ?? '')) {
      cancelAnimationFrame(raf)
      raf = 0
      revealed.value = text.length
      return
    }
    if (!raf) raf = requestAnimationFrame(step)
  },
)
onBeforeUnmount(() => cancelAnimationFrame(raf))

const shown = computed(() => (props.smooth ? props.content.slice(0, revealed.value) : props.content))
const segments = computed(() => splitCodeFences(shown.value))
const live = computed(() => props.streaming || shown.value.length < props.content.length)

function toggle(v: 'up' | 'down') {
  emit('update:feedback', props.feedback === v ? null : v)
}
</script>

<template>
  <article
    class="m3-ai-message"
    :class="[isUser ? 'justify-end' : 'justify-start', live && 'm3-ai-message--streaming']"
    :aria-label="name ?? (isUser ? t.aiYou : t.aiAssistant)"
    :aria-busy="live || undefined"
    :data-role="role"
  >
    <!-- Without a name the 32px avatar rises 4px so it centers on the body's first 24px line -->
    <div v-if="!isUser && ($slots.avatar || avatar || avatarSrc || avatarIcon)" class="shrink-0" :class="!name && '-mt-1'">
      <slot name="avatar">
        <MAvatar :name="avatar" :src="avatarSrc" :icon="avatarIcon" :size="32" />
      </slot>
    </div>

    <div class="flex min-w-0 flex-col" :class="isUser ? 'max-w-[80%] items-end' : 'flex-1 items-stretch'">
      <p v-if="name" class="mb-1 text-label-medium text-on-surface-variant" :class="isUser ? 'pe-1' : ''">{{ name }}</p>

      <slot />

      <div
        v-if="content || streaming || $slots.content"
        class="m3-ai-body min-w-0 text-body-large"
        :class="isUser
          ? 'rounded-[20px] rounded-ee-sm bg-secondary-container px-4 py-2.5 text-on-secondary-container'
          : 'text-on-surface'"
      >
        <slot name="content" :content="shown" :streaming="live">
          <div v-if="shown" class="m3-ai-text">
            <template v-for="(seg, i) in segments" :key="i">
              <p v-if="seg.type === 'text'" class="whitespace-pre-wrap break-words">{{ seg.text }}</p>
              <MAiCodeBlock v-else :code="seg.code" :lang="seg.lang" />
            </template>
          </div>
        </slot>
        <span v-if="live && !shown" class="m3-ai-cursor" aria-hidden="true" />
      </div>

      <div v-if="error" class="mt-2 flex items-center gap-2 rounded-xl bg-error-container py-1 ps-3 pe-1 text-body-medium text-on-error-container" role="alert">
        <MIcon name="error" :size="20" class="shrink-0" />
        <span class="min-w-0 flex-1">{{ error }}</span>
        <MIconButton icon="refresh" :label="t.aiRegenerate" size="xs" content-color="on-error-container" @click="emit('regenerate')" />
      </div>

      <slot name="footer" />

      <div
        v-if="!live && ((actionList.length && content) || $slots.actions)"
        class="m3-ai-actions mt-1 flex flex-wrap items-center gap-0.5"
        :class="isUser ? 'justify-end' : '-ms-2'"
      >
        <template v-for="a in actionList" :key="a">
          <MCopyButton v-if="a === 'copy'" :value="content" @copied="emit('copy', $event)" />
          <MIconButton v-else-if="a === 'regenerate'" icon="refresh" :label="t.aiRegenerate" vibrant @click="emit('regenerate')" />
          <MIconButton
            v-else-if="a === 'like'"
            icon="thumb_up"
            :label="t.aiGoodResponse"
            :checked="feedback === 'up'"
            :icon-filled="feedback === 'up'"
            vibrant
            @update:checked="toggle('up')"
          />
          <MIconButton
            v-else-if="a === 'dislike'"
            icon="thumb_down"
            :label="t.aiBadResponse"
            :checked="feedback === 'down'"
            :icon-filled="feedback === 'down'"
            vibrant
            @update:checked="toggle('down')"
          />
        </template>
        <slot name="actions" :content="content" />
      </div>
    </div>
  </article>
</template>

<style>
@layer base {
  .m3-ai-message {
    display: flex;
    gap: 12px;
  }
}
.m3-ai-message .m3-ai-text > p + p {
  margin-top: 0.75em;
}
.m3-ai-cursor,
.m3-ai-message--streaming .m3-ai-body > :last-child > :last-child::after {
  content: '';
  display: inline-block;
  width: 0.6em;
  height: 0.6em;
  margin-inline-start: 0.25em;
  border-radius: 9999px;
  background: currentColor;
  vertical-align: middle;
  animation: m3-ai-cursor 1s ease-in-out infinite;
}
@keyframes m3-ai-cursor {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.8); }
}
@media (prefers-reduced-motion: reduce) {
  .m3-ai-cursor,
  .m3-ai-message--streaming .m3-ai-body > :last-child > :last-child::after {
    animation: none;
  }
}
:root[data-m3-motion='reduce'] .m3-ai-cursor,
:root[data-m3-motion='reduce'] .m3-ai-message--streaming .m3-ai-body > :last-child > :last-child::after {
  animation: none;
}
</style>

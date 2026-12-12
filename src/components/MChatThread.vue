<script setup lang="ts">
/**
 * The scrolling column of a chat. Not an M3 component. It keeps to the bottom while new messages and streamed text
 * come in, stops following as soon as the user scrolls up to read, and shows a "jump to latest" FAB that takes them back
 * down (and follows again). Give it a height (`flex-1` in a column, `h-[600px]`…); the messages go in the default slot.
 * Call `scrollToBottom()` from a template ref after the user sends, so their own message is always in view.
 *
 * @slot default The messages
 * @slot jump Replaces the jump-to-latest FAB; `visible`, `jump()`
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import MFab from './MFab.vue'
import { useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'

const props = withDefaults(
  defineProps<{
    /** Follow new content while the user is at the bottom */
    follow?: boolean
    /** How close to the bottom (px) still counts as "at the bottom" */
    threshold?: number
    /** Show the jump-to-latest FAB while scrolled up */
    jumpButton?: boolean
    /** Classes for the box around the messages (padding, max width, gap) */
    contentClass?: string
    /** A reply is streaming: marks the log busy so screen readers read it once it's complete */
    busy?: boolean
  }>(),
  { follow: true, threshold: 48, jumpButton: true, busy: false },
)

const emit = defineEmits<{
  /** The user reached or left the bottom */
  'update:atBottom': [atBottom: boolean]
}>()

const t = useLocale()
const scroller = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const atBottom = ref(true)
let observer: ResizeObserver | null = null
// A smooth jump passes through positions above the bottom: they don't count as the user leaving it
let jumping: ReturnType<typeof setTimeout> | undefined

function distance(el: HTMLElement) {
  return el.scrollHeight - el.scrollTop - el.clientHeight
}

function onScroll() {
  const el = scroller.value
  if (!el) return
  const now = distance(el) <= props.threshold
  if (jumping !== undefined) {
    if (!now) return
    clearTimeout(jumping)
    jumping = undefined
  }
  if (now !== atBottom.value) {
    atBottom.value = now
    emit('update:atBottom', now)
  }
}

/** Scrolls to the newest message and follows again; `smooth` animates it (not with reduced motion) */
function scrollToBottom(smooth = false) {
  const el = scroller.value
  if (!el) return
  if (!atBottom.value) {
    atBottom.value = true
    emit('update:atBottom', true)
  }
  const top = el.scrollHeight
  if (smooth && !shouldReduceMotion() && typeof el.scrollTo === 'function') {
    clearTimeout(jumping)
    jumping = setTimeout(() => { jumping = undefined }, 1000)
    el.scrollTo({ top, behavior: 'smooth' })
  } else el.scrollTop = top
}

function jump() {
  scrollToBottom(true)
}

function onGrow() {
  if (props.follow && atBottom.value && scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
}

onMounted(() => {
  nextTick(() => scrollToBottom())
  if (typeof ResizeObserver !== 'undefined' && content.value) {
    observer = new ResizeObserver(onGrow)
    observer.observe(content.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(jumping)
})

defineExpose({
  scrollToBottom,
  /** Whether the user is at the bottom (following) */
  atBottom,
  /** Re-checks the position after you changed the content yourself, following if at the bottom */
  update: onGrow,
})
</script>

<template>
  <div class="m3-chat-thread">
    <div ref="scroller" class="m3-chat-thread__scroll" role="log" :aria-busy="busy || undefined" @scroll.passive="onScroll">
      <div ref="content" :class="contentClass">
        <slot />
      </div>
    </div>
    <div v-if="jumpButton" class="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
      <slot name="jump" :visible="!atBottom" :jump="jump">
        <MFab
          icon="arrow_downward"
          size="small"
          color="surface"
          :visible="!atBottom"
          visible-alignment="bottom"
          :aria-label="t.aiJumpToLatest"
          class="pointer-events-auto"
          @click="jump"
        />
      </slot>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-chat-thread {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .m3-chat-thread__scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }
}
</style>

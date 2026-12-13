<script lang="ts">
/** A choice the player can pick at the end of a line */
export interface DialogueChoice {
  label: string
  value: string | number
  /** Index of the line it leads to (default: the next line) */
  next?: number
  /** Material Symbols icon */
  icon?: string
  disabled?: boolean
}

/** A line of `MDialogueBox` */
export interface DialogueLine {
  /** Who speaks; no speaker: narration */
  speaker?: string
  text: string
  /** Portrait image URL (initials of `speaker` without one) */
  portrait?: string
  /** Which side the portrait sits on */
  side?: 'start' | 'end'
  /** Name plate color: an M3 role or any CSS color */
  color?: string
  /** Choices shown once the line is typed */
  choices?: DialogueChoice[]
}

/** A line already seen, with the choice picked on it */
export interface DialogueHistoryEntry {
  index: number
  line: DialogueLine
  choice?: DialogueChoice
}
</script>

<script setup lang="ts">
/**
 * MDialogueBox — visual-novel / RPG dialogue: a portrait, the speaker's name plate, and the line typing itself out
 * (MTypewriter). Click, tap, Space or Enter types the rest of the line at once; once typed, the same advances to the
 * next line (a bouncing arrow shows it's waiting). A line with `choices` lists them as buttons when typed; picking one
 * goes to its `next` line (or the following one) and emits `choice`. The history button opens a log of the lines seen
 * so far and the choices made. The current line is `v-model` (an index); `end` is emitted after the last line. The
 * portrait springs in when the speaker changes; under reduced motion lines appear whole. Sizes to its container.
 * Not an M3 component.
 *
 * @slot portrait The portrait (`{ line }`), instead of the image or initials
 * @slot text The line's text (`{ line, typing }`), instead of the typewriter
 * @event update:modelValue The index of the line shown (v-model)
 * @event advance Emitted with the new index when the player moves on
 * @event choice Emitted with `{ line, choice, index }` when a choice is picked
 * @event end Emitted when the player advances past the last line
 */
import { computed, nextTick, ref, watch } from 'vue'
import MTypewriter from './MTypewriter.vue'
import MAvatar from './MAvatar.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MDialog from './MDialog.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { resolveColor } from '../composables/_gameMotion'
import { springPop } from '../composables/_gameBurst'

const props = withDefaults(
  defineProps<{
    lines: DialogueLine[]
    /** Index of the line shown (v-model) */
    modelValue?: number
    /** Milliseconds per character */
    typeSpeed?: number
    /** Show the history button */
    history?: boolean
    /** Go on by itself this many ms after a line (without choices) is typed; 0: wait for the player */
    autoAdvance?: number
    /** Name plate color for lines without their own: an M3 role or any CSS color */
    color?: string
    /** Portrait size in px (smaller in a narrow container) */
    portraitSize?: number
    /** Accessible name (default: the locale's "Dialogue") */
    label?: string
  }>(),
  { modelValue: 0, typeSpeed: 32, history: true, autoAdvance: 0, color: 'primary', portraitSize: 96 },
)

const emit = defineEmits<{
  'update:modelValue': [index: number]
  advance: [index: number]
  choice: [e: { line: DialogueLine; choice: DialogueChoice; index: number }]
  end: []
}>()

defineSlots<{
  portrait?: (p: { line: DialogueLine }) => unknown
  text?: (p: { line: DialogueLine; typing: boolean }) => unknown
}>()

const t = useLocale()
const index = ref(Math.max(0, props.modelValue))
watch(() => props.modelValue, (v) => { if (v !== index.value) go(v, false) })

const line = computed<DialogueLine | undefined>(() => props.lines[index.value])
const typing = ref(true)
const tw = ref<InstanceType<typeof MTypewriter> | null>(null)
const rootEl = ref<HTMLElement | null>(null)
const portraitEl = ref<HTMLElement | null>(null)
const choicesEl = ref<HTMLElement | null>(null)
const ended = ref(false)

const seen = ref<DialogueHistoryEntry[]>([])
function record(i: number, choice?: DialogueChoice) {
  const l = props.lines[i]
  if (!l) return
  const last = seen.value[seen.value.length - 1]
  if (last && last.index === i && !last.choice) last.choice = choice
  else seen.value.push({ index: i, line: l, choice })
}

let autoTimer: ReturnType<typeof setTimeout> | undefined
function go(i: number, user = true) {
  clearTimeout(autoTimer)
  const prevSpeaker = line.value?.speaker
  if (i >= props.lines.length) {
    ended.value = true
    if (user) emit('end')
    return
  }
  ended.value = false
  index.value = Math.max(0, i)
  typing.value = true
  if (user) {
    emit('update:modelValue', index.value)
    emit('advance', index.value)
  }
  if (line.value?.speaker !== prevSpeaker) nextTick(() => springPop(portraitEl.value, 0.85))
}

function onTyped() {
  typing.value = false
  record(index.value)
  if (line.value?.choices?.length) {
    nextTick(() => choicesEl.value?.querySelector<HTMLElement>('button:not([disabled])')?.focus())
  } else if (props.autoAdvance > 0) {
    autoTimer = setTimeout(() => next(), props.autoAdvance)
  }
}

/** Skip the typing, or go on to the next line */
function next() {
  if (!line.value || ended.value) return
  if (typing.value) {
    tw.value?.complete()
    // A slotted text or an empty line has no typewriter to finish
    if (typing.value) onTyped()
    return
  }
  if (line.value.choices?.length) return
  go(index.value + 1)
}

function pick(c: DialogueChoice) {
  if (c.disabled || !line.value) return
  record(index.value, c)
  emit('choice', { line: line.value, choice: c, index: index.value })
  go(c.next ?? index.value + 1)
  nextTick(() => rootEl.value?.focus())
}

function onKeydown(e: KeyboardEvent) {
  if (e.target !== rootEl.value) {
    // In the choices: arrows move between them
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && choicesEl.value?.contains(e.target as Node)) {
      e.preventDefault()
      const buttons = [...choicesEl.value.querySelectorAll<HTMLElement>('button:not([disabled])')]
      const i = buttons.indexOf(e.target as HTMLElement)
      buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
    }
    return
  }
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    next()
  }
}

function onClick(e: MouseEvent) {
  if ((e.target as Element).closest('button, a, input, [data-dialogue-action]')) return
  next()
}

const historyOpen = ref(false)
const plate = computed(() => resolveColor(line.value?.color ?? props.color)!)
const side = computed(() => line.value?.side ?? 'start')
const showChoices = computed(() => !typing.value && !!line.value?.choices?.length)

defineExpose({
  /** Skip the typing or advance, as a click does */
  next,
  /** Jump to a line */
  goTo: (i: number) => go(i),
  /** The lines seen so far, with the choices made */
  history: () => seen.value,
})
</script>

<template>
  <section
    ref="rootEl"
    class="m3-dialogue-box group/dlg relative flex cursor-pointer select-none gap-4 rounded-xl bg-surface-container-high p-4 text-on-surface shadow-elevation-2 outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
    :class="side === 'end' ? 'flex-row-reverse' : ''"
    tabindex="0"
    :aria-label="label ?? t.dialogueLabel"
    :aria-roledescription="t.dialogueLabel"
    :data-typing="typing || undefined"
    :style="{ '--m3-dialogue-portrait': `${portraitSize}px` }"
    @click="onClick"
    @keydown="onKeydown"
  >
    <div v-if="line?.speaker || line?.portrait || $slots.portrait" ref="portraitEl" class="m3-dialogue-portrait shrink-0 self-end" aria-hidden="true">
      <slot name="portrait" :line="line!">
        <img
          v-if="line?.portrait"
          :src="line.portrait"
          alt=""
          draggable="false"
          class="size-full rounded-lg bg-surface-container-highest object-cover"
        />
        <MAvatar v-else :name="line?.speaker" :size="portraitSize" class="!size-full" />
      </slot>
    </div>

    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <div class="flex items-center gap-2" :class="side === 'end' ? 'flex-row-reverse' : ''">
        <span
          v-if="line?.speaker"
          class="rounded-full px-3 py-0.5 text-title-small"
          :style="{ background: plate.fill, color: plate.text }"
          data-speaker
        >{{ line.speaker }}</span>
        <span class="flex-1" />
        <MIconButton
          v-if="history"
          icon="history"
          size="sm"
          :label="t.dialogueHistory"
          data-dialogue-action
          @click="historyOpen = true"
        />
      </div>

      <div class="min-h-[4.5em] text-body-large leading-relaxed" aria-live="polite" data-dialogue-text :class="line?.speaker ? '' : 'italic text-on-surface-variant'">
        <slot name="text" :line="line!" :typing="typing">
          <MTypewriter
            v-if="line"
            :key="index"
            ref="tw"
            :text="line.text"
            :type-speed="typeSpeed"
            :loop="false"
            :humanize="false"
            :start-delay="80"
            :start-on-visible="false"
            :cursor="false"
            @done="onTyped"
          />
        </slot>
      </div>

      <div v-if="showChoices" ref="choicesEl" role="group" :aria-label="t.dialogueChoices" class="flex flex-col gap-2" data-dialogue-choices>
        <button
          v-for="(c, i) in line!.choices"
          :key="i"
          type="button"
          class="group relative flex min-h-12 items-center gap-3 overflow-hidden rounded-xl bg-secondary-container px-4 py-2 text-start text-label-large text-on-secondary-container outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:opacity-38"
          :disabled="c.disabled"
          :data-choice="c.value"
          @click.stop="pick(c)"
        >
          <span aria-hidden="true" class="pointer-events-none absolute inset-0 bg-on-secondary-container opacity-0 transition-opacity group-hover:opacity-[0.08] group-active:opacity-[0.12] group-focus-visible:opacity-[0.1]" />
          <MIcon :name="c.icon ?? 'chevron_right'" :size="20" class="relative m3-rtl:-scale-x-100" />
          <span class="relative">{{ c.label }}</span>
        </button>
      </div>

      <div v-else class="flex h-6 items-center justify-end" aria-hidden="true">
        <MIcon v-if="!typing && !ended" name="keyboard_double_arrow_down" :size="22" class="m3-dialogue-next text-primary" data-dialogue-next />
      </div>
    </div>

    <MDialog v-model="historyOpen" :title="t.dialogueHistory" max-width="32rem">
      <ol class="flex flex-col gap-3">
        <li v-for="(h, i) in seen" :key="i" class="flex flex-col gap-0.5">
          <span v-if="h.line.speaker" class="text-label-large text-primary">{{ h.line.speaker }}</span>
          <span class="text-body-medium" :class="h.line.speaker ? 'text-on-surface' : 'italic text-on-surface-variant'">{{ h.line.text }}</span>
          <span v-if="h.choice" class="mt-1 flex items-center gap-1 text-label-medium text-secondary">
            <MIcon name="subdirectory_arrow_right" :size="16" class="m3-rtl:-scale-x-100" />{{ formatMessage(t.dialogueYouChose, { choice: h.choice.label }, t.lang) }}
          </span>
        </li>
      </ol>
    </MDialog>
  </section>
</template>

<style>
@layer base {
  .m3-dialogue-box {
    container-type: inline-size;
    width: 100%;
  }
  .m3-dialogue-portrait {
    width: var(--m3-dialogue-portrait, 96px);
    height: var(--m3-dialogue-portrait, 96px);
  }
  @container (max-width: 420px) {
    .m3-dialogue-portrait { width: 56px; height: 56px; }
  }
  .m3-dialogue-next {
    animation: m3-dialogue-next 1s ease-in-out infinite;
  }
  @keyframes m3-dialogue-next {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(3px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .m3-dialogue-next { animation: none; }
  }
  :root[data-m3-motion='reduce'] .m3-dialogue-next { animation: none; }
}
</style>

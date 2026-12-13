<script lang="ts">
/** An objective of a quest: a checkbox (`done`) or a counter (`current` / `target`) */
export interface QuestObjective {
  id: string
  label: string
  /** Count reached, for a counter objective */
  current?: number
  /** Count needed; makes it a counter */
  target?: number
  /** Done, for a checkbox objective */
  done?: boolean
  /** Doesn't count toward completing the quest */
  optional?: boolean
}

/** A reward of a quest, shown as a chip */
export interface QuestReward {
  label: string
  /** Material Symbols icon */
  icon?: string
  /** Chip tone: an M3 role or any CSS color */
  color?: string
}

/** A quest of `MQuestTracker` */
export interface Quest {
  id: string
  title: string
  description?: string
  /** Material Symbols icon */
  icon?: string
  objectives: QuestObjective[]
  rewards?: QuestReward[]
  /** Accent color: an M3 role or any CSS color */
  color?: string
  /** Small text above the title (chapter, zone, "Daily") */
  category?: string
}
</script>

<script setup lang="ts">
/**
 * MQuestTracker — a list of quests, each with its objectives (checkboxes or counters like 3 / 5 with a bar), overall
 * progress, reward chips, and a header that collapses it. When a quest's last required objective is done the quest
 * celebrates once: its badge springs and bursts, the card turns to the success color, `complete` is emitted and it's
 * announced (plus confetti with `celebrate`). With `editable`, checkbox objectives toggle and counters step with
 * buttons, written back through `v-model:quests`. Which quests are open is `v-model:expanded` (ids). Not an M3
 * component.
 *
 * @slot objective Content of an objective row (`{ quest, objective, done }`), instead of its label
 * @slot actions Extra content at the end of an open quest (`{ quest, complete }`): an abandon or "track" button
 * @event update:quests The quests after an objective changed (v-model:quests, with `editable`)
 * @event update:expanded The ids of the open quests (v-model:expanded)
 * @event complete Emitted with the quest when its required objectives all become done
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import MCollapse from './MCollapse.vue'
import MIcon from './MIcon.vue'
import MChip from './MChip.vue'
import MShape from './MShape.vue'
import MProgressBar from './MProgressBar.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { resolveColor } from '../composables/_gameMotion'
import { playBurst } from '../composables/_gameBurst'
import { fireConfetti } from '../composables/useConfetti'
import { haptic } from '../composables/haptics'

const props = withDefaults(
  defineProps<{
    quests: Quest[]
    /** Ids of the open quests (v-model:expanded). Unset: all open, managed inside */
    expanded?: string[]
    /** Objectives can be ticked and counters stepped */
    editable?: boolean
    /** Confetti from a quest when it completes */
    celebrate?: boolean
    /** Accent color for quests without their own */
    color?: string
    /** Accessible name (default: the locale's "Quests") */
    label?: string
  }>(),
  { editable: false, celebrate: false, color: 'primary' },
)

const emit = defineEmits<{
  'update:quests': [quests: Quest[]]
  'update:expanded': [ids: string[]]
  complete: [quest: Quest]
}>()

defineSlots<{
  objective?: (p: { quest: Quest; objective: QuestObjective; done: boolean }) => unknown
  actions?: (p: { quest: Quest; complete: boolean }) => unknown
}>()

const t = useLocale()

const isDone = (o: QuestObjective) => (o.target !== undefined ? (o.current ?? 0) >= o.target : !!o.done)
const required = (q: Quest) => q.objectives.filter((o) => !o.optional)
const isComplete = (q: Quest) => required(q).length > 0 && required(q).every(isDone)
/** 0–100, counters counting by their fraction */
function progressOf(q: Quest) {
  const r = required(q)
  if (!r.length) return 0
  const sum = r.reduce((s, o) => s + (o.target !== undefined ? Math.min(1, (o.current ?? 0) / Math.max(1, o.target)) : o.done ? 1 : 0), 0)
  return (sum / r.length) * 100
}
const colorsOf = (q: Quest) => resolveColor(isComplete(q) ? 'success' : q.color ?? props.color)!

// ── Open / closed ───────────────────────────────────────────────────────

const ownClosed = ref(new Set<string>())
const isOpen = (q: Quest) => (props.expanded ? props.expanded.includes(q.id) : !ownClosed.value.has(q.id))
function toggle(q: Quest) {
  const open = !isOpen(q)
  if (props.expanded) {
    emit('update:expanded', open ? [...props.expanded, q.id] : props.expanded.filter((id) => id !== q.id))
    return
  }
  const closed = new Set(ownClosed.value)
  if (open) closed.delete(q.id)
  else closed.add(q.id)
  ownClosed.value = closed
  const ids = props.quests.filter((x) => (x.id === q.id ? open : isOpen(x))).map((x) => x.id)
  emit('update:expanded', ids)
}

// ── Completion: once per quest, when it turns complete ──────────────────

const cardEls = new Map<string, HTMLElement>()
let anims: Animation[] = []
const announcement = ref('')
const justCompleted = ref(new Set<string>())
const completed = new Set(props.quests.filter(isComplete).map((q) => q.id))

watch(
  () => props.quests.map((q) => [q.id, isComplete(q)] as const),
  (now) => {
    for (const [id, done] of now) {
      if (!done) { completed.delete(id); continue }
      if (completed.has(id)) continue
      completed.add(id)
      const q = props.quests.find((x) => x.id === id)!
      emit('complete', q)
      announcement.value = formatMessage(t.questCompletedMsg, { name: q.title }, t.lang)
      haptic('confirm')
      justCompleted.value = new Set(justCompleted.value).add(id)
      setTimeout(() => { const s = new Set(justCompleted.value); s.delete(id); justCompleted.value = s }, 2400)
      nextTick(() => {
        const el = cardEls.get(id)
        anims.push(...playBurst(el?.querySelector('[data-quest-badge]'), { distance: 26 }))
        if (props.celebrate && el) fireConfetti(el.querySelector('[data-quest-badge]') ?? el, { count: 60 })
      })
    }
  },
)
onBeforeUnmount(() => anims.forEach((a) => a.cancel()))

// ── Editing ─────────────────────────────────────────────────────────────

function update(q: Quest, o: QuestObjective, change: Partial<QuestObjective>) {
  emit('update:quests', props.quests.map((x) => (x.id !== q.id ? x : {
    ...x,
    objectives: x.objectives.map((y) => (y.id === o.id ? { ...y, ...change } : y)),
  })))
}
function step(q: Quest, o: QuestObjective, by: number) {
  const target = o.target ?? 1
  const next = Math.min(target, Math.max(0, (o.current ?? 0) + by))
  if (next !== (o.current ?? 0)) update(q, o, { current: next })
}

const doneCount = (q: Quest) => required(q).filter(isDone).length
const progressText = (q: Quest) => formatMessage(t.questProgress, { done: doneCount(q), total: required(q).length }, t.lang)
const fmt = (n: number) => new Intl.NumberFormat(t.lang).format(n)
const rewardColor = (r: QuestReward) => r.color ?? 'tertiary'
const uid = Math.random().toString(36).slice(2, 8)
</script>

<template>
  <section class="m3-quest-tracker" :aria-label="label ?? t.questTrackerLabel">
    <article
      v-for="q in quests"
      :key="q.id"
      :ref="(el) => (el ? cardEls.set(q.id, el as HTMLElement) : cardEls.delete(q.id))"
      class="relative overflow-hidden rounded-xl transition-colors duration-500"
      :class="isComplete(q) ? 'bg-success-container text-on-success-container' : 'bg-surface-container-low text-on-surface'"
      :data-quest="q.id"
      :data-complete="isComplete(q) || undefined"
    >
      <h3 class="m-0">
        <button
          type="button"
          class="group relative flex w-full items-center gap-3 px-4 py-3 text-start outline-none focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-secondary"
          :aria-expanded="isOpen(q)"
          :aria-controls="`quest-${uid}-${q.id}`"
          @click="toggle(q)"
        >
          <span aria-hidden="true" class="pointer-events-none absolute inset-0 bg-on-surface opacity-0 transition-opacity group-hover:opacity-[0.08] group-active:opacity-[0.12]" />
          <span class="relative grid size-10 shrink-0 place-items-center" data-quest-badge aria-hidden="true">
            <span data-burst-ring class="absolute inset-0 rounded-full border-2 opacity-0" :style="{ borderColor: colorsOf(q).fill }" />
            <span v-for="i in 8" :key="i" data-burst-spark class="absolute size-1.5 rounded-full opacity-0" :style="{ background: colorsOf(q).fill }" />
            <span data-burst-pop class="relative grid size-full place-items-center">
              <MShape :shape="isComplete(q) ? 'Sunny' : 'Cookie4Sided'" :fill="colorsOf(q).fill" class="absolute inset-0 size-full" />
              <MIcon class="relative" :name="isComplete(q) ? 'check' : q.icon ?? 'flag'" :size="22" :style="{ color: colorsOf(q).text }" filled />
            </span>
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span v-if="q.category" class="truncate text-label-small uppercase tracking-wide opacity-75">{{ q.category }}</span>
            <span class="truncate text-title-medium">{{ q.title }}</span>
            <span class="text-label-medium opacity-80">
              <template v-if="justCompleted.has(q.id) || isComplete(q)">{{ t.questComplete }}</template>
              <template v-else>{{ progressText(q) }}</template>
            </span>
          </span>
          <MIcon name="expand_more" :size="24" class="shrink-0 transition-transform duration-300" :class="isOpen(q) ? 'rotate-180' : ''" aria-hidden="true" />
        </button>
      </h3>
      <MProgressBar
        class="px-4"
        :value="progressOf(q)"
        :color="isComplete(q) ? 'var(--color-success)' : colorsOf(q).fill"
        hide-label
        :label="progressText(q)"
      />
      <MCollapse :id="`quest-${uid}-${q.id}`" :open="isOpen(q)">
        <div class="flex flex-col gap-3 px-4 pb-4 pt-3">
          <p v-if="q.description" class="text-body-medium opacity-85">{{ q.description }}</p>
          <ul class="flex flex-col gap-1">
            <li v-for="o in q.objectives" :key="o.id" class="flex min-h-10 items-center gap-3" :data-objective="o.id" :data-done="isDone(o) || undefined">
              <!-- Checkbox objective -->
              <template v-if="o.target === undefined">
                <component
                  :is="editable ? 'button' : 'span'"
                  :type="editable ? 'button' : undefined"
                  :role="editable ? 'checkbox' : undefined"
                  :aria-checked="editable ? isDone(o) : undefined"
                  :aria-label="editable ? o.label : undefined"
                  class="relative grid size-10 shrink-0 place-items-center rounded-full outline-none focus-visible:outline-3 focus-visible:outline-secondary"
                  :class="editable ? 'cursor-pointer hover:bg-on-surface/8' : ''"
                  @click="editable && update(q, o, { done: !o.done })"
                >
                  <span
                    class="grid size-[18px] place-items-center rounded-[2px] border-2 transition-colors"
                    :class="isDone(o) ? 'border-transparent' : 'border-on-surface-variant'"
                    :style="isDone(o) ? { background: colorsOf(q).fill, color: colorsOf(q).text } : undefined"
                    aria-hidden="true"
                  >
                    <MIcon v-if="isDone(o)" name="check" :size="14" />
                  </span>
                </component>
              </template>
              <!-- Counter objective -->
              <span v-else class="relative grid size-10 shrink-0 place-items-center" aria-hidden="true">
                <MIcon :name="isDone(o) ? 'check_circle' : 'radio_button_unchecked'" :size="22" :style="isDone(o) ? { color: colorsOf(q).fill } : undefined" :filled="isDone(o)" />
              </span>
              <span class="flex min-w-0 flex-1 flex-col gap-1">
                <span class="flex items-baseline gap-2 text-body-large" :class="isDone(o) ? 'line-through opacity-70' : ''">
                  <slot name="objective" :quest="q" :objective="o" :done="isDone(o)">
                    <span class="min-w-0 flex-1">{{ o.label }}</span>
                  </slot>
                  <span v-if="o.optional" class="shrink-0 text-label-small no-underline opacity-70">{{ t.questOptional }}</span>
                  <span v-if="o.target !== undefined" class="shrink-0 text-label-large tabular-nums" data-count>{{ fmt(Math.min(o.current ?? 0, o.target)) }} / {{ fmt(o.target) }}</span>
                </span>
                <span v-if="o.target !== undefined && o.target > 1" class="block h-1 overflow-hidden rounded-full bg-on-surface/12" aria-hidden="true">
                  <span class="block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.2,0,0,1)]" :style="{ width: `${Math.min(100, ((o.current ?? 0) / o.target) * 100)}%`, background: colorsOf(q).fill }" />
                </span>
              </span>
              <span v-if="editable && o.target !== undefined" class="flex shrink-0 items-center">
                <button
                  type="button"
                  class="grid size-9 place-items-center rounded-full outline-none hover:bg-on-surface/8 focus-visible:outline-3 focus-visible:outline-secondary disabled:opacity-38"
                  :aria-label="formatMessage(t.questDecrease, { name: o.label }, t.lang)"
                  :disabled="(o.current ?? 0) <= 0"
                  @click="step(q, o, -1)"
                ><MIcon name="remove" :size="18" /></button>
                <button
                  type="button"
                  class="grid size-9 place-items-center rounded-full outline-none hover:bg-on-surface/8 focus-visible:outline-3 focus-visible:outline-secondary disabled:opacity-38"
                  :aria-label="formatMessage(t.questIncrease, { name: o.label }, t.lang)"
                  :disabled="isDone(o)"
                  data-step-up
                  @click="step(q, o, 1)"
                ><MIcon name="add" :size="18" /></button>
              </span>
            </li>
          </ul>
          <div v-if="q.rewards?.length" class="flex flex-wrap items-center gap-2">
            <span class="text-label-large opacity-80">{{ t.questRewards }}</span>
            <MChip v-for="(r, i) in q.rewards" :key="i" :icon="r.icon" :tone="rewardColor(r)">{{ r.label }}</MChip>
          </div>
          <slot name="actions" :quest="q" :complete="isComplete(q)" />
        </div>
      </MCollapse>
    </article>
    <div class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  </section>
</template>

<style>
@layer base {
  .m3-quest-tracker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }
}
</style>

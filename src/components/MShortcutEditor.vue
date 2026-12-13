<script setup lang="ts">
/**
 * A keyboard shortcuts settings page, like an editor's keybindings screen: every command with its binding as key
 * chips (⌘ ⇧ ⌥ on Apple, Ctrl / Shift / Alt elsewhere), grouped, searchable by name or key. Click a binding (or
 * press Enter on it) and press the new combination to record it; Escape cancels, and with `sequences` a second
 * combination within a second makes a sequence (`g i`). Two commands on the same keys are flagged (or, with
 * `conflict="replace"`, the other one loses it). Bindings use MHotkeys' syntax (`mod+k`, `shift+/`, `g i`), so the
 * v-model can feed MHotkeys directly. Not an M3 component.
 *
 * @slot label A command's name area: `{ command, keys, conflicts }`
 * @event update:modelValue Every command's binding (`id → keys`, `''` when unbound) after a change
 * @event change One binding changed: `(id, keys, previous)`
 * @event conflict A recorded binding is already used by other commands: `(id, keys, otherIds)`
 */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import MKbd from './MKbd.vue'
import MIconButton from './MIconButton.vue'
import MButton from './MButton.vue'
import MSearchField from './MSearchField.vue'
import MIcon from './MIcon.vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { comboFromEvent, isMac, keyLabel, normalizeCombo, parseSteps } from '../composables/_hotkeys'

export interface ShortcutCommand {
  /** Unique id, the key in the v-model */
  id: string
  label: string
  /** A line under the label */
  description?: string
  /** Section header the command is listed under */
  group?: string
  /** The binding it ships with (MHotkeys syntax: `mod+k`, `g i`); reset goes back to it */
  defaultKeys?: string
  /** Leading icon (Material Symbols) */
  icon?: string
  /** Can't be rebound */
  readonly?: boolean
}

const props = withDefaults(
  defineProps<{
    commands: ShortcutCommand[]
    /** Bindings by command id; a missing id uses its `defaultKeys` (v-model) */
    modelValue?: Record<string, string>
    /** Show the search field */
    search?: boolean
    /** Record the platform's command key (⌘ / Ctrl) as `mod`, so a binding means the same on every platform */
    useMod?: boolean
    /** Allow a second combination within a second, making a sequence like `g i` */
    sequences?: boolean
    /** What recording a binding another command has does: flag both (`mark`) or take it from the other (`replace`) */
    conflict?: 'mark' | 'replace'
    /** Label the keys as on Apple platforms (default: detected) */
    mac?: boolean
    /** Show group headers */
    groups?: boolean
  }>(),
  { search: true, useMod: true, sequences: false, conflict: 'mark', mac: undefined, groups: true },
)

const emit = defineEmits<{
  'update:modelValue': [bindings: Record<string, string>]
  change: [id: string, keys: string, previous: string]
  conflict: [id: string, keys: string, others: string[]]
}>()

const t = useLocale()
const apple = computed(() => props.mac ?? isMac)
const query = ref('')

function keysOf(c: ShortcutCommand): string {
  return props.modelValue?.[c.id] ?? c.defaultKeys ?? ''
}

const bindings = computed(() => {
  const out: Record<string, string> = {}
  for (const c of props.commands) out[c.id] = keysOf(c)
  return out
})

// Normalized combination → the commands bound to it
const byCombo = computed(() => {
  const map = new Map<string, string[]>()
  for (const c of props.commands) {
    const k = bindings.value[c.id]
    if (!k) continue
    const n = normalizeCombo(k, apple.value)
    map.set(n, [...(map.get(n) ?? []), c.id])
  }
  return map
})

function conflictsOf(c: ShortcutCommand): ShortcutCommand[] {
  const k = bindings.value[c.id]
  if (!k) return []
  const ids = byCombo.value.get(normalizeCombo(k, apple.value)) ?? []
  return props.commands.filter((o) => o.id !== c.id && ids.includes(o.id))
}

function isModified(c: ShortcutCommand) {
  return normalizeCombo(bindings.value[c.id] ?? '', apple.value) !== normalizeCombo(c.defaultKeys ?? '', apple.value)
}
const anyModified = computed(() => props.commands.some(isModified))

/** One key as shown on a chip */
function chipLabel(part: string): string {
  const named: Record<string, string> = { space: 'Space', tab: 'Tab', plus: '+', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home', end: 'End', insert: 'Ins' }
  if (named[part]) return named[part]
  const l = keyLabel(part, apple.value)
  return l.length === 1 ? l.toUpperCase() : l.charAt(0).toUpperCase() + l.slice(1)
}
function stepsOf(keys: string): string[][] {
  return parseSteps(keys).map((s) => s.split('+').map(chipLabel))
}
/** A binding as plain text (for search and screen readers) */
function keysText(keys: string): string {
  return stepsOf(keys).map((s) => s.join('+')).join(` ${t.shortcutThen} `)
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.commands
  return props.commands.filter((c) => {
    const k = bindings.value[c.id] ?? ''
    return [c.label, c.description, c.group, k, keysText(k)].some((s) => s?.toLowerCase().includes(q))
  })
})

const grouped = computed(() => {
  const out: { group: string; items: ShortcutCommand[] }[] = []
  for (const c of filtered.value) {
    const g = props.groups ? (c.group ?? '') : ''
    let entry = out.find((e) => e.group === g)
    if (!entry) out.push((entry = { group: g, items: [] }))
    entry.items.push(c)
  }
  return out
})

// Recording
const recording = ref<string | null>(null)
const pending = ref<string[]>([])
const liveMods = ref<string[]>([])
let seqTimer: ReturnType<typeof setTimeout> | undefined
const recorders = new Map<string, HTMLElement>()

function startRecording(c: ShortcutCommand) {
  if (c.readonly) return
  recording.value = c.id
  pending.value = []
  liveMods.value = []
  nextTick(() => recorders.get(c.id)?.focus())
}
function cancelRecording() {
  clearTimeout(seqTimer)
  const id = recording.value
  recording.value = null
  pending.value = []
  liveMods.value = []
  if (id) nextTick(() => document.getElementById(`m3-shortcut-${uid}-${id}`)?.focus())
}

function setKeys(id: string, keys: string) {
  const previous = bindings.value[id] ?? ''
  const next = { ...bindings.value, [id]: keys }
  if (keys) {
    const n = normalizeCombo(keys, apple.value)
    const others = props.commands.filter((o) => o.id !== id && next[o.id] && normalizeCombo(next[o.id]!, apple.value) === n).map((o) => o.id)
    if (others.length) {
      if (props.conflict === 'replace') for (const o of others) next[o] = ''
      emit('conflict', id, keys, others)
    }
  }
  emit('update:modelValue', next)
  if (previous !== keys) emit('change', id, keys, previous)
}

function commit() {
  clearTimeout(seqTimer)
  const id = recording.value
  if (id && pending.value.length) setKeys(id, pending.value.join(' '))
  cancelRecording()
}

function onRecordKeydown(e: KeyboardEvent) {
  if (e.key === 'Tab' && !pending.value.length) { cancelRecording(); return }
  e.preventDefault()
  e.stopPropagation()
  const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey
  if (e.key === 'Escape' && plain) {
    if (pending.value.length) commit()
    else cancelRecording()
    return
  }
  const combo = comboFromEvent(e, props.useMod, apple.value)
  if (!combo) {
    liveMods.value = [
      ...(e.ctrlKey ? [props.useMod && !apple.value ? 'mod' : 'ctrl'] : []),
      ...(e.altKey ? ['alt'] : []),
      ...(e.shiftKey ? ['shift'] : []),
      ...(e.metaKey ? [props.useMod && apple.value ? 'mod' : 'meta'] : []),
    ]
    return
  }
  liveMods.value = []
  pending.value = [...pending.value, combo]
  if (!props.sequences || pending.value.length >= 2) commit()
  else {
    clearTimeout(seqTimer)
    seqTimer = setTimeout(commit, 1000)
  }
}
function onRecordKeyup(e: KeyboardEvent) {
  if (!comboFromEvent(e, props.useMod, apple.value)) {
    liveMods.value = liveMods.value.filter((m) => {
      if (m === 'shift') return e.shiftKey
      if (m === 'alt') return e.altKey
      if (m === 'ctrl') return e.ctrlKey
      if (m === 'meta') return e.metaKey
      return apple.value ? e.metaKey : e.ctrlKey
    })
  }
}

function reset(c: ShortcutCommand) { setKeys(c.id, c.defaultKeys ?? '') }
function resetAll() {
  const next: Record<string, string> = {}
  for (const c of props.commands) next[c.id] = c.defaultKeys ?? ''
  emit('update:modelValue', next)
  for (const c of props.commands) {
    if (bindings.value[c.id] !== next[c.id]) emit('change', c.id, next[c.id]!, bindings.value[c.id] ?? '')
  }
}

const uid = Math.random().toString(36).slice(2, 8)

onBeforeUnmount(() => clearTimeout(seqTimer))

defineExpose({
  /** Starts recording a new binding for a command */
  record: (id: string) => { const c = props.commands.find((x) => x.id === id); if (c) startRecording(c) },
  resetAll,
})
</script>

<template>
  <div class="m3-shortcut-editor flex min-w-0 flex-col gap-3" role="group" :aria-label="t.shortcutLabel">
    <div v-if="search || anyModified" class="flex flex-wrap items-center gap-2">
      <MSearchField v-if="search" v-model="query" :placeholder="t.shortcutSearch" size="sm" clearable class="min-w-48 flex-1" />
      <MButton v-if="anyModified" variant="text" size="sm" icon="restart_alt" class="ms-auto" @click="resetAll">
        {{ t.shortcutResetAll }}
      </MButton>
    </div>

    <p v-if="!filtered.length" class="px-4 py-8 text-center text-body-medium text-on-surface-variant">{{ t.shortcutEmpty }}</p>

    <section v-for="g in grouped" :key="g.group" class="flex flex-col">
      <h3 v-if="g.group" class="px-4 pb-1 pt-3 text-label-large font-medium text-primary">{{ g.group }}</h3>
      <ul class="flex flex-col">
        <li
          v-for="c in g.items"
          :key="c.id"
          class="group/row flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-4 py-2 transition-colors"
          :class="recording === c.id ? 'bg-secondary-container' : 'hover:bg-on-surface/[0.08]'"
          :data-shortcut="c.id"
        >
          <MIcon v-if="c.icon" :name="c.icon" :size="20" class="shrink-0 text-on-surface-variant" />
          <div class="min-w-40 flex-1">
            <slot name="label" :command="c" :keys="bindings[c.id]" :conflicts="conflictsOf(c)">
              <div class="flex items-center gap-2 text-body-large text-on-surface">
                {{ c.label }}
                <span v-if="isModified(c)" class="size-1.5 rounded-full bg-primary" :title="t.shortcutModified" />
              </div>
              <div v-if="c.description" class="text-body-small text-on-surface-variant">{{ c.description }}</div>
            </slot>
            <div v-if="conflictsOf(c).length" class="mt-0.5 flex items-center gap-1 text-body-small text-error" role="status">
              <MIcon name="warning" :size="16" />
              {{ formatMessage(t.shortcutConflict, { name: conflictsOf(c).map((o) => o.label).join(', ') }) }}
            </div>
          </div>

          <div class="flex items-center gap-1">
            <!-- Recording: a focused box that takes every key -->
            <div
              v-if="recording === c.id"
              :ref="(el) => { if (el) recorders.set(c.id, el as HTMLElement); else recorders.delete(c.id) }"
              tabindex="0"
              role="textbox"
              :aria-label="formatMessage(t.shortcutChange, { name: c.label })"
              aria-live="polite"
              class="flex min-h-10 min-w-40 items-center gap-2 rounded-md border-2 border-primary bg-surface px-3 outline-none"
              @keydown="onRecordKeydown"
              @keyup="onRecordKeyup"
              @blur="pending.length ? commit() : cancelRecording()"
            >
              <template v-if="pending.length || liveMods.length">
                <template v-for="(step, si) in [...pending.map((p) => p.split('+').map(chipLabel)), ...(liveMods.length ? [liveMods.map(chipLabel)] : [])]" :key="si">
                  <span v-if="si > 0" class="text-label-small text-on-surface-variant">{{ t.shortcutThen }}</span>
                  <MKbd :keys="step" size="sm" :separator="apple ? '' : '+'" />
                </template>
              </template>
              <span v-else class="text-body-medium text-primary">{{ t.shortcutRecord }}</span>
              <span class="ms-auto ps-2 text-label-small text-on-surface-variant">Esc</span>
            </div>
            <button
              v-else
              :id="`m3-shortcut-${uid}-${c.id}`"
              type="button"
              class="relative flex min-h-10 min-w-24 items-center justify-end gap-2 rounded-md px-2 outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:cursor-default"
              :class="c.readonly ? '' : 'cursor-pointer hover:bg-on-surface/[0.08]'"
              :disabled="c.readonly"
              :aria-label="`${formatMessage(t.shortcutChange, { name: c.label })}: ${bindings[c.id] ? keysText(bindings[c.id]!) : t.shortcutNone}`"
              @click="startRecording(c)"
            >
              <template v-if="bindings[c.id]">
                <template v-for="(step, si) in stepsOf(bindings[c.id]!)" :key="si">
                  <span v-if="si > 0" class="text-label-small text-on-surface-variant">{{ t.shortcutThen }}</span>
                  <MKbd :keys="step" size="sm" :separator="apple ? '' : '+'" :class="conflictsOf(c).length && '[&_kbd]:border-error [&_kbd]:text-error'" />
                </template>
              </template>
              <span v-else class="text-body-medium text-on-surface-variant">{{ t.shortcutNone }}</span>
            </button>
            <MIconButton
              v-if="!c.readonly && isModified(c)"
              icon="restart_alt"
              :label="t.shortcutReset"
              size="xs"
              @click="reset(c)"
            />
            <MIconButton
              v-if="!c.readonly && bindings[c.id]"
              icon="close"
              :label="t.shortcutRemove"
              size="xs"
              @click="setKeys(c.id, '')"
            />
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

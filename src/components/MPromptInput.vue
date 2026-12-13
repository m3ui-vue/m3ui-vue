<script lang="ts">
/** A file attached to the prompt */
export interface PromptAttachment {
  /** Unique id */
  id: string
  /** File name */
  name: string
  /** Size in bytes */
  size?: number
  /** MIME type */
  type?: string
  /** A preview URL (images get an object URL when added from a file) */
  url?: string
  /** The file itself, when it came from the picker, a drop or a paste */
  file?: File
  /** Uploading shows a progress ring over it (and holds back sending); error outlines it in the error color */
  status?: 'uploading' | 'done' | 'error'
  /** Upload progress 0–100 while uploading (indeterminate when unset) */
  progress?: number
}

/** A model the picker offers */
export interface PromptModel {
  /** The value v-model:model takes */
  value: string
  /** The name shown */
  label: string
  /** A line under the name in the menu */
  description?: string
  /** A Material Symbol before the name in the menu */
  icon?: string
}

/** A slash command or mention offered while the text before the caret starts with its trigger */
export interface PromptCommand {
  /** The character that opens it: `/` for commands, `@` for mentions */
  trigger: string
  /** What follows the trigger (`summarize`, `ana`) */
  value: string
  /** The name shown (default: trigger + value) */
  label?: string
  /** A line under the name */
  description?: string
  /** A Material Symbol before it */
  icon?: string
  /** The text that replaces the typed token (default: trigger + value + a space) */
  insert?: string
}
</script>

<script setup lang="ts">
/**
 * The composer of an AI chat. Not an M3 component (built from M3 pieces). A textarea that grows with the text (Enter
 * sends, Shift+Enter breaks the line, or Ctrl/⌘+Enter sends with `submitOn="mod-enter"`), a send button that turns
 * into a stop button while the reply `streaming`, optional attachments (file picker, drag and drop, pasted images;
 * shown as removable tiles with previews), an optional model picker, a character limit, and slash commands / mentions:
 * typing a `commands` trigger (`/`, `@`) opens a list the arrow keys move through, and choosing one inserts it.
 *
 * @slot leading Buttons at the start of the bottom row, after the attach button
 * @slot model Replaces the built-in model picker in the bottom row (e.g. an MModelSelector); `disabled`
 * @slot actions Buttons in the bottom row, before the send button
 * @slot command Replaces a command row's content; `command`, `active`
 * @slot attachment Replaces an attachment tile's content; `attachment`, `remove()`
 * @event send Send was pressed (or Enter): the trimmed text and the attachments. Both are cleared after it unless
 *   `clearOnSend` is false
 * @event stop The stop button was pressed while streaming
 * @event attach Files were added (picker, drop or paste), after filtering
 * @event reject Files were turned away: the files and why (`type` not in `accept`, over `maxFileSize`, over `maxFiles`)
 * @event remove An attachment was removed
 * @event command A command was chosen from the list
 * @event trigger The token being typed changed: `{ trigger, query }`, or null when there is none (for loading
 *   `commands` as the user types)
 */
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MMenu from './MMenu.vue'
import MMenuItem from './MMenuItem.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import { useAutoGrow } from '../composables/useAutoGrow'
import { formatMessage, useLocale } from '../composables/useLocale'
import { formatFileSize } from '../composables/_aiKit'

const props = withDefaults(
  defineProps<{
    /** Placeholder (default: the locale's `aiPromptPlaceholder`) */
    placeholder?: string
    /** The textarea's accessible name (default: the placeholder) */
    label?: string
    /** Disables everything */
    disabled?: boolean
    /** A reply is streaming: the send button becomes a stop button and sending waits */
    streaming?: boolean
    /** Character limit: a counter shows, and past it the counter turns error and sending is blocked (typing isn't) */
    maxLength?: number
    /** Fewest rows */
    minRows?: number
    /** Most rows before it scrolls */
    maxRows?: number
    /** Which key sends: Enter (Shift+Enter breaks the line), or Ctrl/⌘+Enter (Enter breaks the line) */
    submitOn?: 'enter' | 'mod-enter'
    /** Clear the text and attachments after `send` */
    clearOnSend?: boolean
    /** Shows the attach button and takes dropped and pasted files */
    attachable?: boolean
    /** File types taken, as in `<input accept>` (`image/*,.pdf`) */
    accept?: string
    /** Most attachments at once */
    maxFiles?: number
    /** Largest file taken, in bytes */
    maxFileSize?: number
    /** Models for the picker; it shows when there are any */
    models?: PromptModel[]
    /** Slash commands and mentions */
    commands?: PromptCommand[]
    /** Filter `commands` by the typed query (turn off when you load them filtered already) */
    filterCommands?: boolean
  }>(),
  {
    disabled: false,
    streaming: false,
    minRows: 1,
    maxRows: 8,
    submitOn: 'enter',
    clearOnSend: true,
    attachable: false,
    filterCommands: true,
  },
)

/** The text (v-model) */
const text = defineModel<string>({ default: '' })
/** The attached files (v-model:attachments) */
const attachments = defineModel<PromptAttachment[]>('attachments', { default: () => [] })
/** The chosen model's value (v-model:model) */
const model = defineModel<string>('model')

const emit = defineEmits<{
  send: [text: string, attachments: PromptAttachment[]]
  stop: []
  attach: [files: File[]]
  reject: [files: File[], reason: 'type' | 'size' | 'count']
  remove: [attachment: PromptAttachment]
  command: [command: PromptCommand]
  trigger: [token: { trigger: string; query: string } | null]
}>()

const t = useLocale()
const uid = useId()
const field = ref<HTMLTextAreaElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

useAutoGrow(field, { minRows: () => props.minRows, maxRows: () => props.maxRows, value: text })

const placeholderText = computed(() => props.placeholder ?? t.aiPromptPlaceholder)
const length = computed(() => [...text.value].length)
const overLimit = computed(() => props.maxLength != null && length.value > props.maxLength)
const uploading = computed(() => attachments.value.some((a) => a.status === 'uploading'))
const hasContent = computed(() => text.value.trim().length > 0 || attachments.value.length > 0)
const canSend = computed(() => !props.disabled && !props.streaming && hasContent.value && !overLimit.value && !uploading.value)

function send() {
  if (!canSend.value) return
  emit('send', text.value.trim(), attachments.value.slice())
  if (props.clearOnSend) {
    text.value = ''
    attachments.value = []
  }
}

// ── Attachments ──────────────────────────────────────────────────────────────
const ownUrls = new Set<string>()
let seq = 0

function matchesAccept(file: File, accept: string) {
  const name = file.name.toLowerCase()
  const type = (file.type || '').toLowerCase()
  return accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).some((rule) => {
    if (rule.startsWith('.')) return name.endsWith(rule)
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

/** Adds files as attachments (filtered by `accept`, `maxFileSize` and `maxFiles`) */
function addFiles(list: Iterable<File>) {
  if (props.disabled || !props.attachable) return
  let files = [...list]
  if (props.accept) {
    const bad = files.filter((f) => !matchesAccept(f, props.accept!))
    if (bad.length) emit('reject', bad, 'type')
    files = files.filter((f) => matchesAccept(f, props.accept!))
  }
  if (props.maxFileSize != null) {
    const big = files.filter((f) => f.size > props.maxFileSize!)
    if (big.length) emit('reject', big, 'size')
    files = files.filter((f) => f.size <= props.maxFileSize!)
  }
  if (props.maxFiles != null) {
    const room = Math.max(0, props.maxFiles - attachments.value.length)
    if (files.length > room) emit('reject', files.slice(room), 'count')
    files = files.slice(0, room)
  }
  if (!files.length) return
  const added = files.map<PromptAttachment>((file) => {
    let url: string | undefined
    if (file.type.startsWith('image/') && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      url = URL.createObjectURL(file)
      ownUrls.add(url)
    }
    return { id: `${uid}-${++seq}`, name: file.name, size: file.size, type: file.type, url, file }
  })
  attachments.value = [...attachments.value, ...added]
  emit('attach', files)
}

function remove(a: PromptAttachment) {
  attachments.value = attachments.value.filter((x) => x.id !== a.id)
  if (a.url && ownUrls.has(a.url)) {
    URL.revokeObjectURL(a.url)
    ownUrls.delete(a.url)
  }
  emit('remove', a)
  field.value?.focus()
}

function openFilePicker() {
  if (!props.disabled) fileInput.value?.click()
}
function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files) addFiles(input.files)
  input.value = ''
}

function onPaste(e: ClipboardEvent) {
  if (!props.attachable) return
  const files = [...(e.clipboardData?.files ?? [])]
  if (!files.length) return
  // A pasted screenshot or copied file; plain text pastes as usual
  e.preventDefault()
  addFiles(files)
}

const dragging = ref(false)
let dragDepth = 0
const isFileDrag = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')
function onDragEnter(e: DragEvent) {
  if (!props.attachable || props.disabled || !isFileDrag(e)) return
  e.preventDefault()
  dragDepth++
  dragging.value = true
}
function onDragOver(e: DragEvent) {
  if (!props.attachable || props.disabled || !isFileDrag(e)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
}
function onDragLeave() {
  if (!dragging.value) return
  if (--dragDepth <= 0) {
    dragDepth = 0
    dragging.value = false
  }
}
function onDrop(e: DragEvent) {
  if (!dragging.value) return
  e.preventDefault()
  dragDepth = 0
  dragging.value = false
  if (e.dataTransfer?.files) addFiles(e.dataTransfer.files)
}

onBeforeUnmount(() => {
  // Previews still attached go with the composer; sent ones stay the consumer's
  for (const a of attachments.value) {
    if (a.url && ownUrls.has(a.url)) URL.revokeObjectURL(a.url)
  }
  ownUrls.clear()
})

// ── Slash commands / mentions ────────────────────────────────────────────────
const token = ref<{ trigger: string; query: string; start: number } | null>(null)
const dismissedAt = ref(-1)
const activeIndex = ref(0)
const triggers = computed(() => [...new Set((props.commands ?? []).map((c) => c.trigger))])

function readToken() {
  const el = field.value
  if (!el || !triggers.value.length) {
    token.value = null
    return
  }
  const caret = el.selectionStart ?? text.value.length
  const before = text.value.slice(0, caret)
  let found: { trigger: string; query: string; start: number } | null = null
  for (const tr of triggers.value) {
    const at = before.lastIndexOf(tr)
    if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]!))) continue
    const query = before.slice(at + tr.length)
    if (/\s/.test(query)) continue
    if (!found || at > found.start) found = { trigger: tr, query, start: at }
  }
  token.value = found
}

watch(token, (now, old) => {
  if (now?.trigger === old?.trigger && now?.query === old?.query && now?.start === old?.start) return
  activeIndex.value = 0
  if (now?.start !== old?.start) dismissedAt.value = -1
  emit('trigger', now ? { trigger: now.trigger, query: now.query } : null)
})

const matches = computed(() => {
  const tk = token.value
  if (!tk) return []
  const q = tk.query.toLowerCase()
  return (props.commands ?? []).filter(
    (c) => c.trigger === tk.trigger && (!props.filterCommands || `${c.value} ${c.label ?? ''}`.toLowerCase().includes(q)),
  )
})
const menuOpen = computed(() => !props.disabled && !!token.value && dismissedAt.value !== token.value.start && matches.value.length > 0)
const listId = `${uid}-commands`
const optionId = (i: number) => `${uid}-command-${i}`

function choose(c: PromptCommand) {
  const tk = token.value
  const el = field.value
  if (!tk) return
  const caret = el?.selectionStart ?? text.value.length
  const insert = c.insert ?? `${c.trigger}${c.value} `
  text.value = text.value.slice(0, tk.start) + insert + text.value.slice(caret)
  token.value = null
  emit('command', c)
  const pos = tk.start + insert.length
  nextTick(() => {
    el?.focus()
    el?.setSelectionRange(pos, pos)
  })
}

// ── Keys ─────────────────────────────────────────────────────────────────────
function onKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  if (menuOpen.value) {
    const n = matches.value.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      activeIndex.value = (activeIndex.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
      nextTick(() => document.getElementById(optionId(activeIndex.value))?.scrollIntoView?.({ block: 'nearest' }))
      return
    }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
      e.preventDefault()
      choose(matches.value[activeIndex.value]!)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismissedAt.value = token.value!.start
      return
    }
  }
  if (e.key !== 'Enter') return
  const mod = e.ctrlKey || e.metaKey
  if (props.submitOn === 'enter' ? !e.shiftKey && !mod : mod) {
    e.preventDefault()
    send()
  }
}

// ── Model picker ─────────────────────────────────────────────────────────────
const currentModel = computed(() => props.models?.find((m) => m.value === model.value) ?? props.models?.[0])

defineExpose({
  /** Focuses the textarea */
  focus: () => field.value?.focus(),
  /** Opens the file picker */
  openFilePicker,
  /** Adds files as attachments, as a drop would */
  addFiles,
})
</script>

<template>
  <div
    class="m3-prompt-input"
    :class="disabled && 'm3-prompt-input--disabled'"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- Slash commands / mentions -->
    <div
      v-if="menuOpen"
      :id="listId"
      role="listbox"
      :aria-label="t.aiCommands"
      class="absolute inset-x-0 bottom-full z-10 mb-2 max-h-72 overflow-y-auto rounded-2xl bg-surface-container py-2 shadow-elevation-2"
    >
      <div
        v-for="(c, i) in matches"
        :id="optionId(i)"
        :key="`${c.trigger}${c.value}`"
        role="option"
        :aria-selected="i === activeIndex"
        class="relative flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2"
        @pointerdown.prevent
        @pointerenter="activeIndex = i"
        @click="choose(c)"
      >
        <span v-if="i === activeIndex" class="pointer-events-none absolute inset-0 bg-on-surface opacity-[0.08]" aria-hidden="true" />
        <slot name="command" :command="c" :active="i === activeIndex">
          <MIcon v-if="c.icon" :name="c.icon" :size="24" class="shrink-0 text-on-surface-variant" />
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-label-large text-on-surface">{{ c.label ?? c.trigger + c.value }}</span>
            <span v-if="c.description" class="truncate text-body-small text-on-surface-variant">{{ c.description }}</span>
          </span>
        </slot>
      </div>
    </div>

    <div
      class="m3-prompt-input__box relative flex flex-col rounded-[28px] bg-surface-container-high px-2 pt-2 pb-2 outline outline-1 -outline-offset-1 outline-transparent transition-[outline-color] duration-150 focus-within:outline-outline"
      :class="disabled && 'opacity-[0.38]'"
    >
      <!-- Attachments -->
      <ul v-if="attachments.length" class="flex flex-wrap gap-2 px-1 pb-1 pt-1">
        <li
          v-for="a in attachments"
          :key="a.id"
          class="relative flex h-14 items-center overflow-visible rounded-xl bg-surface-container-highest"
          :class="[a.url ? 'w-14' : 'max-w-56 gap-2 ps-2 pe-4', a.status === 'error' && 'outline outline-2 -outline-offset-2 outline-error']"
          :title="a.name"
        >
          <slot name="attachment" :attachment="a" :remove="() => remove(a)">
            <img v-if="a.url" :src="a.url" :alt="a.name" class="h-full w-full rounded-xl object-cover" draggable="false" />
            <template v-else>
              <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary-container">
                <MIcon :name="a.type?.startsWith('image/') ? 'image' : a.type === 'application/pdf' ? 'picture_as_pdf' : 'description'" :size="22" />
              </span>
              <span class="flex min-w-0 flex-col">
                <span class="truncate text-label-large text-on-surface">{{ a.name }}</span>
                <span v-if="a.size != null" class="text-body-small text-on-surface-variant">{{ formatFileSize(a.size, t.lang) }}</span>
              </span>
            </template>
          </slot>
          <span v-if="a.status === 'uploading'" class="absolute inset-0 flex items-center justify-center rounded-xl bg-scrim/30">
            <MCircleProgressBar
              :indeterminate="a.progress == null"
              :value="a.progress ?? 0"
              variant="circle"
              :size="24"
              :thickness="3"
              :label="a.name"
              hide-label
            />
          </span>
          <button
            type="button"
            class="m3-prompt-input__remove absolute -end-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-inverse-surface text-inverse-on-surface outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
            :aria-label="formatMessage(t.aiRemoveAttachment, { name: a.name }, t.lang)"
            :disabled="disabled"
            @click="remove(a)"
          >
            <MIcon name="close" :size="14" />
          </button>
        </li>
      </ul>

      <textarea
        ref="field"
        v-model="text"
        :rows="minRows"
        :placeholder="placeholderText"
        :aria-label="label ?? placeholderText"
        :disabled="disabled"
        :role="commands?.length ? 'combobox' : undefined"
        :aria-autocomplete="commands?.length ? 'list' : undefined"
        :aria-expanded="commands?.length ? menuOpen : undefined"
        :aria-controls="menuOpen ? listId : undefined"
        :aria-activedescendant="menuOpen ? optionId(activeIndex) : undefined"
        :aria-invalid="overLimit || undefined"
        :aria-describedby="maxLength != null ? `${uid}-count` : undefined"
        class="m3-prompt-input__field w-full resize-none bg-transparent px-3 py-2 text-body-large text-on-surface caret-primary outline-none placeholder:text-on-surface-variant disabled:cursor-default"
        @keydown="onKeydown"
        @input="readToken"
        @click="readToken"
        @keyup="readToken"
        @blur="token = null"
        @paste="onPaste"
      />

      <div class="flex min-h-10 items-center gap-1">
        <MIconButton
          v-if="attachable"
          icon="add"
          :label="t.aiAttach"
          :disabled="disabled"
          vibrant
          @click="openFilePicker"
        />
        <input
          v-if="attachable"
          ref="fileInput"
          type="file"
          class="hidden"
          tabindex="-1"
          aria-hidden="true"
          :accept="accept"
          :multiple="maxFiles !== 1"
          @change="onFileChange"
        />
        <!-- Leading, model and actions shrink together on a narrow screen (the model's name truncates), so the
             counter and the send button always stay inside the box -->
        <div class="flex min-w-0 flex-1 items-center gap-1">
        <slot name="leading" />

        <div class="flex min-w-0">
        <slot name="model" :disabled="disabled">
        <MMenu v-if="models?.length" align="start" :disabled="disabled" class="min-w-0 max-w-full">
          <template #trigger>
            <button
              type="button"
              class="m3-prompt-input__model relative flex h-10 max-w-[min(12rem,100%)] items-center gap-1 rounded-full pe-2 ps-3 text-label-large text-on-surface-variant outline-none focus-visible:outline-2 focus-visible:outline-secondary"
              :aria-label="`${t.aiModel}: ${currentModel?.label ?? ''}`"
              :disabled="disabled"
            >
              <span class="pointer-events-none absolute inset-0 rounded-full bg-on-surface opacity-0 transition-opacity duration-150 m3-prompt-input__layer" aria-hidden="true" />
              <span class="truncate">{{ currentModel?.label }}</span>
              <MIcon name="arrow_drop_down" :size="20" class="shrink-0" />
            </button>
          </template>
          <MMenuItem
            v-for="m in models"
            :key="m.value"
            :icon="m.icon"
            :supporting-text="m.description"
            :selected="m.value === currentModel?.value"
            @click="model = m.value"
          >{{ m.label }}</MMenuItem>
        </MMenu>
        </slot>
        </div>

        <slot name="actions" />
        </div>

        <span
          v-if="maxLength != null"
          :id="`${uid}-count`"
          class="shrink-0 px-2 text-body-small tabular-nums"
          :class="overLimit ? 'text-error' : 'text-on-surface-variant'"
        >
          <span aria-hidden="true">{{ length }}/{{ maxLength }}</span>
          <span class="sr-only">{{ formatMessage(t.aiCharCount, { count: length, max: maxLength }, t.lang) }}</span>
        </span>

        <MIconButton
          v-if="streaming"
          icon="stop"
          variant="filled"
          :label="t.aiStop"
          :disabled="disabled"
          icon-filled
          @click="emit('stop')"
        />
        <MIconButton
          v-else
          icon="arrow_upward"
          variant="filled"
          :label="t.aiSend"
          :disabled="!canSend"
          @click="send"
        />
      </div>

      <!-- Drop target -->
      <div
        v-if="dragging"
        class="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[28px] border-2 border-dashed border-primary bg-primary-container/90 text-label-large text-on-primary-container"
      >
        <MIcon name="upload_file" :size="24" />
        {{ t.aiDropFiles }}
      </div>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-prompt-input {
    position: relative;
  }
}
.m3-prompt-input__model:not(:disabled):hover .m3-prompt-input__layer { opacity: 0.08; }
.m3-prompt-input__model:not(:disabled):active .m3-prompt-input__layer { opacity: 0.1; }
/* A 24px hit area around the 20px remove button */
.m3-prompt-input__remove::before {
  content: '';
  position: absolute;
  inset: -6px;
}
</style>

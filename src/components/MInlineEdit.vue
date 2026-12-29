<script lang="ts">
/** What a `save` function may answer: nothing or true = saved; a message or false = refused (shown under the text) */
export type InlineEditSaveResult = void | boolean | string | null | undefined

/** What the `editor` slot gets */
export interface InlineEditSlot<T> {
  /** The value being edited (the draft: v-model changes only on save) */
  value: T
  /** Changes the draft */
  update: (value: T) => void
  /** Saves the draft, or the value given (a select can save as soon as something is picked) */
  save: (value?: T) => Promise<boolean>
  /** Leaves without saving */
  cancel: () => void
  /** An async save is running */
  pending: boolean
  /** The message on display, if the value was refused */
  error: string | null
}
</script>

<script setup lang="ts" generic="T = string">
/**
 * Text that turns into an editor in place: click it, press Enter or F2 on it, or use its edit button. The editor
 * takes the font, color and alignment of the text around it and wraps like it, so nothing on the page moves. Enter
 * saves (Ctrl or Cmd + Enter with `multiline`), Escape cancels, and leaving it saves, cancels or does nothing
 * (`blur-action`). With a `save` function that returns a promise it stays open, busy, until it's done; if that fails
 * the text is kept with the message under it. Not an M3 component.
 *
 * It's an inline element, for use inside a heading, a table cell or a sentence; give it `class="w-full"` to edit over
 * the whole width. The message and the buttons float under the text without taking room, so a parent that clips its
 * content (`overflow: hidden`) needs some space for them.
 *
 * @slot default The text at rest, drawn your way: `{ value, edit, empty }` (formatted money, a chip, an avatar and a
 *   name). Links and buttons in it keep working and don't start editing
 * @slot editor Your own editor instead of the text box: `{ value, update, save, cancel, pending, error }` (a select, a
 *   date picker, a number field). Popups it opens count as part of it
 * @event update:modelValue The new value, once saved (after `save` resolved) — powers v-model
 * @event update:editing Editing started or ended — powers v-model:editing
 * @event save Saved, with the new value and the one before: `(value, previous)`. Not emitted when nothing changed
 * @event cancel Left without saving
 * @event error A save was refused by the rules or failed, with its message
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch, type Ref } from 'vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MCircleProgressBar from './MCircleProgressBar.vue'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { useLocale } from '../composables/useLocale'
import { runRules, type ValidationRule } from '../composables/validation'

const props = withDefaults(
  defineProps<{
    /** The value (v-model). Text unless you give your own `editor` slot */
    modelValue?: T | null
    /** Whether it's being edited (v-model:editing). Setting it to false cancels */
    editing?: boolean
    /** What the text is ("Project name"): names the text box and the edit button for screen readers */
    label?: string
    /** Several lines: Enter adds one, Ctrl or Cmd + Enter saves */
    multiline?: boolean
    /** Shown when there is no text, at rest and while editing. Defaults to the app language's "Add text" */
    placeholder?: string
    /**
     * Saves the value before it's accepted. Return a promise to keep the editor open and busy meanwhile. Resolving to a
     * message (or false) or throwing keeps the editor open with it. Without it the value goes straight to v-model
     */
    save?: (value: T, previous: T | null | undefined) => InlineEditSaveResult | Promise<InlineEditSaveResult>
    /**
     * Validation rules, checked on saving: functions `(value, ctx) => true | 'message'` (may be async; see the built-in
     * `required`, `maxLength`…) or a Standard Schema (zod, valibot…). The first failure is shown and nothing is saved
     */
    rules?: ValidationRule | ValidationRule[]
    /** An error from outside, shown under the text */
    error?: string | null
    /**
     * What leaving the editor does: `save`, `cancel`, or `keep` it open. Default `save`; with an `editor` slot, `keep`
     */
    blurAction?: 'save' | 'cancel' | 'keep'
    /** What starts editing: a click on the text, a double click, or only the edit button. Enter and F2 always do when the text takes focus */
    trigger?: 'click' | 'dblclick' | 'button'
    /** The pencil after the text: only on hover and focus (always on touch screens), always, or never. With `trigger="button"` it's always there */
    editIcon?: 'hover' | 'always' | 'none'
    /** Show save and cancel buttons under the text while editing */
    actions?: boolean
    /** What's selected when editing starts: `all` the text, or nothing with the caret at the `end`. Default `all`, `end` with `multiline` */
    selectOnEdit?: 'all' | 'end'
    /** Remove spaces around the text on saving */
    trim?: boolean
    /** Longest text the text box takes, in characters */
    maxlength?: number
    /** The keyboard a phone shows for the text box (`email`, `url`, `tel`, `decimal`…) */
    inputmode?: 'text' | 'email' | 'url' | 'tel' | 'search' | 'numeric' | 'decimal' | 'none'
    /** Can't be edited, and looks it */
    disabled?: boolean
    /** Can't be edited; it's just the text */
    readonly?: boolean
  }>(),
  { editing: undefined, trigger: 'click', editIcon: 'hover', trim: true },
)

const emit = defineEmits<{
  'update:modelValue': [value: T]
  'update:editing': [editing: boolean]
  save: [value: T, previous: T | null | undefined]
  cancel: []
  error: [message: string]
}>()

const slots = defineSlots<{
  default?(scope: { value: T | null | undefined; edit: () => void; empty: boolean }): unknown
  editor?(scope: InlineEditSlot<T>): unknown
}>()

const locale = useLocale()
const messageId = useId()

const root = ref<HTMLElement | null>(null)
const display = ref<HTMLElement | null>(null)
const button = ref<{ $el: HTMLElement } | null>(null)
const box = ref<HTMLTextAreaElement | null>(null)
const editorEl = ref<HTMLElement | null>(null)

const locked = computed(() => !!(props.disabled || props.readonly))
const isEmpty = (v: unknown) => v === null || v === undefined || v === ''
const empty = computed(() => isEmpty(props.modelValue))
const placeholderText = computed(() => props.placeholder ?? locale.inlineEditPlaceholder)
const editLabel = computed(() => (props.label ? locale.inlineEditEditLabel.replace('{label}', props.label) : locale.inlineEditEdit))
const leaving = computed(() => props.blurAction ?? (slots.editor ? 'keep' : 'save'))

const isEditing = ref(!!props.editing && !locked.value)
const draft = shallowRef(props.modelValue) as Ref<T | null | undefined>
const pending = ref(false)
const refused = ref<string | null>(null)
const message = computed(() => refused.value || props.error || null)

// ── Starting and ending ───────────────────────────────────────────────────────────────────────────────
function setEditing(on: boolean) {
  if (isEditing.value === on) return
  isEditing.value = on
  if (props.editing !== on) emit('update:editing', on)
}

function edit() {
  if (locked.value || isEditing.value) return
  draft.value = props.modelValue
  refused.value = null
  setEditing(true)
  nextTick(focusEditor)
}

function focusEditor() {
  const el = box.value
  if (el) {
    el.focus()
    const all = (props.selectOnEdit ?? (props.multiline ? 'end' : 'all')) === 'all'
    el.setSelectionRange(all ? 0 : el.value.length, el.value.length)
    return
  }
  editorEl.value?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button, [contenteditable=true], [tabindex]:not([tabindex="-1"])')?.focus()
}

/** Closes the editor. The text takes the focus back only if the editor had it: leaving it means going elsewhere */
function close() {
  const active = document.activeElement
  const back = !!active && active !== document.body && isInside(active)
  setEditing(false)
  refused.value = null
  composing = false
  leaveAfterIme = false
  if (back) nextTick(() => (button.value?.$el ?? display.value)?.focus())
}

function cancel() {
  // A save on its way can't be taken back
  if (!isEditing.value || pending.value) return
  close()
  emit('cancel')
}

let alive = true
/** The save in course: Enter and then the blur it causes are one save, not two */
let running: Promise<boolean> | null = null

function refuse(text: string): false {
  refused.value = text
  emit('error', text)
  return false
}

function finish(value: T): true {
  const previous = props.modelValue
  close()
  emit('update:modelValue', value)
  emit('save', value, previous)
  return true
}

async function check(value: T): Promise<boolean> {
  pending.value = true
  try {
    const rules = props.rules ? (Array.isArray(props.rules) ? props.rules : [props.rules]) : []
    const failed = await runRules(rules, value, { locale, values: {} })
    if (!alive) return false
    if (failed) return refuse(failed)
    const answer = await props.save?.(value, props.modelValue)
    if (!alive) return false
    if (answer === false || (typeof answer === 'string' && answer)) return refuse(answer || locale.inlineEditSaveFailed)
    return finish(value)
  } catch (e) {
    if (!alive) return false
    return refuse((typeof e === 'string' ? e : e instanceof Error ? e.message : '') || locale.inlineEditSaveFailed)
  } finally {
    pending.value = false
    running = null
  }
}

/** Resolves to whether the editor closed with the value saved (or unchanged) */
function commit(...given: [value?: T]): Promise<boolean> {
  if (running) return running
  if (!isEditing.value) return Promise.resolve(false)
  // `@click="save"` in an editor slot hands over the click, which isn't a value
  if (given[0] !== undefined && !(given[0] instanceof Event)) draft.value = given[0]
  let value = draft.value
  if (typeof value === 'string' && props.trim) value = value.trim() as T
  // null and '' are the same nothing: opening an empty text and leaving it isn't a change
  if (Object.is(value, props.modelValue) || (isEmpty(value) && empty.value)) {
    close()
    return Promise.resolve(true)
  }
  // With nothing to wait for, the value is out before this returns
  if (!props.save && !props.rules) return Promise.resolve(finish(value as T))
  return (running = check(value as T))
}

function update(value: T) {
  if (pending.value) return
  draft.value = value
  refused.value = null
}

watch(() => props.editing, (on) => {
  if (on === undefined || on === isEditing.value) return
  if (on) edit()
  else if (pending.value) isEditing.value = false
  else cancel()
})
watch(locked, (on) => { if (on) cancel() })

// ── The text box ──────────────────────────────────────────────────────────────────────────────────────
const text = computed(() => (isEmpty(draft.value) ? '' : String(draft.value)))

function onInput(e: Event) {
  const el = e.target as HTMLTextAreaElement
  // A pasted line break in a single-line text becomes a space, as in an <input>. Not in the middle of an IME
  // composition, which rewriting the text would break
  if (!props.multiline && !composing && /[\r\n]/.test(el.value)) {
    const at = el.selectionStart
    el.value = el.value.replace(/\r\n|[\r\n]/g, ' ')
    el.setSelectionRange(at, at)
  }
  update(el.value as T)
}

let composing = false
let leaveAfterIme = false
function onCompositionEnd() {
  composing = false
  if (leaveAfterIme) {
    leaveAfterIme = false
    // The composed text arrives with an input event that some browsers send after this one
    setTimeout(checkLeft)
  }
}

function onEditorKeydown(e: KeyboardEvent) {
  // Enter and Escape belong to the IME while it's composing (Safari sends its last Enter afterwards, as 229)
  if (composing || e.isComposing || e.keyCode === 229) return
  if (e.key === 'Escape') {
    if (e.defaultPrevented) return
    // Not also the dialog this sits in
    e.preventDefault()
    e.stopPropagation()
    cancel()
  } else if (e.key === 'Enter' && !e.defaultPrevented) {
    const target = e.target as HTMLElement
    if (box.value ? target !== box.value : target.tagName !== 'INPUT') return
    if (box.value && props.multiline && !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    e.stopPropagation()
    void commit()
  }
}

// ── Leaving ───────────────────────────────────────────────────────────────────────────────────────────
const POPUP = '[role=dialog], [role=listbox], [role=menu], [role=tree], [role=grid]'
/** What the page's body held when editing started: popups teleported since then belong to the editor */
let before: Set<Element> | null = null

/** In the editor or in a popup it opened (a select's list, a calendar), which lives elsewhere in the DOM */
function isInside(el: Element): boolean {
  const r = root.value
  if (!r) return false
  if (r.contains(el)) return true
  if (!slots.editor || el === document.body) return false
  const popup = el.closest(POPUP)
  if (popup && !popup.contains(r)) return true
  let top: Element = el
  while (top.parentElement && top.parentElement !== document.body) top = top.parentElement
  return !!before && !before.has(top) && !top.contains(r)
}

let pointerInside = false
function checkLeft() {
  if (!alive || !isEditing.value || pointerInside) return
  const active = document.activeElement
  if (active && active !== document.body && isInside(active)) return
  if (composing) {
    leaveAfterIme = true
    return
  }
  if (leaving.value === 'save') {
    // Refused once already, unchanged since: leaving again wouldn't fix it
    if (!refused.value) void commit()
  } else if (leaving.value === 'cancel') cancel()
}
// Focus is on its next element only after focusout. Another window or tab taking it isn't leaving: the element stays
// the document's active one
const later = () => { setTimeout(checkLeft) }

function onPointerDown(e: PointerEvent) {
  pointerInside = isInside(e.target as Element)
  if (!pointerInside) later()
}
function onPointerUp() {
  if (!pointerInside) return
  pointerInside = false
}
function onFocusIn(e: FocusEvent) {
  if (!isInside(e.target as Element)) later()
}

function listen(on: boolean) {
  const f = on ? 'addEventListener' : 'removeEventListener'
  document[f]('pointerdown', onPointerDown as EventListener, true)
  document[f]('pointerup', onPointerUp, true)
  document[f]('pointercancel', onPointerUp, true)
  document[f]('focusin', onFocusIn as EventListener)
  before = on ? new Set(document.body.children) : null
  pointerInside = false
}
onMounted(() => {
  watch(isEditing, listen, { flush: 'sync' })
  if (isEditing.value) {
    listen(true)
    focusEditor()
  }
})
onBeforeUnmount(() => {
  alive = false
  if (isEditing.value) listen(false)
})

// ── At rest ───────────────────────────────────────────────────────────────────────────────────────────
function onDisplayClick(e: MouseEvent) {
  if ((e.target as Element).closest('a, button, input, select, textarea, label') !== null) return
  // Dragging over the text to copy it ends in a click too
  if (props.trigger === 'click' && getSelection()?.toString()) return
  edit()
}
function onDisplayKeydown(e: KeyboardEvent) {
  if (e.target !== e.currentTarget) return
  if (e.key === 'Enter' || e.key === 'F2' || e.key === ' ') {
    e.preventDefault()
    edit()
  }
}

const byButton = computed(() => props.trigger === 'button')
const showIcon = computed(() => !locked.value && !byButton.value && props.editIcon !== 'none')

defineExpose({
  /** Starts editing */
  edit,
  /** Saves what's being edited, as Enter does; resolves to whether it was accepted */
  save: () => commit(),
  /** Leaves without saving */
  cancel,
  /** Focuses the editor, or the text at rest */
  focus: () => { isEditing.value ? focusEditor() : (button.value?.$el ?? display.value)?.focus() },
})
</script>

<template>
  <span
    ref="root"
    class="m3-inline-edit"
    :class="{ 'm3-inline-edit--editing': isEditing, 'm3-inline-edit--error': message, 'm3-inline-edit--disabled': disabled }"
    :aria-busy="pending || undefined"
  >
    <span
      v-if="!isEditing"
      ref="display"
      class="m3-inline-edit__cell rounded-xs outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-secondary"
      :class="{ 'm3-inline-edit__cell--active': !locked && !byButton, 'm3-inline-edit__cell--text': !$slots.default }"
      :role="locked || byButton ? undefined : 'button'"
      :tabindex="locked || byButton ? undefined : 0"
      :aria-disabled="disabled || undefined"
      v-on="locked || byButton ? {} : { [trigger]: onDisplayClick, keydown: onDisplayKeydown }"
    ><slot :value="modelValue" :edit="edit" :empty="empty"><span v-if="empty" class="m3-inline-edit__placeholder">{{ placeholderText }}</span><template v-else>{{ modelValue }}</template></slot><span v-if="!locked && !byButton" class="sr-only select-none">, {{ editLabel }}</span></span>

    <span v-else-if="$slots.editor" ref="editorEl" class="m3-inline-edit__custom" @keydown="onEditorKeydown" @focusout="later">
      <slot
        name="editor"
        :value="(draft as T)"
        :update="update"
        :save="commit"
        :cancel="cancel"
        :pending="pending"
        :error="message"
      />
    </span>

    <!-- The text box lies over an invisible copy of its text, which gives it the size and line breaks the text has at
         rest. A textarea for a single line too: a long title keeps its wrapping while it's edited -->
    <span v-else class="m3-inline-edit__cell m3-inline-edit__cell--text">
      <span aria-hidden="true" class="m3-inline-edit__copy">{{ text || placeholderText }}{{ '\u200b' }}</span>
      <textarea
        ref="box"
        rows="1"
        class="m3-inline-edit__box"
        :value="text"
        :placeholder="placeholderText"
        :maxlength="maxlength"
        :inputmode="inputmode"
        :enterkeyhint="multiline ? undefined : 'done'"
        :readonly="pending"
        :aria-label="label || placeholderText"
        :aria-multiline="!!multiline"
        :aria-invalid="message ? true : undefined"
        :aria-describedby="message ? messageId : undefined"
        @input="onInput"
        @keydown="onEditorKeydown"
        @focusout="later"
        @compositionstart="composing = true"
        @compositionend="onCompositionEnd"
      />
    </span>

    <!-- The pencil keeps its room while editing (the spinner's then), so nothing after it moves -->
    <span v-if="showIcon || pending" class="m3-inline-edit__icon" :class="{ 'm3-inline-edit__icon--hover': editIcon === 'hover' }" aria-hidden="true">
      <MCircleProgressBar v-if="pending" indeterminate variant="circle" :size="18" :thickness="2" :label="locale.inlineEditSaving" hide-label />
      <MIcon v-else name="edit" :size="18" />
    </span>
    <MIconButton
      v-if="byButton && !locked && !pending"
      ref="button"
      class="m3-inline-edit__button"
      :class="isEditing ? 'invisible' : ''"
      icon="edit"
      size="xs"
      :icon-size="18"
      :label="editLabel"
      @click="edit"
    />

    <span v-if="isEditing && (message || actions)" class="m3-inline-edit__below">
      <span v-if="message" :id="messageId" role="alert" class="rounded-xs bg-error-container px-2 py-1 text-body-small text-on-error-container shadow-elevation-1">{{ message }}</span>
      <!-- Pressing a button must not take the focus from the text box: that would already be leaving it -->
      <span v-if="actions" class="flex gap-1" @pointerdown.prevent @mousedown.prevent>
        <button
          v-for="a in ([['check', locale.inlineEditSave, commit], ['close', locale.cancel, cancel]] as const)"
          :key="a[0]"
          type="button"
          class="relative flex size-8 cursor-pointer items-center justify-center rounded-sm bg-surface-container-high text-on-surface shadow-elevation-2 outline-none before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-current before:opacity-0 before:transition-opacity hover:before:opacity-[0.08] focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary active:before:opacity-[0.1] disabled:cursor-default disabled:text-on-surface/38"
          :class="TOUCH_TARGET"
          :aria-label="a[1]"
          :disabled="pending"
          @click="a[2]()"
        >
          <MIcon :name="a[0]" :size="18" />
        </button>
      </span>
    </span>
    <span class="sr-only select-none" role="status">{{ pending ? locale.inlineEditSaving : '' }}</span>
  </span>
</template>

<style>
@layer base {
  .m3-inline-edit {
    position: relative;
    display: inline-flex;
    align-items: baseline;
    max-width: 100%;
    vertical-align: baseline;
  }
}
/* The hover and focus box reaches past the text without moving it */
.m3-inline-edit__cell {
  position: relative;
  display: inline-block;
  flex: 0 1 auto;
  min-width: 1ch;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.m3-inline-edit--editing > .m3-inline-edit__cell {
  flex-grow: 1;
}
.m3-inline-edit__cell::before {
  content: '';
  position: absolute;
  inset: -2px -6px;
  border-radius: var(--radius-xs, 4px);
  pointer-events: none;
  transition: background-color 150ms, box-shadow 150ms;
}
.m3-inline-edit__cell--text {
  white-space: pre-wrap;
}
.m3-inline-edit__cell--active {
  cursor: text;
}
.m3-inline-edit__cell--active:hover::before {
  background-color: color-mix(in srgb, currentColor 8%, transparent);
}
.m3-inline-edit--editing > .m3-inline-edit__cell::before {
  box-shadow: 0 0 0 2px var(--color-primary);
}
.m3-inline-edit--error > .m3-inline-edit__cell::before {
  box-shadow: 0 0 0 2px var(--color-error);
}
.m3-inline-edit--disabled {
  opacity: 0.38;
}
.m3-inline-edit__placeholder {
  color: var(--color-on-surface-variant);
}
.m3-inline-edit__copy {
  visibility: hidden;
}
.m3-inline-edit__box {
  /* Out of the flow: a textarea's own width (20 characters) would widen a short text */
  position: absolute;
  top: 0;
  inset-inline-start: 0;
  display: block;
  /* Room for the caret after the last letter, so rounding never wraps a text that fits exactly */
  width: calc(100% + 2px);
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
  resize: none;
  overflow: hidden;
  background: transparent;
  color: inherit;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-wrap: inherit;
  letter-spacing: inherit;
  word-spacing: inherit;
  text-align: inherit;
  text-transform: inherit;
  text-indent: inherit;
  caret-color: var(--color-primary);
}
.m3-inline-edit--error .m3-inline-edit__box {
  caret-color: var(--color-error);
}
.m3-inline-edit__box::placeholder {
  color: var(--color-on-surface-variant);
  opacity: 1;
}
.m3-inline-edit__custom {
  flex: 1 1 auto;
  min-width: 0;
}
.m3-inline-edit__icon {
  display: inline-flex;
  flex: none;
  align-self: center;
  width: 18px;
  margin-inline-start: 8px;
  color: var(--color-on-surface-variant);
  pointer-events: none;
  transition: opacity 150ms;
}
.m3-inline-edit--editing:not([aria-busy]) > .m3-inline-edit__icon {
  visibility: hidden;
}
@media (hover: hover) {
  .m3-inline-edit:not([aria-busy]) > .m3-inline-edit__icon--hover {
    opacity: 0;
  }
  .m3-inline-edit:hover > .m3-inline-edit__icon--hover,
  .m3-inline-edit:focus-within > .m3-inline-edit__icon--hover {
    opacity: 1;
  }
}
/* The button's 48px box would make the line taller than the text */
.m3-inline-edit__button {
  align-self: center;
  margin-block: -12px !important;
  margin-inline: 4px 0 !important;
}
.m3-inline-edit__below {
  position: absolute;
  z-index: 1;
  top: calc(100% + 6px);
  inset-inline-start: -6px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: min(20rem, 100cqw, 100vw - 2rem);
  white-space: normal;
  text-align: start;
}
</style>

<script setup lang="ts">
/**
 * A syntax-highlighted code editor built on CodeMirror 6, with a header bar, line numbers, and a copy button.
 *
 * @slot actions Extra controls rendered in the header bar, before the built-in copy button
 * @event update:modelValue Emitted on every document change — powers v-model
 * @event blur Emitted when focus leaves the editor
 */
import { ref, watch, onMounted, onBeforeUnmount, computed } from 'vue'
import { useFieldValidation, useFocusLeave } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import { vTooltip } from '../directives/vTooltip'
import { useLocale } from '../composables/useLocale'
import { globalDefault } from '../composables/_useDefaults'
import { editorSurfaceClasses, isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'

type Language = 'javascript' | 'typescript' | 'json' | 'html' | 'css' | 'python' | 'vue' | 'c' | 'cpp' | 'rust' | 'asm' | 'plain'

const props = withDefaults(
  defineProps<{
    /** Editor content (v-model) */
    modelValue: string
    /** Syntax language */
    language?: Language
    /** Read-only mode */
    readonly?: boolean
    /** Show line numbers */
    lineNumbers?: boolean
    /** Color theme */
    theme?: 'light' | 'dark'
    /** Minimum editor height */
    minHeight?: string
    /** Maximum editor height */
    maxHeight?: string
    /** Placeholder text shown via CodeMirror when the editor is empty */
    placeholder?: string
    /** Error state. A string is also the message */
    error?: boolean | string
    /** Error message shown when `error` is true */
    errorLabel?: string
    /** Inside an `MForm` or with `rules`, the code can't be blank */
    required?: boolean
    /** Validation rules (functions or a Standard Schema); see `MForm` */
    rules?: ValidationRule | ValidationRule[]
    /** When the rules are checked and shown: on leaving it (default), on change, or only on submit */
    validateOn?: ValidateOn
    /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
    validateDebounce?: number
    /** The key of this field in its `MForm` */
    name?: string
    /** Word wrap */
    wrap?: boolean
    /**
     * The look: `'standard'` (default) is the outlined editor; `'expressive'` a tonal tile with extra-large corners, a
     * language pill, a cursor-position pill and a rounded active line; `'expressive-contained'` puts the code in a
     * surface tile inside a tonal frame. Not an M3 spec component (M3 has no code editor): built from the M3
     * Expressive vocabulary. `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
  }>(),
  {
    language: 'javascript',
    readonly: false,
    lineNumbers: true,
    theme: 'light',
    minHeight: '200px',
    maxHeight: '600px',
    wrap: true,
    variant: () => globalDefault('MCodeEditor', 'variant', 'standard'),
  },
)

// Editor + its message: attributes go on the editor
defineOptions({ inheritAttrs: false })

const emit = defineEmits<{ 'update:modelValue': [string]; blur: [] }>()

const containerRef = ref<HTMLElement | null>(null)
let view: any = null
const rootEl = ref<HTMLElement | null>(null)

const validation = useFieldValidation({
  value: () => props.modelValue,
  rules: () => props.rules,
  required: () => props.required,
  error: () => props.error,
  errorLabel: () => props.errorLabel,
  name: () => props.name,
  validateOn: () => props.validateOn,
  validateDebounce: () => props.validateDebounce,
  disabled: () => props.readonly,
  focus: () => { view?.focus() },
  el: () => rootEl.value,
  setValue: (v) => emit('update:modelValue', v as string),
})
const { hasError, message: errorMessage, messageId } = validation
const onFocusOut = useFocusLeave(() => rootEl.value, () => {
  validation.onBlur()
  emit('blur')
})
let cmModules: any = null
const t = useLocale()
const copied = ref(false)
const x = computed(() => isExpressiveEditor(props.variant))
const xc = computed(() => editorSurfaceClasses(props.variant, { error: hasError.value, focusRing: !props.readonly }))
/** Where the main cursor is (1-based), for the expressive cursor pill */
const cursor = ref({ line: 1, col: 1 })
const cursorLabel = computed(() => t.codeCursor.replace('{line}', String(cursor.value.line)).replace('{col}', String(cursor.value.col)))

async function copyCode() {
  await navigator.clipboard.writeText(props.modelValue)
  copied.value = true
  setTimeout(() => { copied.value = false }, 1500)
}

const langLabel = computed(() => {
  const labels: Record<Language, string> = {
    javascript: 'JavaScript',
    typescript: 'TypeScript',
    json: 'JSON',
    html: 'HTML',
    css: 'CSS',
    python: 'Python',
    vue: 'Vue',
    c: 'C',
    cpp: 'C++',
    rust: 'Rust',
    asm: 'Assembly',
    plain: t.plainText,
  }
  return labels[props.language]
})

async function loadModules() {
  if (cmModules) return cmModules

  const [viewMod, stateMod, commandsMod, languageMod, highlightMod, oneDarkMod, jsMod, jsonMod, htmlMod, cssMod, pyMod, vueMod, cppMod, rustMod, asmMod] = await Promise.all([
    import('@codemirror/view'),
    import('@codemirror/state'),
    import('@codemirror/commands'),
    import('@codemirror/language'),
    import('@lezer/highlight'),
    import('@codemirror/theme-one-dark'),
    import('@codemirror/lang-javascript'),
    import('@codemirror/lang-json'),
    import('@codemirror/lang-html'),
    import('@codemirror/lang-css'),
    import('@codemirror/lang-python'),
    import('@codemirror/lang-vue'),
    import('@codemirror/lang-cpp'),
    import('@codemirror/lang-rust'),
    import('@codemirror/legacy-modes/mode/gas'),
  ])

  cmModules = { viewMod, stateMod, commandsMod, languageMod, highlightMod, oneDarkMod, jsMod, jsonMod, htmlMod, cssMod, pyMod, vueMod, cppMod, rustMod, asmMod }
  return cmModules
}

function buildM3HighlightStyle(languageMod: any, tags: any) {
  return languageMod.HighlightStyle.define([
    { tag: tags.keyword, color: 'var(--color-primary)' },
    { tag: tags.controlKeyword, color: 'var(--color-primary)', fontWeight: '500' },
    { tag: tags.operatorKeyword, color: 'var(--color-primary)' },
    { tag: tags.definitionKeyword, color: 'var(--color-primary)' },
    { tag: tags.moduleKeyword, color: 'var(--color-primary)' },

    { tag: tags.string, color: 'var(--color-tertiary)' },
    { tag: tags.regexp, color: 'var(--color-tertiary)' },

    { tag: tags.number, color: 'var(--color-error)' },
    { tag: tags.bool, color: 'var(--color-error)' },

    { tag: tags.function(tags.variableName), color: 'var(--color-secondary)' },
    { tag: tags.function(tags.definition(tags.variableName)), color: 'var(--color-secondary)', fontWeight: '500' },

    { tag: tags.typeName, color: 'var(--color-primary)', fontStyle: 'italic' },
    { tag: tags.className, color: 'var(--color-primary)', fontStyle: 'italic' },
    { tag: tags.namespace, color: 'var(--color-on-surface-variant)' },

    { tag: tags.propertyName, color: 'var(--color-on-surface)' },
    { tag: tags.definition(tags.propertyName), color: 'var(--color-on-surface)' },

    { tag: tags.variableName, color: 'var(--color-on-surface)' },
    { tag: tags.definition(tags.variableName), color: 'var(--color-on-surface)' },

    { tag: tags.comment, color: 'var(--color-outline)', fontStyle: 'italic' },
    { tag: tags.lineComment, color: 'var(--color-outline)', fontStyle: 'italic' },
    { tag: tags.blockComment, color: 'var(--color-outline)', fontStyle: 'italic' },

    { tag: tags.meta, color: 'var(--color-on-surface-variant)' },
    { tag: tags.tagName, color: 'var(--color-primary)' },
    { tag: tags.attributeName, color: 'var(--color-tertiary)' },
    { tag: tags.attributeValue, color: 'var(--color-secondary)' },

    { tag: tags.atom, color: 'var(--color-error)' },
    { tag: tags.null, color: 'var(--color-error)' },

    { tag: tags.punctuation, color: 'var(--color-on-surface-variant)' },
    { tag: tags.bracket, color: 'var(--color-on-surface-variant)' },
    { tag: tags.operator, color: 'var(--color-on-surface-variant)' },
    { tag: tags.separator, color: 'var(--color-on-surface-variant)' },
  ])
}

function getLangExtension(mods: any) {
  switch (props.language) {
    case 'javascript': return mods.jsMod.javascript()
    case 'typescript': return mods.jsMod.javascript({ typescript: true })
    case 'json': return mods.jsonMod.json()
    case 'html': return mods.htmlMod.html()
    case 'css': return mods.cssMod.css()
    case 'python': return mods.pyMod.python()
    case 'vue': return mods.vueMod.vue()
    case 'c': case 'cpp': return mods.cppMod.cpp()
    case 'rust': return mods.rustMod.rust()
    case 'asm': return mods.languageMod.StreamLanguage.define(mods.asmMod.gas)
    default: return []
  }
}

function buildExtensions(mods: any) {
  const { viewMod, stateMod, commandsMod, languageMod, highlightMod, oneDarkMod } = mods

  const m3Style = buildM3HighlightStyle(languageMod, highlightMod.tags)

  const exts = [
    viewMod.keymap.of([...commandsMod.defaultKeymap, ...commandsMod.historyKeymap, commandsMod.indentWithTab]),
    commandsMod.history(),
    languageMod.bracketMatching(),
    languageMod.indentOnInput(),
    languageMod.foldGutter(),
    viewMod.drawSelection(),
    viewMod.highlightActiveLine(),
    viewMod.highlightActiveLineGutter(),
    languageMod.syntaxHighlighting(m3Style),
    languageMod.syntaxHighlighting(languageMod.defaultHighlightStyle, { fallback: true }),
    getLangExtension(mods),
    viewMod.EditorView.updateListener.of((update: any) => {
      if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
      if (update.docChanged || update.selectionSet) {
        const head = update.state.selection.main.head
        const line = update.state.doc.lineAt(head)
        cursor.value = { line: line.number, col: head - line.from + 1 }
      }
    }),
    stateMod.EditorState.readOnly.of(props.readonly),
  ]

  if (props.wrap) exts.push(viewMod.EditorView.lineWrapping)
  if (props.lineNumbers) exts.push(viewMod.lineNumbers())
  if (props.theme === 'dark') exts.push(oneDarkMod.oneDark)
  if (props.placeholder) exts.push(viewMod.placeholder(props.placeholder))

  return exts
}

async function createEditor() {
  if (!containerRef.value) return
  const mods = await loadModules()
  // Unmounted while the modules loaded: an editor built now would never be destroyed (its window listeners leak)
  if (disposed || !containerRef.value) return
  const { viewMod, stateMod } = mods

  view?.destroy()

  view = new viewMod.EditorView({
    state: stateMod.EditorState.create({
      doc: props.modelValue,
      extensions: buildExtensions(mods),
    }),
    parent: containerRef.value,
  })
}

onMounted(createEditor)

watch(() => props.modelValue, (val) => {
  if (view && view.state.doc.toString() !== val) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: val } })
  }
})

watch([() => props.language, () => props.theme, () => props.readonly, () => props.lineNumbers, () => props.wrap, () => props.placeholder], createEditor)

let disposed = false
onBeforeUnmount(() => {
  disposed = true
  view?.destroy()
  view = null
})

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
})
</script>

<template>
  <div dir="ltr"
    ref="rootEl"
    v-bind="$attrs"
    class="flex flex-col"
    :class="x ? xc.root : ['overflow-hidden rounded-lg border', hasError ? 'border-error' : 'border-outline-variant']"
    :data-variant="x ? variant : undefined"
    :aria-invalid="hasError || undefined"
    :aria-describedby="errorMessage ? messageId : undefined"
    @focusout="onFocusOut"
  >
    <!-- Expressive header: language pill, cursor pill, actions, a tonal copy button that morphs -->
    <div v-if="x" :class="xc.header">
      <span :class="xc.titlePill" data-code-language>
        <MIcon name="code" :size="18" />
        {{ langLabel }}
      </span>
      <span :class="xc.pill" data-code-cursor>{{ cursorLabel }}</span>
      <div class="ms-auto flex items-center gap-1">
        <slot name="actions" />
        <MIconButton
          :icon="copied ? 'check' : 'content_copy'"
          variant="tonal"
          size="xs"
          morph
          :label="copied ? t.codeCopied : t.codeCopy"
          v-tooltip="copied ? t.codeCopied : t.codeCopy"
          @click="copyCode"
        />
      </div>
    </div>
    <!-- Header bar -->
    <div v-else class="flex items-center justify-between border-b border-outline-variant bg-surface-container px-4 py-2">
      <span class="text-label-medium text-on-surface-variant">{{ langLabel }}</span>
      <div class="flex items-center gap-2">
        <slot name="actions" />
        <button
          type="button"
          class="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-label-medium text-on-surface-variant transition-colors hover:bg-on-surface/8"
          v-tooltip="copied ? undefined : t.codeCopy"
          :aria-label="copied ? t.codeCopied : t.codeCopy"
          @click="copyCode"
        >
          <MIcon :name="copied ? 'check' : 'content_copy'" :size="16" :class="copied ? 'text-primary' : ''" />
          <span v-if="copied" class="text-primary">{{ t.codeCopied }}</span>
        </button>
      </div>
    </div>

    <!-- Editor -->
    <div
      ref="containerRef"
      class="code-editor-container overflow-auto text-on-surface"
      :class="x ? xc.body : 'bg-surface'"
      :style="{ minHeight, maxHeight }"
    />
  </div>
  <p v-if="errorMessage" :id="messageId" role="alert" class="mt-1 px-4 text-body-small text-error">{{ errorMessage }}</p>
</template>

<style scoped>
.code-editor-container {
  /* .cm-editor/.cm-scroller/.cm-gutters all use height:100%, which only ever
     resolves against a genuinely definite ancestor height — a min-height (what
     this container has, so it can grow with content up to maxHeight) doesn't
     count as definite for that percentage chain, so .cm-gutters silently fell
     back to sizing off its own content instead of the real editor height.
     Making this a flex column and letting .cm-editor grow via flex instead of
     a % height gives the whole chain a real definite size to resolve against. */
  display: flex;
  flex-direction: column;
  /* Also grow to fill the outer wrapper (see the root element's own flex-col
     above) rather than just sitting at minHeight, whenever a consumer stretches
     the whole component taller than that — e.g. `class="h-full"` in a grid
     cell next to taller content. Still hard-capped by maxHeight either way. */
  flex: 1 1 auto;
  min-height: 0;
}

.code-editor-container :deep(.cm-editor) {
  flex: 1;
  min-height: 0;
  font-size: 0.8125rem;
}

.code-editor-container :deep(.cm-editor.cm-focused) {
  outline: none;
}

.code-editor-container :deep(.cm-scroller) {
  /* .cm-scroller normally sizes itself off a height:100% against .cm-editor,
     but that's a percentage-height-in-nested-flex-column case that browsers
     don't reliably resolve — grow it directly instead so it has a real,
     laid-out height for .cm-gutters to stretch against below. */
  flex: 1 !important;
  min-height: 0;
  /* .cm-scroller lays out .cm-gutters/.cm-content in a row (gutter | content),
     so .cm-gutters' height comes from cross-axis stretch, not flex-grow —
     CodeMirror's own base theme sets align-items: flex-start !important here,
     which is exactly what stops the gutter from stretching to full height in
     the first place. */
  align-items: stretch !important;
  /* Set here, not on .cm-editor: CodeMirror's base theme declares
     font-family: monospace and line-height: 1.4 on .cm-scroller itself,
     which beats inheritance */
  font-family: var(--font-mono, 'Roboto Mono', monospace);
  line-height: 1.6;
}

.code-editor-container :deep(.cm-content) {
  padding: 12px 0;
}

.code-editor-container :deep(.cm-line) {
  padding: 0 16px;
}

.code-editor-container :deep(.cm-gutters) {
  background: var(--color-surface-container);
  border-right: 1px solid var(--color-outline-variant);
  color: var(--color-outline);
  font-size: 0.75rem;
  padding: 0 4px;
  /* .cm-gutters ships with an explicit height:100% rather than auto, so the
     align-items:stretch above (on .cm-scroller) never actually kicks in —
     stretch only applies to items whose cross-size computes to auto. Forcing
     height back to auto here is what makes that stretch take effect. */
  height: auto !important;
  align-self: stretch !important;
}

.code-editor-container :deep(.cm-activeLineGutter) {
  background: var(--color-surface-container-high);
  color: var(--color-on-surface-variant);
}

.code-editor-container :deep(.cm-activeLine) {
  /* CodeMirror renders the selection highlight on a layer with z-index: -1
     (@codemirror/view's selectionLayer has `above: false` by design, so it always
     sits behind the line content). An opaque active-line background would paint
     straight over it and hide the selection on the current line — this needs to
     stay a translucent tint so a selection underneath still shows through. */
  background: color-mix(in srgb, var(--color-on-surface) 5%, transparent);
}

.code-editor-container :deep(.cm-selectionBackground) {
  background: var(--color-primary-container) !important;
}

.code-editor-container :deep(.cm-cursor) {
  border-left-color: var(--color-primary);
  border-left-width: 2px;
}

.code-editor-container :deep(.cm-matchingBracket) {
  background: var(--color-tertiary-container);
  color: var(--color-on-tertiary-container);
  border-radius: 2px;
}

.code-editor-container :deep(.cm-foldGutter span) {
  color: var(--color-on-surface-variant);
}

/* ── Expressive: no gutter rule, a line-number pill and a rounded tonal active line ── */
.m3-editor-x .code-editor-container :deep(.cm-content) {
  padding: 8px 8px 12px 0;
}
.m3-editor-x .code-editor-container :deep(.cm-line) {
  padding: 0 12px;
  border-radius: 8px;
}
.m3-editor-x .code-editor-container :deep(.cm-gutters) {
  background: transparent;
  border-right: none;
  color: var(--color-on-surface-variant);
  padding: 8px 4px 12px 8px;
}
.m3-editor-x .code-editor-container :deep(.cm-lineNumbers .cm-gutterElement) {
  padding: 0 8px 0 10px;
  border-radius: 9999px;
}
.m3-editor-x .code-editor-container :deep(.cm-activeLineGutter) {
  background: transparent;
  color: var(--color-on-surface);
}
.m3-editor-x .code-editor-container :deep(.cm-lineNumbers .cm-activeLineGutter) {
  background: var(--color-primary-container);
  color: var(--color-on-primary-container);
  font-weight: 600;
}
.m3-editor-x .code-editor-container :deep(.cm-activeLine) {
  /* Translucent for the same reason as above: the selection layer sits underneath */
  background: color-mix(in srgb, var(--color-secondary-container) 60%, transparent);
}
.m3-editor-x .code-editor-container :deep(.cm-selectionBackground),
.m3-editor-x .code-editor-container :deep(.cm-focused .cm-selectionBackground) {
  background: color-mix(in srgb, var(--color-tertiary-container) 85%, transparent) !important;
  border-radius: 4px;
}
.m3-editor-x .code-editor-container :deep(.cm-cursor) {
  border-left-width: 3px;
  border-radius: 2px;
}
.m3-editor-x .code-editor-container :deep(.cm-matchingBracket) {
  background: var(--color-primary-container);
  color: var(--color-on-primary-container);
  border-radius: 4px;
}
.m3-editor-x .code-editor-container :deep(.cm-foldGutter span) {
  display: inline-flex;
  width: 20px;
  justify-content: center;
  border-radius: 9999px;
}
.m3-editor-x .code-editor-container :deep(.cm-foldGutter span:hover) {
  background: color-mix(in srgb, var(--color-on-surface) 8%, transparent);
}
</style>

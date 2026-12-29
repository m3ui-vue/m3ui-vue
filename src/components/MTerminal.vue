<script setup lang="ts">
/**
 * A terminal emulator built on xterm.js — pre-filled static output, or fully interactive keyboard input.
 *
 * @event line Emitted with the buffered text once the user presses Enter — the usual event to handle a
 *   submitted command
 * @event input Emitted for every raw keystroke/data chunk xterm receives (not readonly)
 */
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { globalDefault } from '../composables/_useDefaults'
import { editorSurfaceClasses, isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'

const props = withDefaults(
  defineProps<{
    /** Initial lines to display */
    lines?: string[]
    /** Disable input */
    readonly?: boolean
    /** Title bar text. Defaults to the locale's `terminalTitle`, 'Terminal' */
    title?: string
    /** Minimum height */
    minHeight?: string
    /**
     * The look: `'standard'` (default) is the outlined terminal; `'expressive'` a tonal tile with extra-large corners,
     * an icon badge and a title pill, the terminal drawn on the same tonal surface; `'expressive-contained'` draws it
     * on a surface tile inside a tonal frame. Not an M3 spec component: built from the M3 Expressive vocabulary.
     * `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
  }>(),
  {
    lines: () => [],
    readonly: false,
    minHeight: '300px',
    variant: () => globalDefault('MTerminal', 'variant', 'standard'),
  },
)

const emit = defineEmits<{
  input: [string]
  line: [string]
}>()

const locale = useLocale()
const containerRef = ref<HTMLElement | null>(null)
let terminal: any = null
let fitAddon: any = null
let resizeObserver: ResizeObserver | null = null
let lineBuffer = ''

const x = computed(() => isExpressiveEditor(props.variant))
const xc = computed(() => editorSurfaceClasses(props.variant, { focusRing: !props.readonly }))
/** The token the canvas is painted with: the body's surface */
const backgroundToken = computed(() =>
  props.variant === 'expressive-contained' ? '--color-surface' : props.variant === 'expressive' ? '--color-surface-container-low' : '--color-surface-container-lowest')

function writeLines(lines: string[]) {
  lines.forEach((line, i) => {
    if (i === lines.length - 1) {
      terminal!.write(line)
    } else {
      terminal!.writeln(line)
    }
  })
}

// xterm draws on a canvas, so it can't use the CSS variables directly: read them (from the
// container, so a palette set on an ancestor applies too) and hand xterm plain colors.
function getThemeColors() {
  const style = getComputedStyle(containerRef.value ?? document.documentElement)
  return {
    background: style.getPropertyValue(backgroundToken.value).trim() || '#0f0d13',
    foreground: style.getPropertyValue('--color-on-surface').trim() || '#e6e1e5',
    cursor: style.getPropertyValue('--color-primary').trim() || '#d0bcff',
    cursorAccent: style.getPropertyValue('--color-on-primary').trim() || '#381e72',
    selectionBackground: style.getPropertyValue('--color-primary-container').trim() || '#4f378b',
  }
}

// Theme (.dark) and palette (data-palette) changes don't reach the canvas on their own: re-read
// the colors whenever <html> changes, like useFieldBg does.
let themeObserver: MutationObserver | null = null
let unmounted = false
function applyTheme() {
  if (terminal) terminal.options.theme = getThemeColors()
}
watch(() => props.variant, applyTheme)

onMounted(async () => {
  if (!containerRef.value) return

  const [xtermMod, fitMod] = await Promise.all([
    import('@xterm/xterm'),
    import('@xterm/addon-fit'),
  ])

  try { await import('@xterm/xterm/css/xterm.css') } catch { /* consumer will provide styles */ }
  // Unmounted while xterm was loading: don't create a terminal (and observers) nobody will dispose.
  if (unmounted || !containerRef.value) return

  terminal = new xtermMod.Terminal({
    fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
    fontSize: 14,
    lineHeight: 1.4,
    cursorBlink: !props.readonly,
    disableStdin: props.readonly,
    theme: getThemeColors(),
    scrollback: 1000,
    convertEol: true,
  })

  fitAddon = new fitMod.FitAddon()
  terminal.loadAddon(fitAddon)
  terminal.open(containerRef.value)

  try { fitAddon.fit() } catch { /* container might not be visible yet */ }

  writeLines(props.lines)

  if (!props.readonly) {
    terminal.onData((data: string) => {
      emit('input', data)

      if (data === '\r') {
        terminal!.write('\r\n')
        emit('line', lineBuffer)
        lineBuffer = ''
      } else if (data === '\x7f') {
        if (lineBuffer.length > 0) {
          lineBuffer = lineBuffer.slice(0, -1)
          terminal!.write('\b \b')
        }
      } else {
        lineBuffer += data
        terminal!.write(data)
      }
    })
  }

  resizeObserver = new ResizeObserver(() => {
    try { fitAddon?.fit() } catch { /* ignore */ }
  })
  resizeObserver.observe(containerRef.value)

  themeObserver = new MutationObserver(applyTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-theme', 'data-palette'],
  })
})

watch(() => props.lines, (newLines) => {
  if (!terminal) return
  terminal.clear()
  writeLines(newLines)
})

onBeforeUnmount(() => {
  unmounted = true
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
  terminal?.dispose()
})

defineExpose({
  write: (text: string) => terminal?.write(text),
  writeln: (text: string) => terminal?.writeln(text),
  clear: () => terminal?.clear(),
  focus: () => terminal?.focus(),
})
</script>

<template>
  <div dir="ltr" :class="x ? xc.root : 'overflow-hidden rounded-lg border border-outline-variant'" :data-variant="x ? variant : undefined">
    <!-- Expressive title bar: icon badge, title, window dots -->
    <div v-if="x" :class="xc.header">
      <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container" data-terminal-badge>
        <MIcon name="terminal" :size="18" />
      </span>
      <span class="min-w-0 flex-1 truncate text-title-small text-on-surface">{{ title ?? locale.terminalTitle }}</span>
      <div class="flex items-center gap-1.5" aria-hidden="true">
        <div class="h-3 w-3 rounded-full bg-error" />
        <div class="h-3 w-3 rounded-full bg-tertiary" />
        <div class="h-3 w-5 rounded-full bg-success" />
      </div>
    </div>
    <!-- Title bar -->
    <div v-else class="flex items-center gap-2 border-b border-outline-variant bg-surface-container px-4 py-2">
      <MIcon name="terminal" :size="18" class="text-on-surface-variant" />
      <span class="flex-1 text-label-medium text-on-surface-variant">{{ title ?? locale.terminalTitle }}</span>
      <div class="flex gap-1.5">
        <div class="h-3 w-3 rounded-full bg-error/60" />
        <div class="h-3 w-3 rounded-full bg-tertiary-container" />
        <div class="h-3 w-3 rounded-full bg-success/60" />
      </div>
    </div>

    <!-- Terminal container -->
    <div
      ref="containerRef"
      :class="x ? [xc.body, 'px-4 py-3'] : 'bg-surface-container-lowest px-2 py-1'"
      :style="{ minHeight }"
    />
  </div>
</template>

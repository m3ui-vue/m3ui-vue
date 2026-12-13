<script setup lang="ts">
/**
 * Renders markdown source as styled HTML — headings, lists, tables, blockquotes, links, and fenced code blocks
 * with optional syntax highlighting, line highlighting, and a copy button.
 *
 * With `math`, `$…$` is typeset inline and `$$…$$` as a centered block by KaTeX, which stays an optional peer that
 * /markdown never imports: pass a loader (`:math="() => import('katex')"`), or just `math` once anything from
 * `/math-tex` is imported in the app. Without KaTeX the TeX shows as code, with one warning in the console.
 * KaTeX's stylesheet is yours to import (`katex/dist/katex.min.css`).
 */
import { computed, ref, shallowRef, onMounted, watch } from 'vue'
import { useLocale } from '../composables/useLocale'
import { loadKatex, renderTex, type KatexLike, type KatexLoader } from '../composables/_katex'
import { globalDefault } from '../composables/_useDefaults'
import { isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'

const props = withDefaults(
  defineProps<{
    /** Markdown source text */
    source: string
    /** Convert single newlines to `<br>` */
    breaks?: boolean
    /** Auto-detect bare URLs and turn them into links */
    linkify?: boolean
    /**
     * Give every fenced code block a copy button that stays visible (without it, only blocks whose info string has
     * `copy` get one, shown on hover)
     */
    copyCode?: boolean
    /**
     * Typesets `$…$` (inline) and `$$…$$` (a block) with KaTeX: a loader (`() => import('katex')`), or `true` to use
     * the KaTeX of `/math-tex` when the app imports it. A `$` followed by a space, or a closing one followed by a
     * digit (`$5 and $10`), stays a dollar sign; `\$` is always one
     */
    math?: boolean | KatexLoader
    /**
     * The look of its blocks: `'standard'` (default); `'expressive'` draws code blocks, quotes, tables and the copy
     * button on tonal surfaces with the increased shape scale (no outlines); `'expressive-contained'` also puts the
     * whole document in a tonal card. Not an M3 spec component: built from the M3 Expressive vocabulary.
     * `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
  }>(),
  { breaks: true, linkify: true, math: false, variant: () => globalDefault('MMarkdown', 'variant', 'standard') },
)

const katex = shallowRef<KatexLike | null>(null)
const mathOn = computed(() => !!props.math)
async function ensureKatex() {
  if (!props.math || katex.value) return
  katex.value = await loadKatex(typeof props.math === 'function' ? props.math : null)
}
watch(() => props.math, ensureKatex)

const md = ref<any>(null)

function parseCodeInfo(info: string) {
  const parts = info.trim().split(/\s+/)
  let lang = ''
  let copy = false
  const lines: number[] = []

  for (const part of parts) {
    if (part === 'copy') {
      copy = true
    } else if (/^\{[\d,\s-]+\}$/.test(part)) {
      for (const seg of part.slice(1, -1).split(',')) {
        const range = seg.trim().split('-')
        if (range.length === 2) {
          const a = parseInt(range[0]!), b = parseInt(range[1]!)
          for (let i = a; i <= b; i++) lines.push(i)
        } else {
          lines.push(parseInt(range[0]!))
        }
      }
    } else if (!lang) {
      lang = part
    }
  }

  return { lang, copy, lines }
}

// Highlighted HTML split into lines, each well formed: a token spanning lines (a block comment, a template
// string) is closed at the end of each line and reopened on the next, so wrapping every line in its own span
// keeps the lines siblings instead of nesting them
function splitHighlightedLines(html: string): string[] {
  const out: string[] = []
  const open: string[] = []
  for (const line of html.split('\n')) {
    let text = open.join('')
    for (const m of line.matchAll(/<span[^>]*>|<\/span>/g)) {
      if (m[0] === '</span>') open.pop()
      else open.push(m[0])
    }
    text += line + '</span>'.repeat(open.length)
    out.push(text)
  }
  return out
}

// `$…$` and `$$…$$` for markdown-it. The rules always run but only match while `math` is on, so turning it on or
// off re-renders without rebuilding the parser
function mathPlugin(md: any) {
  md.inline.ruler.after('escape', 'math_inline', (state: any, silent: boolean) => {
    if (!mathOn.value) return false
    const src: string = state.src
    const start: number = state.pos
    if (src[start] !== '$') return false
    const display = src[start + 1] === '$'
    const open = display ? 2 : 1
    if (!display && /\s/.test(src[start + 1] ?? ' ')) return false
    let end = start + open
    for (;;) {
      end = src.indexOf(display ? '$$' : '$', end)
      if (end < 0 || end + open > state.posMax) return false
      if (src[end - 1] === '\\') { end++; continue }
      if (!display && (/\s/.test(src[end - 1]!) || /\d/.test(src[end + 1] ?? ''))) { end++; continue }
      break
    }
    const content = src.slice(start + open, end)
    // Code spans win: `$x$` stays code, and a stray dollar never swallows one
    if (!content.trim() || content.includes('`')) return false
    if (!silent) {
      const token = state.push(display ? 'math_display' : 'math_inline', 'math', 0)
      token.content = content
      token.markup = display ? '$$' : '$'
    }
    state.pos = end + open
    return true
  })

  md.block.ruler.before('fence', 'math_block', (state: any, startLine: number, endLine: number, silent: boolean) => {
    if (!mathOn.value) return false
    if (state.sCount[startLine] - state.blkIndent >= 4) return false
    let pos = state.bMarks[startLine] + state.tShift[startLine]
    let max = state.eMarks[startLine]
    if (state.src.slice(pos, pos + 2) !== '$$') return false
    let first: string = state.src.slice(pos + 2, max).trim()
    let last = ''
    let line = startLine
    let closed = false
    if (first.endsWith('$$')) {
      first = first.slice(0, -2)
      closed = true
    }
    while (!closed) {
      line++
      if (line >= endLine) break
      pos = state.bMarks[line] + state.tShift[line]
      max = state.eMarks[line]
      if (pos < max && state.tShift[line] < state.blkIndent) break
      const text: string = state.src.slice(pos, max).trim()
      if (text.endsWith('$$')) {
        last = text.slice(0, -2)
        closed = true
      }
    }
    if (!closed) return false
    if (silent) return true
    state.line = line + 1
    const token = state.push('math_display', 'math', 0)
    token.block = true
    const inner = line > startLine + 1 ? state.getLines(startLine + 1, line, state.tShift[startLine], false) : ''
    token.content = [first, inner, last].filter((t) => t.trim()).join('\n')
    token.markup = '$$'
    token.map = [startLine, state.line]
    return true
  })

  const render = (display: boolean) => (tokens: any, idx: number) => {
    const tex: string = tokens[idx].content
    const esc = md.utils.escapeHtml
    const block = tokens[idx].block
    const raw = `<code class="m3-math-raw">${esc(display ? `$$${tex}$$` : `$${tex}$`)}</code>`
    if (!katex.value) return block ? `<p class="m3-math-block">${raw}</p>\n` : raw
    const { html, error } = renderTex(katex.value, tex, { display })
    const out = error ? `<span class="m3-math-error" title="${esc(error)}">${esc(tex)}</span>` : html
    return block ? `<div class="m3-math-block">${out}</div>\n` : `<span class="${display ? 'm3-math-block' : 'm3-math'}">${out}</span>`
  }
  md.renderer.rules.math_inline = render(false)
  md.renderer.rules.math_display = render(true)
}

onMounted(async () => {
  const { default: MarkdownIt } = await import('markdown-it')
  // Waits for KaTeX before the first render, so the formulas don't flash as source
  await ensureKatex()

  let hljs: any = null
  try {
    const mod = await import('highlight.js/lib/common')
    hljs = mod.default
  } catch {}

  const instance = new MarkdownIt({
    html: false,
    breaks: props.breaks,
    linkify: props.linkify,
    typographer: true,
  })

  const esc = instance.utils.escapeHtml

  instance.renderer.rules.fence = (tokens: any, idx: number) => {
    const token = tokens[idx]
    const { lang, copy, lines } = parseCodeInfo(token.info)
    const raw = token.content

    let highlighted: string
    if (hljs && lang && hljs.getLanguage(lang)) {
      highlighted = hljs.highlight(raw, { language: lang, ignoreIllegals: true }).value
    } else {
      highlighted = esc(raw)
    }

    if (lines.length > 0) {
      const codeLines = splitHighlightedLines(highlighted)
      if (codeLines.length && codeLines[codeLines.length - 1] === '') codeLines.pop()
      highlighted = codeLines.map((line, i) => {
        const cls = lines.includes(i + 1) ? ' m3-line-hl' : ''
        return `<span class="m3-code-line${cls}">${line}\n</span>`
      }).join('')
    }

    const copyBtn = copy || props.copyCode
      ? `<button class="m3-code-copy${props.copyCode ? ' m3-code-copy--shown' : ''}" type="button" title="${esc(locale.codeCopy)}" aria-label="${esc(locale.codeCopy)}"><span class="material-symbols-outlined" translate="no" aria-hidden="true" style="font-size:18px">content_copy</span></button>`
      : ''

    return `<div class="m3-code-block">${copyBtn}<pre><code${lang ? ` class="language-${esc(lang)}"` : ''}>${highlighted}</code></pre></div>\n`
  }

  instance.renderer.rules.link_open = (tokens: any, idx: number, options: any, _env: any, self: any) => {
    const token = tokens[idx]
    if (token) {
      token.attrSet('target', '_blank')
      token.attrSet('rel', 'noopener noreferrer')
    }
    return self.renderToken(tokens, idx, options)
  }

  instance.use(mathPlugin)
  md.value = instance
})

// Reads `copyCode` (used by the fence rule) and `katex` so it renders again when either changes, or once KaTeX arrives
const rendered = computed(() => {
  void props.copyCode
  void katex.value
  return md.value ? md.value.render(props.source) : ''
})

function onContainerClick(e: MouseEvent) {
  const btn = (e.target as HTMLElement).closest('.m3-code-copy') as HTMLElement | null
  if (!btn) return
  const code = btn.closest('.m3-code-block')?.querySelector('code')
  if (!code) return
  navigator.clipboard.writeText(code.textContent || '')
  const icon = btn.querySelector('span')
  if (icon) {
    icon.textContent = 'check'
    setTimeout(() => { icon.textContent = 'content_copy' }, 1500)
  }
}

const locale = useLocale()
</script>

<template>
  <div
    class="m3-markdown text-body-large text-on-surface"
    :class="isExpressiveEditor(variant) && ['m3-markdown-x', variant === 'expressive-contained' && 'm3-markdown-x-contained m3-editor-x-contained rounded-xl-increased bg-surface-container px-6 py-4']"
    :data-variant="isExpressiveEditor(variant) ? variant : undefined"
    v-html="rendered"
    @click="onContainerClick"
  />
</template>

<style scoped>
.m3-markdown :deep(h1) { font-size: var(--text-headline-large); line-height: var(--text-headline-large--line-height); font-weight: 600; margin: 1em 0 0.5em; color: var(--color-on-surface); }
.m3-markdown :deep(h2) { font-size: var(--text-headline-medium); line-height: var(--text-headline-medium--line-height); font-weight: 600; margin: 1em 0 0.5em; color: var(--color-on-surface); }
.m3-markdown :deep(h3) { font-size: var(--text-headline-small); line-height: var(--text-headline-small--line-height); font-weight: 600; margin: 0.75em 0 0.25em; color: var(--color-on-surface); }
.m3-markdown :deep(h4) { font-size: var(--text-title-large); line-height: var(--text-title-large--line-height); font-weight: 600; margin: 0.75em 0 0.25em; color: var(--color-on-surface); }

.m3-markdown :deep(p) { margin: 0.5em 0; }

.m3-markdown :deep(a) {
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.m3-markdown :deep(a:hover) { opacity: 0.8; }

.m3-markdown :deep(strong) { font-weight: 600; color: var(--color-on-surface); }
.m3-markdown :deep(em) { font-style: italic; }

.m3-markdown :deep(ul) { list-style-type: disc; padding-inline-start: 1.5em; margin: 0.5em 0; }
.m3-markdown :deep(ol) { list-style-type: decimal; padding-inline-start: 1.5em; margin: 0.5em 0; }
.m3-markdown :deep(li) { margin: 0.25em 0; }
.m3-markdown :deep(li::marker) { color: var(--color-on-surface-variant); }

.m3-markdown :deep(blockquote) {
  border-inline-start: 3px solid var(--color-primary);
  padding: 0.5em 1em;
  margin: 0.75em 0;
  background: var(--color-surface-container);
  border-start-start-radius: 0;
  border-end-start-radius: 0;
  border-start-end-radius: 8px;
  border-end-end-radius: 8px;
  color: var(--color-on-surface-variant);
}

.m3-markdown :deep(code) {
  background: var(--color-surface-container-highest);
  padding: 0.15em 0.4em;
  border-radius: 4px;
  font-family: var(--font-mono, 'Roboto Mono', monospace);
  font-size: 0.875em;
  color: var(--color-primary);
}

.m3-markdown :deep(pre) {
  background: var(--color-surface-container-highest);
  padding: 1em;
  border-radius: 12px;
  overflow-x: auto;
  margin: 0.75em 0;
  border: 1px solid var(--color-outline-variant);
}
.m3-markdown :deep(pre code) {
  background: none;
  padding: 0;
  color: var(--color-on-surface);
  font-size: 0.8125rem;
  line-height: 1.6;
}

/* Syntax highlighting — matches MCodeEditor M3 palette */
.m3-markdown :deep(.hljs-keyword),
.m3-markdown :deep(.hljs-selector-tag),
.m3-markdown :deep(.hljs-built_in),
.m3-markdown :deep(.hljs-tag .hljs-keyword) { color: var(--color-primary); }

.m3-markdown :deep(.hljs-string),
.m3-markdown :deep(.hljs-regexp),
.m3-markdown :deep(.hljs-template-variable) { color: var(--color-tertiary); }

.m3-markdown :deep(.hljs-number),
.m3-markdown :deep(.hljs-literal) { color: var(--color-error); }

.m3-markdown :deep(.hljs-title.function_),
.m3-markdown :deep(.hljs-title.function_>.hljs-keyword) { color: var(--color-secondary); font-weight: 500; }

.m3-markdown :deep(.hljs-type),
.m3-markdown :deep(.hljs-title.class_) { color: var(--color-primary); font-style: italic; }

.m3-markdown :deep(.hljs-comment),
.m3-markdown :deep(.hljs-quote) { color: var(--color-outline); font-style: italic; }

.m3-markdown :deep(.hljs-attr),
.m3-markdown :deep(.hljs-attribute) { color: var(--color-tertiary); }

.m3-markdown :deep(.hljs-tag) { color: var(--color-on-surface-variant); }
.m3-markdown :deep(.hljs-name) { color: var(--color-primary); }

.m3-markdown :deep(.hljs-punctuation),
.m3-markdown :deep(.hljs-operator) { color: var(--color-on-surface-variant); }

.m3-markdown :deep(.hljs-meta),
.m3-markdown :deep(.hljs-meta .hljs-keyword) { color: var(--color-on-surface-variant); }

.m3-markdown :deep(.hljs-variable),
.m3-markdown :deep(.hljs-property) { color: var(--color-on-surface); }

.m3-markdown :deep(.hljs-symbol),
.m3-markdown :deep(.hljs-params) { color: var(--color-on-surface); }

/* Code block wrapper */
.m3-markdown :deep(.m3-code-block) { position: relative; direction: ltr; }

/* Copy button */
.m3-markdown :deep(.m3-code-copy) {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: var(--color-surface-container);
  color: var(--color-on-surface-variant);
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s;
  z-index: 1;
}
.m3-markdown :deep(.m3-code-block:hover .m3-code-copy),
.m3-markdown :deep(.m3-code-copy--shown),
.m3-markdown :deep(.m3-code-copy:focus) { opacity: 1; }
.m3-markdown :deep(.m3-code-copy:hover) { background: var(--color-surface-container-high); color: var(--color-on-surface); }

/* Line highlighting */
.m3-markdown :deep(.m3-code-line) { display: block; }
.m3-markdown :deep(.m3-line-hl) {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  margin: 0 -1em;
  padding: 0 1em;
  border-left: 2px solid color-mix(in srgb, var(--color-primary) 40%, transparent);
  padding-left: calc(1em - 2px);
}

.m3-markdown :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-outline-variant);
  margin: 1.5em 0;
}

.m3-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.75em 0;
}
.m3-markdown :deep(th) {
  background: var(--color-surface-container);
  font-weight: 600;
  text-align: start;
  padding: 0.5em 0.75em;
  border-bottom: 2px solid var(--color-outline-variant);
  font-size: var(--text-label-large);
  color: var(--color-on-surface);
}
.m3-markdown :deep(td) {
  padding: 0.5em 0.75em;
  border-bottom: 1px solid var(--color-outline-variant);
}

.m3-markdown :deep(.m3-math-block) {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  margin: 0.75em 0;
  text-align: center;
}
.m3-markdown :deep(.m3-math-block .katex-display) { margin: 0; }
.m3-markdown :deep(.m3-math .katex),
.m3-markdown :deep(.m3-math-block .katex) { font-size: 1.1em; }
.m3-markdown :deep(.m3-math-error) { color: var(--color-error); font-family: var(--font-mono, monospace); font-size: 0.875em; }

.m3-markdown :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 12px;
  margin: 0.5em 0;
}

/* ── Expressive: tonal blocks on the increased shape scale, no outlines ── */
.m3-markdown-x {
  --m3-md-block: var(--color-surface-container);
  --m3-md-block-high: var(--color-surface-container-high);
}
.m3-markdown-x-contained {
  --m3-md-block: var(--color-surface);
  --m3-md-block-high: var(--color-surface-container-low);
}
.m3-markdown-x :deep(pre) {
  border: none;
  background: var(--m3-md-block);
  border-radius: var(--radius-lg-increased);
  padding: 1.25em 1.5em;
}
.m3-markdown-x :deep(code) {
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
  border-radius: var(--radius-sm);
}
.m3-markdown-x :deep(pre code) { background: none; color: var(--color-on-surface); }
.m3-markdown-x :deep(blockquote) {
  border-inline-start: none;
  border-radius: var(--radius-lg);
  padding: 0.75em 1.25em;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
}
.m3-markdown-x :deep(.m3-code-copy) {
  width: 36px;
  height: 36px;
  top: 10px;
  right: 10px;
  border-radius: 9999px;
  background: var(--color-secondary-container);
  color: var(--color-on-secondary-container);
  transition: opacity 0.15s, border-radius 0.15s;
}
.m3-markdown-x :deep(.m3-code-copy:hover) { background: var(--color-secondary-container); color: var(--color-on-secondary-container); box-shadow: var(--shadow-elevation-1); }
.m3-markdown-x :deep(.m3-code-copy:active) { border-radius: var(--radius-md); }
.m3-markdown-x :deep(.m3-line-hl) {
  border-left: none;
  padding-left: 1em;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-primary-container) 70%, transparent);
}
.m3-markdown-x :deep(hr) {
  border-top: none;
  height: 4px;
  border-radius: 9999px;
  background: var(--m3-md-block-high);
}
.m3-markdown-x :deep(table) {
  border-collapse: separate;
  border-spacing: 0 2px;
}
.m3-markdown-x :deep(th),
.m3-markdown-x :deep(td) { border-bottom: none; background: var(--m3-md-block); }
.m3-markdown-x :deep(th) { background: var(--color-secondary-container); color: var(--color-on-secondary-container); }
.m3-markdown-x :deep(tr > :first-child) { border-start-start-radius: var(--radius-xs); border-end-start-radius: var(--radius-xs); }
.m3-markdown-x :deep(tr > :last-child) { border-start-end-radius: var(--radius-xs); border-end-end-radius: var(--radius-xs); }
.m3-markdown-x :deep(thead tr > :first-child) { border-start-start-radius: var(--radius-lg); }
.m3-markdown-x :deep(thead tr > :last-child) { border-start-end-radius: var(--radius-lg); }
.m3-markdown-x :deep(tbody tr:last-child > :first-child) { border-end-start-radius: var(--radius-lg); }
.m3-markdown-x :deep(tbody tr:last-child > :last-child) { border-end-end-radius: var(--radius-lg); }
.m3-markdown-x :deep(img) { border-radius: var(--radius-lg-increased); }
</style>

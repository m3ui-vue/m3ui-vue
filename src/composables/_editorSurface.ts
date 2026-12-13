/*
 * The editor family's expressive looks (MCodeEditor, MJsonEditor, MDiffViewer, MJsonViewer, MTerminal, MLogViewer,
 * MRichTextEditor, MSpreadsheet, MMarkdown's blocks), in one place so they read as one family. `standard` is each
 * component's original outlined look and keeps its own inline classes. The expressive variants are a library
 * extension (M3 has no editor spec), built from the same M3 Expressive vocabulary as the tables' and the calendar's
 * (see `_tableStyle.ts`): tonal surfaces instead of outlines, the increased shape scale, pill headers and chips,
 * SecondaryContainer for what is active or selected.
 * - `expressive`: no outline; the editor is a surface-container-low tile with extra-large corners (28dp), its header a
 *   row of pills and its body on the same tonal surface.
 * - `expressive-contained`: a surface-container frame (extra-large-increased corners, 32dp) holding the header and a
 *   surface tile (large-increased corners, 20dp) for the body.
 */

export type EditorVariant = 'standard' | 'expressive' | 'expressive-contained'

export const isExpressiveEditor = (v?: EditorVariant): boolean => v === 'expressive' || v === 'expressive-contained'

export interface EditorSurfaceState {
  /** Shows the error ring (a field-like editor with a validation error) */
  error?: boolean
  /** Shows the primary focus ring while focus is inside (field-like editors) */
  focusRing?: boolean
  /** Disabled: the field-like editors' 38% look */
  disabled?: boolean
}

/** Classes for an expressive editor's parts; call only when `isExpressiveEditor(v)` */
export function editorSurfaceClasses(v: EditorVariant, state: EditorSurfaceState = {}) {
  const contained = v === 'expressive-contained'
  // An inset outline, not an inset box-shadow: a shadow paints under the children, so in `expressive` the body's
  // own background (edge to edge) covered it on the sides and bottom and only the top of the ring showed
  const ring = state.error
    ? 'outline-2 -outline-offset-2 outline-error'
    : state.focusRing && !state.disabled
      ? 'focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary'
      : ''
  return {
    /** The whole editor */
    root: [
      'm3-editor-x overflow-hidden',
      contained ? 'm3-editor-x-contained rounded-xl-increased bg-surface-container p-2' : 'rounded-xl bg-surface-container-low',
      ring,
      state.disabled && 'opacity-60',
    ],
    /** The header row (title / language pill, counters, actions) */
    header: ['flex items-center gap-2', contained ? 'px-2 pt-1 pb-2' : 'px-4 pt-3 pb-2'],
    /** The body that holds the content: the same tonal surface, or a surface tile inside the frame */
    body: contained ? 'overflow-hidden rounded-lg-increased bg-surface' : 'bg-surface-container-low',
    /** The body's background as a CSS color, for canvases (xterm) and sticky parts drawn over the content */
    bodyColor: contained ? 'var(--color-surface)' : 'var(--color-surface-container-low)',
    /** A title or language pill: the header's anchor */
    titlePill: 'inline-flex h-8 min-w-0 items-center gap-1.5 rounded-full bg-secondary-container px-3 text-label-large text-on-secondary-container',
    /** A small neutral status pill (cursor position, a file name) on the header's tonal surface */
    pill: [PILL, contained ? 'bg-surface-container-highest text-on-surface-variant' : 'bg-surface-container-high text-on-surface-variant'],
    /** A pill-shaped text action in the header */
    action: [
      'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-label-large transition-[background-color,border-radius] duration-150',
      'text-on-surface-variant hover:bg-on-surface/8 active:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary',
    ],
  }
}

/** A small pill's shape and type, without colors */
export const PILL = 'inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-label-medium tabular-nums'

/** Tonal pills (diff counts, JSON validity): `PILL` plus a container color */
export const EDITOR_PILL_TONE = {
  success: `${PILL} bg-success-container text-on-success-container`,
  error: `${PILL} bg-error-container text-on-error-container`,
  primary: `${PILL} bg-primary-container text-on-primary-container`,
  tertiary: `${PILL} bg-tertiary-container text-on-tertiary-container`,
} as const

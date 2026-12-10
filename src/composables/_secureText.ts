/*
 * Internal (not exported from index.ts): reveal-last-typed for MTextField's password mode, an approximation of
 * Compose's BasicSecureTextField (TextObfuscationMode.RevealLastTyped). A browser's password input can't show one
 * character, so the field becomes a text input whose value is the masked text; each `input` event is mapped back
 * onto the real value by diffing the shown text against what was shown before, with the caret marking where the
 * edit ended (so typing a literal bullet still lands in the right place). One bullet per UTF-16 unit, not per
 * code point as Compose (an emoji shows two)
 */

/** TextFieldDefaults' obfuscation character (BasicSecureTextField's DefaultObfuscationCharacter) */
export const OBFUSCATION_CHAR = '•'
/** LAST_TYPED_CHARACTER_REVEAL_DURATION_MILLIS */
export const REVEAL_DURATION = 1500

/** `real` with every unit masked except `[reveal.start, reveal.end)` */
export function maskText(real: string, reveal?: { start: number; end: number } | null): string {
  let out = ''
  for (let i = 0; i < real.length; i++) out += reveal && i >= reveal.start && i < reveal.end ? real[i] : OBFUSCATION_CHAR
  return out
}

/**
 * The real value after the field's text went from `shownBefore` to `shownNow`, the caret (after the edit) at `caret`.
 * `inserted` is where the new characters sit in it
 */
export function applyShownEdit(shownBefore: string, real: string, shownNow: string, caret: number | null) {
  const max = Math.min(shownBefore.length, shownNow.length)
  let suffix: number
  if (caret != null && caret >= 0 && caret <= shownNow.length) {
    // Everything after the caret was there before
    suffix = Math.min(shownNow.length - caret, shownBefore.length)
  } else {
    suffix = 0
    while (suffix < max && shownBefore[shownBefore.length - 1 - suffix] === shownNow[shownNow.length - 1 - suffix]) suffix++
  }
  let prefix = 0
  const prefixMax = Math.min(shownBefore.length - suffix, shownNow.length - suffix)
  while (prefix < prefixMax && shownBefore[prefix] === shownNow[prefix]) prefix++
  const text = shownNow.slice(prefix, shownNow.length - suffix)
  return {
    real: real.slice(0, prefix) + text + real.slice(real.length - suffix),
    inserted: { start: prefix, end: prefix + text.length },
  }
}

/** Whether `text` is one user-perceived character (Compose reveals only single-glyph insertions) */
export function isSingleGlyph(text: string): boolean {
  if (!text) return false
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<unknown> } }).Segmenter
  if (Seg) return [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].length === 1
  return [...text].length === 1
}

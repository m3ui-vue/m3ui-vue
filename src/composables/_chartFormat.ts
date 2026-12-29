// Internal: the `format` prop of the plain SVG charts, Intl.NumberFormat options or a function
import { intlNumber } from './_intl'

export type ChartNumberFormat = Intl.NumberFormatOptions | ((value: number) => string)

export function chartFormatter(format: ChartNumberFormat | undefined, lang: string): (value: number) => string {
  if (typeof format === 'function') return format
  const f = intlNumber(lang, format ?? { maximumFractionDigits: 2 })
  return (value) => f.format(value)
}

/** A fraction as a percentage, with one decimal when it's too small to read without (0.4%) */
export function percentText(fraction: number, lang: string): string {
  const small = fraction !== 0 && Math.abs(fraction) < 0.1
  return intlNumber(lang, { style: 'percent', maximumFractionDigits: small ? 1 : 0 }).format(fraction)
}

/** East Asian characters: a full em wide */
export const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/

const BROAD = /[mwMW@%]/

/** About how wide a text is at `size` px, for reserving room before anything is measured (CJK glyphs are square) */
export function textWidth(text: string, size = 12): number {
  let em = 0
  for (const ch of text) em += WIDE.test(ch) ? 1 : BROAD.test(ch) ? 0.92 : 0.62
  return Math.ceil(em * size)
}

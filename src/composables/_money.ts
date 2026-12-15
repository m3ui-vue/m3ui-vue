/*
 * Internal (not exported from index.ts): money and number formatting shared by MPrice, MAnimatedNumber and the
 * commerce components. Formatters are cached (a product grid formats hundreds of prices per render).
 *
 * Intl writes a plain "$" (the local peso, US dollars in the US) or a code (MXN in Argentina) for many currencies.
 * Unless `currencyDisplay` is set, the dollar-sign ones get their country instead (AR$, MX$, US$), with the
 * language's spacing for a symbol; symbols that already say which currency they are (US$, MX$, €, R$, ￥) stay as Intl
 * writes them. `currencyDisplay: 'narrowSymbol'` writes a plain `$` for any dollar or peso, for a store whose
 * customers all pay in one currency.
 */

const cache = new Map<string, Intl.NumberFormat>()

function formatter(lang: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${lang}|${JSON.stringify(options)}`
  let f = cache.get(key)
  if (!f) {
    try { f = new Intl.NumberFormat(lang, options) } catch { f = new Intl.NumberFormat('en', options) }
    if (cache.size > 200) cache.clear()
    cache.set(key, f)
  }
  return f
}

/** `formatToParts`, with the dollar-sign currencies saying their country (see above) */
export function numberParts(value: number, lang: string, options: Intl.NumberFormatOptions = {}): Intl.NumberFormatPart[] {
  const out = formatter(lang, options).formatToParts(value)
  if (options.style !== 'currency' || options.currencyDisplay || !options.currency) return out
  const code = options.currency.toUpperCase()
  const symbol = out.find((p) => p.type === 'currency')?.value
  if (symbol !== '$' && symbol !== code) return out
  const narrow = formatter(lang, { ...options, currencyDisplay: 'narrowSymbol' }).formatToParts(value)
  for (const p of narrow) if (p.type === 'currency' && p.value === '$') p.value = code === 'TWD' ? 'NT$' : `${code.slice(0, 2)}$`
  return narrow
}

export interface MoneyOptions {
  /** ISO 4217 code (`USD`, `ARS`, `EUR`…). Without one, a plain number with the usual two decimals */
  currency?: string
  /** Intl's `currencyDisplay`; unset, the dollar-sign currencies say their country (AR$, MX$) */
  currencyDisplay?: Intl.NumberFormatOptions['currencyDisplay']
  /** Drop the decimals of a whole amount (1.500 instead of 1.500,00) */
  trimZeros?: boolean
}

/** The Intl options for an amount */
export function moneyFormat(value: number, o: MoneyOptions = {}): Intl.NumberFormatOptions {
  const f: Intl.NumberFormatOptions = o.currency
    ? { style: 'currency', currency: o.currency, ...(o.currencyDisplay ? { currencyDisplay: o.currencyDisplay } : {}) }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  if (o.trimZeros && Number.isInteger(value)) {
    f.minimumFractionDigits = 0
    f.maximumFractionDigits = 0
  }
  return f
}

export function moneyParts(value: number, lang: string, o: MoneyOptions = {}): Intl.NumberFormatPart[] {
  return numberParts(value, lang, moneyFormat(value, o))
}

export function formatMoney(value: number, lang: string, o: MoneyOptions = {}): string {
  return moneyParts(value, lang, o).map((p) => p.value).join('')
}

/** A percentage of a whole number, for discounts: 0.2 → "20 %" / "20%" as the language writes it */
export function formatPercent(fraction: number, lang: string): string {
  return formatter(lang, { style: 'percent', maximumFractionDigits: 0 }).format(fraction)
}

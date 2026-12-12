// What MStatCard and MHeroStat share: a stat's value as text and the direction of its trend.

export type TrendDirection = 'up' | 'down' | 'flat'

/** Up for a positive change, down for a negative one, flat for 0; undefined without a trend */
export function trendDirection(trend?: number | null): TrendDirection | undefined {
  if (trend == null || Number.isNaN(trend)) return undefined
  return trend > 0 ? 'up' : trend < 0 ? 'down' : 'flat'
}

export const TREND_ICON: Record<TrendDirection, string> = { up: 'trending_up', down: 'trending_down', flat: 'trending_flat' }

/** A numeric value with Intl `format` in `lang`; anything else (or no format) as it is */
export function formatStatValue(value: string | number, format: Intl.NumberFormatOptions | undefined, lang: string): string {
  return typeof value === 'number' && format ? new Intl.NumberFormat(lang, format).format(value) : String(value)
}

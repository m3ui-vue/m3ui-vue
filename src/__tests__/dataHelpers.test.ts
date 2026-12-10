import { afterEach, describe, expect, it, vi } from 'vitest'
import { allEmojis, emojiCategories, randomEmoji, skinTones, toneableEmojis, withSkinTone } from '../data/emojis'
import { flagEmoji, phoneCountries, phoneCountry } from '../composables/phoneNumber'
import { easeOutBack, easeOutCubic, easeOutQuart, easeSamples, mod, randomInt, resolveColor } from '../composables/_gameMotion'
import { SAMPLE_MS } from '../composables/_springAnimation'

describe('emoji data', () => {
  it('categories have ids, icons and emoji; allEmojis is all of them, without repeats', () => {
    expect(emojiCategories.map((c) => c.id)).toEqual(expect.arrayContaining(['smileys', 'people', 'flags']))
    for (const c of emojiCategories) {
      expect(c.icon).toBeTruthy()
      expect(c.emojis.length).toBeGreaterThan(0)
    }
    expect(allEmojis.length).toBe(emojiCategories.reduce((n, c) => n + c.emojis.length, 0))
    expect(new Set(allEmojis).size).toBe(allEmojis.length)
  })

  it('every toneable emoji is in the list; five tones', () => {
    expect(skinTones).toHaveLength(5)
    const all = new Set(allEmojis)
    for (const e of toneableEmojis) expect(all.has(e)).toBe(true)
  })

  it('withSkinTone inserts the modifier after the first code point, dropping a variation selector', () => {
    expect(withSkinTone('👍', 3)).toBe('👍🏽')
    expect(withSkinTone('✌️', 1)).toBe('✌🏻')
    expect(withSkinTone('🙋‍♀️', 5)).toBe('🙋🏿‍♀️')
    // No tone, or an emoji that takes none
    expect(withSkinTone('👍', 0)).toBe('👍')
    expect(withSkinTone('😀', 2)).toBe('😀')
  })

  it('randomEmoji picks from the pool given, or every emoji', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(1 - 1e-12)
    expect(randomEmoji(['a', 'b'])).toBe('b')
    expect(randomEmoji()).toBe(allEmojis.at(-1))
    spy.mockRestore()
    expect(allEmojis).toContain(randomEmoji())
  })
})

describe('phone countries', () => {
  it('flagEmoji turns an ISO code into regional indicators, either case', () => {
    expect(flagEmoji('AR')).toBe('🇦🇷')
    expect(flagEmoji('es')).toBe('🇪🇸')
  })

  it('lists every country once, each with a dial code and its flag among the emoji', () => {
    const list = phoneCountries()
    expect(list.length).toBeGreaterThan(200)
    expect(new Set(list.map((c) => c.iso2)).size).toBe(list.length)
    const flags = new Set(emojiCategories.find((c) => c.id === 'flags')!.emojis)
    for (const c of list) {
      expect(c.iso2).toMatch(/^[A-Z]{2}$/)
      expect(c.dial).toMatch(/^\d+$/)
      expect(flags.has(flagEmoji(c.iso2))).toBe(true)
    }
    // A copy: changing it doesn't change the data
    list.length = 0
    expect(phoneCountries().length).toBeGreaterThan(200)
    expect(phoneCountry('ar')?.iso2).toBe('AR')
  })
})

describe('game motion helpers', () => {
  afterEach(() => vi.restoreAllMocks())

  it('the eases start at 0 and end at 1; easeOutBack overshoots', () => {
    for (const e of [easeOutQuart, easeOutCubic, easeOutBack]) {
      expect(e(0)).toBeCloseTo(0)
      expect(e(1)).toBeCloseTo(1)
    }
    expect(Math.max(...Array.from({ length: 101 }, (_, i) => easeOutBack(i / 100)))).toBeGreaterThan(1)
    // Quart decelerates harder: further along early on
    expect(easeOutQuart(0.2)).toBeGreaterThan(easeOutCubic(0.2))
  })

  it('easeSamples: one per frame, from start to exactly the end', () => {
    const s = easeSamples(0, 360, 1000)
    expect(s).toHaveLength(Math.round(1000 / SAMPLE_MS) + 1)
    expect(s[0]).toBe(0)
    expect(s.at(-1)).toBe(360)
    for (let i = 1; i < s.length; i++) expect(s[i]!).toBeGreaterThanOrEqual(s[i - 1]!)
    expect(easeSamples(5, 9, 0)).toEqual([5, 9])
  })

  it('randomInt stays in range; mod wraps negatives', () => {
    for (let i = 0; i < 200; i++) {
      const n = randomInt(6)
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThan(6)
      expect(Number.isInteger(n)).toBe(true)
    }
    expect(mod(-1, 37)).toBe(36)
    expect(mod(75, 37)).toBe(1)
  })

  it('resolveColor: an M3 role as its token with its on-color, any other color with readable text', () => {
    expect(resolveColor(undefined)).toBeNull()
    expect(resolveColor('primary')).toEqual({ fill: 'var(--color-primary)', text: 'var(--color-on-primary)' })
    expect(resolveColor('surface-container-high')).toEqual({ fill: 'var(--color-surface-container-high)', text: 'var(--color-on-surface)' })
    expect(resolveColor('inverse-primary')!.text).toBe('var(--color-primary)')
    expect(resolveColor('#ffeb3b')!.text).toBe('#1d1b20')
    expect(resolveColor('#000')!.text).toBe('#ffffff')
    expect(resolveColor('rgb(10, 20, 30)')!.text).toBe('#ffffff')
    expect(resolveColor('hsl(0 0% 0%)')!.text).toBe('var(--color-on-surface)')
    expect(resolveColor('#123456', 'tertiary')!.text).toBe('var(--color-tertiary)')
    expect(resolveColor('#123456', 'gold')!.text).toBe('gold')
  })
})

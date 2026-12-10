import { describe, expect, it } from 'vitest'
import { RED_NUMBERS, outsideNumbers, rouletteBetKey, rouletteColor, rouletteWheel, settleRoulette } from '../composables/roulette'

describe('roulette wheel layout', () => {
  it('has every pocket once: 37 on the European wheel, 38 on the American one', () => {
    const eu = rouletteWheel()
    const us = rouletteWheel('american')
    expect(eu).toBe(rouletteWheel('european'))
    expect(new Set(eu).size).toBe(37)
    expect(new Set(us).size).toBe(38)
    for (let n = 0; n <= 36; n++) {
      expect(eu).toContain(n)
      expect(us).toContain(n)
    }
    expect(us).toContain('00')
  })

  it('red and black alternate all the way round, as on a real wheel', () => {
    for (const wheel of [rouletteWheel('european'), rouletteWheel('american')]) {
      const colors = wheel.map(rouletteColor)
      for (let i = 1; i < colors.length; i++) {
        const a = colors[i - 1]
        const b = colors[i]
        if (a !== 'green' && b !== 'green') expect(a).not.toBe(b)
      }
    }
  })

  it('the American wheel has 0 and 00 opposite each other', () => {
    const us = rouletteWheel('american')
    expect(us.indexOf('00') - us.indexOf(0)).toBe(us.length / 2)
  })

  it('18 red numbers; red and black split 1–36', () => {
    expect(RED_NUMBERS).toHaveLength(18)
    expect([...outsideNumbers('red'), ...outsideNumbers('black')].sort((a, b) => a - b)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1))
  })

  it('a bet key ignores the order of its numbers and tells kinds apart', () => {
    expect(rouletteBetKey({ kind: 'split', numbers: [2, 1] })).toBe(rouletteBetKey({ kind: 'split', numbers: [1, 2] }))
    expect(rouletteBetKey({ kind: 'trio', numbers: [0, 1, 2] })).not.toBe(rouletteBetKey({ kind: 'street', numbers: [0, 1, 2] }))
    expect(rouletteBetKey({ kind: 'top-line', numbers: ['00', 0, 1, 2, 3] })).toBe(rouletteBetKey({ kind: 'top-line', numbers: [3, 2, 1, 0, '00'] }))
  })

  it('a bet on 0 does not win on 00 (pockets compare as strings)', () => {
    const s = settleRoulette([{ kind: 'straight', numbers: [0], amount: 1 }], '00')
    expect(s.winners).toEqual([])
    expect(s.net).toBe(-1)
  })
})

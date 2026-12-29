/**
 * The graphic equalizer's model and sound, without Vue: bands, presets, the response of the filters and a Web Audio node
 * that applies them. MEqualizer draws and edits the same bands; `createEqualizerNode` makes them heard.
 */

/** One band of an equalizer */
export interface EqualizerBand {
  /** Center frequency, Hz (the corner frequency of a shelf) */
  frequency: number
  /** dB */
  gain: number
  /** Width of a `peaking` band: higher is narrower. Defaults to one that meets its neighbors (`equalizerQ`) */
  q?: number
  /** `peaking` (default) lifts or cuts around the frequency; the shelves, everything below or above it */
  type?: 'peaking' | 'lowshelf' | 'highshelf'
  /** What MEqualizer writes under the band, in place of its frequency ("Bass") */
  label?: string
}

/** A set of gains to apply at once */
export interface EqualizerPreset {
  id: string
  /** Its name; a built-in id without one is named in the app's language */
  label?: string
  /**
   * One gain per band in dB, in order, or a curve as `[frequency, gain]` points: the curve fits any set of bands, so one
   * preset serves a 5 and a 31 band equalizer
   */
  gains: number[] | [frequency: number, gain: number][]
  /** Preamp in dB, usually negative: room for the lifted bands so the sound doesn't clip */
  preamp?: number
}

/** ISO center frequencies by number of bands: two octaves apart (5), one (10), two thirds (15) and a third (31) */
export const EQUALIZER_FREQUENCIES: Readonly<Record<5 | 10 | 15 | 31, readonly number[]>> = {
  5: [60, 230, 910, 3600, 14000],
  10: [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
  15: [25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000],
  31: [
    20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150,
    4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
  ],
}

/** The presets MEqualizer offers by default */
export const EQUALIZER_PRESETS: readonly EqualizerPreset[] = [
  { id: 'flat', gains: [[1000, 0]], preamp: 0 },
  { id: 'bass-boost', gains: [[31, 7], [62, 6], [125, 4.5], [250, 2], [500, 0], [16000, 0]], preamp: -7 },
  { id: 'treble-boost', gains: [[31, 0], [1000, 0], [2000, 1.5], [4000, 4], [8000, 5.5], [16000, 6.5]], preamp: -6.5 },
  { id: 'vocal', gains: [[31, -4], [125, -2], [250, 0], [500, 2], [1000, 4], [2000, 4.5], [4000, 3], [8000, 0.5], [16000, -1.5]], preamp: -4.5 },
  { id: 'rock', gains: [[31, 5], [62, 4], [125, 2.5], [250, -0.5], [500, -2], [1000, -0.5], [2000, 2], [4000, 3.5], [8000, 4.5], [16000, 4.5]], preamp: -5 },
  { id: 'pop', gains: [[31, -1.5], [62, -0.5], [125, 1], [250, 3], [500, 4], [1000, 3.5], [2000, 1.5], [4000, 0], [8000, -1], [16000, -1.5]], preamp: -4 },
  { id: 'jazz', gains: [[31, 3.5], [62, 3], [125, 1.5], [250, 2], [500, -1.5], [1000, -1.5], [2000, 0], [4000, 1.5], [8000, 3], [16000, 3.5]], preamp: -3.5 },
  { id: 'classical', gains: [[31, 4], [62, 3.5], [125, 2.5], [250, 1.5], [500, -1], [1000, -1], [2000, 0], [4000, 2], [8000, 3], [16000, 3.5]], preamp: -4 },
  { id: 'electronic', gains: [[31, 5.5], [62, 5], [125, 1.5], [250, 0], [500, -2], [1000, 1.5], [2000, 0.5], [4000, 1.5], [8000, 4.5], [16000, 5.5]], preamp: -5.5 },
  { id: 'acoustic', gains: [[31, 4], [62, 4], [125, 3], [250, 1], [500, 1.5], [1000, 1.5], [2000, 3], [4000, 3.5], [8000, 3], [16000, 2]], preamp: -4 },
  { id: 'spoken', gains: [[31, -8], [62, -6], [125, -2], [250, 0], [500, 1], [1000, 3], [2000, 4.5], [4000, 4], [8000, 1], [16000, -2]], preamp: -4.5 },
]

/** Bands ready for MEqualizer: 5, 10, 15 or 31 standard ones, or your own frequencies, flat or with the given gains */
export function createEqualizerBands(bands: 5 | 10 | 15 | 31 | readonly number[] = 10, gains: readonly number[] = []): EqualizerBand[] {
  const list = typeof bands === 'number' ? EQUALIZER_FREQUENCIES[bands] : bands
  return (list ?? []).map((frequency, i) => ({ frequency, gain: gains[i] ?? 0 }))
}

/** A preset's gains for these bands, in dB: as listed, or read off its curve on a logarithmic frequency scale */
export function presetGains(preset: EqualizerPreset, bands: readonly Pick<EqualizerBand, 'frequency'>[]): number[] {
  const g = preset.gains
  if (!g.length) return bands.map(() => 0)
  if (typeof g[0] === 'number') return bands.map((_, i) => (g as number[])[i] ?? 0)
  const pts = [...(g as [number, number][])].sort((a, b) => a[0] - b[0])
  return bands.map(({ frequency }) => {
    const i = pts.findIndex(([f]) => f >= frequency)
    if (i === 0) return pts[0]![1]
    if (i < 0) return pts[pts.length - 1]![1]
    const [f0, g0] = pts[i - 1]!
    const [f1, g1] = pts[i]!
    return g0 + (g1 - g0) * (Math.log(frequency / f0) / Math.log(f1 / f0))
  })
}

/** The Q that makes band `index` as wide as the space to its neighbors (about 1.4 for one-octave bands) */
export function equalizerQ(bands: readonly EqualizerBand[], index: number): number {
  const own = bands[index]?.q
  if (own !== undefined && own > 0) return own
  const f = bands[index]?.frequency ?? 0
  const spaces = [bands[index - 1], bands[index + 1]]
    .map((b) => (b && b.frequency > 0 && f > 0 ? Math.abs(Math.log2(b.frequency / f)) : 0))
    .filter((o) => o > 0)
  if (!spaces.length) return Math.SQRT2
  const octaves = spaces.reduce((a, b) => a + b, 0) / spaces.length
  return Math.sqrt(2 ** octaves) / (2 ** octaves - 1)
}

/**
 * What the filters really do at each frequency, in dB: the sum of every band's response, as the Web Audio filters
 * compute it (neighboring bands add up, so it differs from the slider positions). For drawing it, or checking a preset
 */
export function equalizerResponse(
  bands: readonly EqualizerBand[],
  frequencies: readonly number[],
  options: { preamp?: number; sampleRate?: number } = {},
): number[] {
  const rate = options.sampleRate ?? 48000
  // The Web Audio spec's biquad formulas (Robert Bristow-Johnson's cookbook)
  const filters = bands.map((b, i) => {
    const w = 2 * Math.PI * Math.min(0.5, Math.max(0, b.frequency / rate))
    const A = 10 ** (b.gain / 40)
    const cos = Math.cos(w)
    const sin = Math.sin(w)
    if (b.type === 'lowshelf' || b.type === 'highshelf') {
      const k = Math.SQRT2 * sin * Math.sqrt(A)
      const s = b.type === 'lowshelf' ? 1 : -1
      return {
        b: [A * (A + 1 - s * (A - 1) * cos + k), s * 2 * A * (A - 1 - s * (A + 1) * cos), A * (A + 1 - s * (A - 1) * cos - k)],
        a: [A + 1 + s * (A - 1) * cos + k, s * -2 * (A - 1 + s * (A + 1) * cos), A + 1 + s * (A - 1) * cos - k],
      }
    }
    const alpha = sin / (2 * equalizerQ(bands, i))
    return { b: [1 + alpha * A, -2 * cos, 1 - alpha * A], a: [1 + alpha / A, -2 * cos, 1 - alpha / A] }
  })
  const power = (c: number[], w: number) => {
    const re = c[0]! + c[1]! * Math.cos(w) + c[2]! * Math.cos(2 * w)
    const im = c[1]! * Math.sin(w) + c[2]! * Math.sin(2 * w)
    return re * re + im * im
  }
  return frequencies.map((f) => {
    const w = 2 * Math.PI * Math.min(0.5, Math.max(0, f / rate))
    let db = options.preamp ?? 0
    for (const { a, b } of filters) {
      const den = power(a, w)
      const num = power(b, w)
      if (den > 0 && num > 0) db += 10 * Math.log10(num / den)
    }
    return db
  })
}

export interface EqualizerNodeOptions {
  /** dB before the bands */
  preamp?: number
  /** Lets the sound through untouched */
  bypass?: boolean
  /** Seconds a change takes to settle, so moving a band doesn't click */
  smoothing?: number
}

/** An equalizer in a Web Audio graph */
export interface EqualizerNode {
  /** Connect the source here */
  readonly input: AudioNode
  /** Connect this to what comes next (an AnalyserNode, the destination) */
  readonly output: AudioNode
  /** Applies the bands: gains glide; a different number of them rebuilds the filters */
  setBands(bands: readonly EqualizerBand[]): void
  /** dB */
  setPreamp(db: number): void
  setBypass(bypass: boolean): void
  /** Takes the whole chain out of the graph */
  disconnect(): void
}

/**
 * An equalizer for a Web Audio graph: a preamp and one BiquadFilterNode per band, in series.
 *
 * ```ts
 * const eq = createEqualizerNode(ctx, bands.value, { preamp: -3 })
 * source.connect(eq.input)
 * eq.output.connect(ctx.destination)
 * watch(bands, (b) => eq.setBands(b), { deep: true })
 * ```
 */
export function createEqualizerNode(
  context: BaseAudioContext,
  bands: readonly EqualizerBand[],
  options: EqualizerNodeOptions = {},
): EqualizerNode {
  const smoothing = Math.max(0, options.smoothing ?? 0.02)
  const input = context.createGain()
  const output = context.createGain()
  let filters: BiquadFilterNode[] = []
  let current = bands
  let preamp = options.preamp ?? 0
  let bypass = options.bypass ?? false

  // setTargetAtTime closes 63% of the distance in one time constant: three of them is close enough to "settled"
  function glide(param: AudioParam, value: number, now: boolean) {
    if (now || !smoothing) {
      param.cancelScheduledValues(context.currentTime)
      param.setValueAtTime(value, context.currentTime)
    } else param.setTargetAtTime(value, context.currentTime, smoothing / 3)
  }

  function apply(now: boolean) {
    // Bypassed, every filter is at 0 dB, which lets the sound through as it is: no rewiring, so no click
    glide(input.gain, bypass ? 1 : 10 ** (preamp / 20), now)
    filters.forEach((node, i) => {
      const band = current[i]!
      const type = band.type ?? 'peaking'
      if (node.type !== type) node.type = type
      // Above half the sample rate there's nothing to filter, and the param would warn
      glide(node.frequency, Math.min(band.frequency, context.sampleRate / 2), now)
      glide(node.Q, equalizerQ(current, i), now)
      glide(node.gain, bypass ? 0 : band.gain, now)
    })
  }

  function build() {
    input.disconnect()
    for (const node of filters) node.disconnect()
    filters = current.map(() => context.createBiquadFilter())
    let tail: AudioNode = input
    for (const node of filters) {
      tail.connect(node)
      tail = node
    }
    tail.connect(output)
    apply(true)
  }
  build()

  return {
    input,
    output,
    setBands(next) {
      const rebuild = next.length !== filters.length
      current = next
      if (rebuild) build()
      else apply(false)
    },
    setPreamp(db) {
      preamp = db
      apply(false)
    },
    setBypass(on) {
      bypass = on
      apply(false)
    },
    disconnect() {
      input.disconnect()
      for (const node of filters) node.disconnect()
      output.disconnect()
    },
  }
}

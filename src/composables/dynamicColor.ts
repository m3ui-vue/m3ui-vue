// Dynamic color: a full M3 color scheme (light and dark) generated from one seed color with Google's
// material-color-utilities (HCT, DynamicScheme). The package is loaded with a dynamic import, so apps that
// never use a seed don't download it; it's bundled into the library (its 0.4.0 ESM build has an extensionless
// import that Node can't resolve, which would break SSR and tests if it were left external).

export type SchemeVariant =
  | 'tonal-spot'
  | 'expressive'
  | 'vibrant'
  | 'fidelity'
  | 'content'
  | 'neutral'
  | 'monochrome'
  | 'rainbow'
  | 'fruit-salad'

export interface SeedOptions {
  /** How the seed spreads into the scheme. `tonal-spot` is Android's default (calm, seed-led). */
  variant?: SchemeVariant
  /** Contrast level: 0 standard, 0.5 medium, 1 high (-1 reduced). */
  contrast?: number
}

/** Token name (as in `--color-<name>`) → hex, for each scheme. */
export interface GeneratedScheme {
  light: Record<string, string>
  dark: Record<string, string>
  /**
   * Light roles that change under the expressive light scheme (`data-m3-color-scheme="expressive"`, standard
   * contrast): the status extensions' `on-*-container` at tone 30 instead of 10. M3's own roles need none, a
   * generated scheme already has them at tone 30.
   */
  expressiveLight?: Record<string, string>
}

/**
 * The `--color-*` roles a generated scheme sets from M3's dynamic colors. The library's status extensions
 * (`success*`, `warning*`, `info*`) are added on top, harmonized with the seed (see `statusColors`).
 */
export const schemeRoles = [
  'primary', 'on-primary', 'primary-container', 'on-primary-container',
  'secondary', 'on-secondary', 'secondary-container', 'on-secondary-container',
  'tertiary', 'on-tertiary', 'tertiary-container', 'on-tertiary-container',
  'error', 'on-error', 'error-container', 'on-error-container',
  'background', 'on-background',
  'surface', 'on-surface', 'surface-variant', 'on-surface-variant',
  'surface-dim', 'surface-bright',
  'surface-container-lowest', 'surface-container-low', 'surface-container',
  'surface-container-high', 'surface-container-highest',
  'outline', 'outline-variant',
  'inverse-surface', 'inverse-on-surface', 'inverse-primary',
  'scrim', 'shadow',
  'primary-fixed', 'primary-fixed-dim', 'on-primary-fixed', 'on-primary-fixed-variant',
  'secondary-fixed', 'secondary-fixed-dim', 'on-secondary-fixed', 'on-secondary-fixed-variant',
  'tertiary-fixed', 'tertiary-fixed-dim', 'on-tertiary-fixed', 'on-tertiary-fixed-variant',
] as const

const camel = (role: string) => role.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())

/** Generates the light and dark schemes for a seed color (`#rrggbb`). */
export async function generateScheme(seed: string, options: SeedOptions = {}): Promise<GeneratedScheme> {
  const mcu = await import('@material/material-color-utilities')
  const variants = {
    'tonal-spot': mcu.SchemeTonalSpot,
    expressive: mcu.SchemeExpressive,
    vibrant: mcu.SchemeVibrant,
    fidelity: mcu.SchemeFidelity,
    content: mcu.SchemeContent,
    neutral: mcu.SchemeNeutral,
    monochrome: mcu.SchemeMonochrome,
    rainbow: mcu.SchemeRainbow,
    'fruit-salad': mcu.SchemeFruitSalad,
  }
  const Scheme = variants[options.variant ?? 'tonal-spot'] ?? mcu.SchemeTonalSpot
  const source = mcu.Hct.fromInt(mcu.argbFromHex(seed))
  const colors = new mcu.MaterialDynamicColors() as unknown as Record<string, () => { getArgb(s: unknown): number }>
  const build = (dark: boolean) => {
    const scheme = new Scheme(source, dark, options.contrast ?? 0)
    const out: Record<string, string> = {}
    for (const role of schemeRoles) {
      const color = colors[camel(role)]?.call(colors)
      if (color) out[role] = mcu.hexFromArgb(color.getArgb(scheme))
    }
    return out
  }
  const light = build(false)
  const dark = build(true)
  const expressiveLight: Record<string, string> = {}
  // Status colors as M3 custom colors: the fixed green and amber nudged toward the seed's hue (Blend.harmonize,
  // what Android does with custom colors), so they sit with the palette instead of against it
  for (const [name, value] of Object.entries(statusColors)) {
    const c = mcu.customColor(source.toInt(), { name, value: mcu.argbFromHex(value), blend: true })
    for (const [out, group] of [[light, c.light], [dark, c.dark]] as const) {
      out[name] = mcu.hexFromArgb(group.color)
      out[`on-${name}`] = mcu.hexFromArgb(group.onColor)
      out[`${name}-container`] = mcu.hexFromArgb(group.colorContainer)
      out[`on-${name}-container`] = mcu.hexFromArgb(group.onColorContainer)
    }
    // Expressive light scheme: tone 30 of the same palette (customColor's a1), which is its dark container
    expressiveLight[`on-${name}-container`] = mcu.hexFromArgb(c.dark.colorContainer)
  }
  return { light, dark, expressiveLight }
}

/** The base colors of the status extensions, before a seed harmonizes them */
export const statusColors = { success: '#2e7d32', warning: '#ffb300', info: '#0288d1' } as const

/** The roles Compose's `expressiveLightColorScheme()` changes (tone 30 of their palette instead of tone 10). */
const EXPRESSIVE_ROLES = ['on-primary-container', 'on-secondary-container', 'on-tertiary-container', 'on-error-container']

/** CSS for a scheme under `[data-palette='<id>']` (light) and `[data-palette='<id>'].dark`, like palettes.css. */
export function schemeToCss(scheme: GeneratedScheme, id: string): string {
  const block = (tokens: Record<string, string>) =>
    Object.entries(tokens).map(([k, v]) => `  --color-${k}: ${v};`).join('\n')
  let css = `[data-palette='${id}'] {\n${block(scheme.light)}\n}\n[data-palette='${id}'].dark {\n  color-scheme: dark;\n${block(scheme.dark)}\n}\n`
  // theme.css's expressive light scheme (`data-m3-color-scheme="expressive"`) moves the built-in palettes'
  // on-*-container roles from tone 10 to tone 30. A generated scheme follows the newer color spec of
  // material-color-utilities, already at tone 30 (or, in fidelity/content, a tone picked against its container):
  // keep its own values there. The status extensions follow the expressive scheme too (tone 30, expressiveLight).
  const keep: Record<string, string> = {}
  for (const r of EXPRESSIVE_ROLES) if (scheme.light[r]) keep[r] = scheme.light[r]
  Object.assign(keep, scheme.expressiveLight)
  if (Object.keys(keep).length) {
    const on = `:root[data-m3-color-scheme='expressive']:not(.dark):not([data-contrast])`
    css += `${on}[data-palette='${id}'],\n${on} [data-palette='${id}']:not(.dark) {\n${block(keep)}\n}\n`
  }
  return css
}

export interface PaletteCssOptions {
  /** How the seed spreads into the scheme (`'tonal-spot'` by default) */
  variant?: SchemeVariant
  /**
   * Also write the medium and high contrast levels, for `data-contrast="medium" | "high"` on `<html>`
   * (`createM3UI({ contrast })`, `useColorPalette().setContrast()`). Default `true`
   */
  contrast?: boolean
}

/** M3's contrast levels as DynamicScheme contrast amounts */
const CONTRAST_LEVELS = [['medium', 0.5], ['high', 1]] as const

/**
 * The whole stylesheet of a palette made from a seed color, as a static file: light and dark (`schemeToCss`), plus
 * the medium and high contrast levels, under `[data-palette='<id>']` like the built-in palettes. With this CSS
 * loaded, a `createM3UI({ customPalettes: [{ id, label, seed }] })` entry uses it instead of generating the scheme
 * in the browser (no color library downloaded, nothing to wait for on the first paint). Runs in Node too (the
 * `@m3ui-vue/m3ui-vue/color` entry); `pnpm create @m3ui-vue palette` writes it to a file.
 */
export async function paletteCss(id: string, seed: string, options: PaletteCssOptions = {}): Promise<string> {
  const { variant, contrast = true } = options
  const block = (selector: string, tokens: Record<string, string>, dark = false) =>
    `${selector} {\n${dark ? '  color-scheme: dark;\n' : ''}${Object.entries(tokens).map(([k, v]) => `  --color-${k}: ${v};`).join('\n')}\n}\n`
  let css = schemeToCss(await generateScheme(seed, { variant }), id)
  if (contrast) {
    for (const [level, amount] of CONTRAST_LEVELS) {
      const scheme = await generateScheme(seed, { variant, contrast: amount })
      // Light blocks exclude .dark: otherwise they'd tie with the dark block on specificity
      css += block(`[data-palette='${id}'][data-contrast='${level}']:not(.dark)`, scheme.light)
      css += block(`[data-palette='${id}'][data-contrast='${level}'].dark`, scheme.dark, true)
    }
  }
  return css
}

/**
 * The seed color of an image's pixels (RGBA bytes, as `ImageData.data`): its colors quantized and scored the way
 * Android picks a wallpaper's source color (QuantizerCelebi + Score). Fully transparent pixels are skipped.
 */
export async function seedFromPixels(rgba: ArrayLike<number>): Promise<string> {
  const mcu = await import('@material/material-color-utilities')
  // QuantizerWsmeans starts from Math.random() cluster assignments, so the same image could give a different seed
  // on every read. Android's Java version seeds its Random with 0x42688: run it on a generator seeded the same way
  // (the quantization is synchronous, so nothing else sees the swap).
  const random = Math.random
  let state = 0x42688
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  try {
    return mcu.hexFromArgb(mcu.sourceColorFromImageBytes(rgba as Uint8ClampedArray))
  } finally {
    Math.random = random
  }
}

// Android's WallpaperColors scales a wallpaper down to about this many pixels before quantizing: plenty for
// picking a color, and fast whatever the image's size.
const EXTRACTION_AREA = 112 * 112

/**
 * The seed color of an image, for `generateScheme`, `useColorPalette().setSeed()` or `MScheme`: what Android does
 * with the wallpaper. Takes a URL (cross-origin images need CORS headers, or the canvas can't be read), an `<img>`,
 * an `ImageBitmap` or a `Blob` (a file the user picked). Browser only.
 */
export async function seedFromImage(source: string | HTMLImageElement | ImageBitmap | Blob): Promise<string> {
  let image: CanvasImageSource & { width: number; height: number }
  let objectUrl: string | undefined
  if (typeof source === 'string' || source instanceof Blob) {
    // A Blob goes through an <img> too: createImageBitmap decodes colors differently (another seed for the same
    // file than its URL gives)
    if (typeof source !== 'string') objectUrl = URL.createObjectURL(source)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = objectUrl ?? (source as string)
    try {
      await img.decode()
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    image = img
  } else {
    if (source instanceof HTMLImageElement && !source.complete) await source.decode()
    image = source
  }
  const w = (image as HTMLImageElement).naturalWidth || image.width
  const h = (image as HTMLImageElement).naturalHeight || image.height
  if (!w || !h) throw new Error('seedFromImage: the image has no size')
  const scale = Math.min(1, Math.sqrt(EXTRACTION_AREA / (w * h)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('seedFromImage: no 2D canvas')
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return seedFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
}

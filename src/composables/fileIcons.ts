/**
 * The Material Symbol and M3 color role for a file name, by its extension (`MFileExplorer`, usable on its own for
 * file lists and attachments). Unknown extensions get a plain document.
 */

export interface FileTypeIcon {
  icon: string
  /** A CSS color: an M3 role variable */
  color: string
}

const groups: [string, string, string[]][] = [
  ['image', 'var(--color-tertiary)', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'heic', 'tif', 'tiff']],
  ['shapes', 'var(--color-tertiary)', ['svg', 'fig', 'sketch', 'ai', 'psd', 'xd']],
  ['movie', 'var(--color-error)', ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']],
  ['audio_file', 'var(--color-error)', ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus']],
  ['picture_as_pdf', 'var(--color-error)', ['pdf']],
  ['code', 'var(--color-primary)', ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'svelte', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp', 'cs', 'php', 'lua', 'dart', 'scala', 'zig']],
  ['html', 'var(--color-primary)', ['html', 'htm', 'xml', 'xhtml']],
  ['css', 'var(--color-primary)', ['css', 'scss', 'sass', 'less']],
  ['data_object', 'var(--color-warning)', ['json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'ini', 'env', 'lock']],
  ['table', 'var(--color-success)', ['csv', 'tsv', 'xls', 'xlsx', 'ods', 'numbers']],
  ['slideshow', 'var(--color-warning)', ['ppt', 'pptx', 'key', 'odp']],
  ['article', 'var(--color-secondary)', ['md', 'mdx', 'txt', 'rtf', 'doc', 'docx', 'odt', 'pages', 'log']],
  ['folder_zip', 'var(--color-secondary)', ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz']],
  ['terminal', 'var(--color-on-surface-variant)', ['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd']],
  ['database', 'var(--color-success)', ['sql', 'db', 'sqlite', 'sqlite3']],
  ['font_download', 'var(--color-secondary)', ['ttf', 'otf', 'woff', 'woff2']],
  ['deployed_code', 'var(--color-on-surface-variant)', ['exe', 'dmg', 'app', 'apk', 'deb', 'rpm', 'msi', 'wasm', 'bin', 'iso']],
]
const byExt = new Map<string, FileTypeIcon>()
for (const [icon, color, exts] of groups) for (const e of exts) byExt.set(e, { icon, color })

const byName: Record<string, FileTypeIcon> = {
  dockerfile: { icon: 'deployed_code', color: 'var(--color-info)' },
  makefile: { icon: 'terminal', color: 'var(--color-on-surface-variant)' },
  license: { icon: 'license', color: 'var(--color-secondary)' },
  '.gitignore': { icon: 'commit', color: 'var(--color-on-surface-variant)' },
}

/** The lowercase extension of a file name (`'tar.gz'` gives `'gz'`), `''` without one */
export function fileExtension(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}

/** The icon and color for a file name, or for a folder (`folder`, open or not) */
export function fileTypeIcon(name: string, kind: 'file' | 'folder' = 'file', open = false): FileTypeIcon {
  if (kind === 'folder') return { icon: open ? 'folder_open' : 'folder', color: 'var(--color-primary)' }
  return byName[name.toLowerCase()] ?? byExt.get(fileExtension(name)) ?? { icon: 'draft', color: 'var(--color-on-surface-variant)' }
}

/** A byte count in the largest unit that keeps it ≥ 1 (B, kB, MB, GB, TB), written by `Intl` in `lang` */
export function formatBytes(bytes: number, lang = 'en'): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
  let v = Math.max(0, bytes)
  let u = 0
  while (v >= 1000 && u < units.length - 1) {
    v /= 1000
    u++
  }
  const opts: Intl.NumberFormatOptions = { style: 'unit', unit: units[u], unitDisplay: 'short', maximumFractionDigits: u === 0 || v >= 100 ? 0 : 1 }
  try {
    return new Intl.NumberFormat(lang, opts).format(v)
  } catch {
    return new Intl.NumberFormat('en', opts).format(v)
  }
}

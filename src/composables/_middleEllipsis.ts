// Internal: where MTextClamp's middle ellipsis cuts a file name or an id: the end is always shown, the start gives way

/** Marks that belong to the character before them: a cut there would tear an accent or an emoji apart */
const JOINED = /^[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/u

/**
 * Splits `text` into the part that may be cut and the end that stays. With no `keep`, a file name keeps its extension
 * and the 4 characters before it ("…2024.pdf"), and anything else its last 6
 */
export function splitMiddle(text: string, keep?: number): [head: string, tail: string] {
  const chars = Array.from(text)
  let n = keep
  if (n === undefined) {
    // "archive.tar.gz" keeps both; a sentence's last dot or a long suffix isn't an extension
    const ext = /(?:\.tar)?\.[\p{L}\p{N}]{1,8}$/u.exec(text)
    n = ext && ext.index > 0 ? Array.from(ext[0]).length + 4 : 6
  }
  let cut = Math.max(0, chars.length - Math.max(0, Math.floor(n)))
  while (cut > 0 && cut < chars.length && (JOINED.test(chars[cut]!) || chars[cut - 1] === '\u200d')) cut--
  return [chars.slice(0, cut).join(''), chars.slice(cut).join('')]
}

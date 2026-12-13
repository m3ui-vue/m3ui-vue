/**
 * The data inspector of `MHexEditor` as pure functions: the bytes at an offset read as every common number type,
 * little or big endian. Types that need more bytes than remain are left out (`null`).
 */

export interface HexInspection {
  binary: string | null
  int8: number | null
  uint8: number | null
  int16: number | null
  uint16: number | null
  int32: number | null
  uint32: number | null
  int64: bigint | null
  uint64: bigint | null
  float32: number | null
  float64: number | null
  /** The bytes from the offset up to the first zero (at most 32) as UTF-8 */
  utf8: string | null
}

export type HexInspectType = keyof HexInspection

export const HEX_INSPECT_TYPES: HexInspectType[] = [
  'binary', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'int64', 'uint64', 'float32', 'float64', 'utf8',
]

export function inspectBytes(bytes: Uint8Array, offset: number, littleEndian = true): HexInspection {
  const left = bytes.length - offset
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const has = (n: number) => offset >= 0 && left >= n
  let utf8: string | null = null
  if (has(1)) {
    let end = offset
    while (end < bytes.length && end - offset < 32 && bytes[end] !== 0) end++
    try {
      utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(offset, end))
    } catch {
      utf8 = null
    }
  }
  return {
    binary: has(1) ? bytes[offset]!.toString(2).padStart(8, '0') : null,
    int8: has(1) ? view.getInt8(offset) : null,
    uint8: has(1) ? view.getUint8(offset) : null,
    int16: has(2) ? view.getInt16(offset, littleEndian) : null,
    uint16: has(2) ? view.getUint16(offset, littleEndian) : null,
    int32: has(4) ? view.getInt32(offset, littleEndian) : null,
    uint32: has(4) ? view.getUint32(offset, littleEndian) : null,
    int64: has(8) ? view.getBigInt64(offset, littleEndian) : null,
    uint64: has(8) ? view.getBigUint64(offset, littleEndian) : null,
    float32: has(4) ? view.getFloat32(offset, littleEndian) : null,
    float64: has(8) ? view.getFloat64(offset, littleEndian) : null,
    utf8,
  }
}

/**
 * Reads an offset typed by a person: `0x1f`, `1Fh`, `$1F` or `#1F` as hex, plain digits as decimal, or hex digits
 * with a letter in them (`1f`) as hex. `null` when it isn't a number
 */
export function parseHexOffset(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  let m = /^(?:0x|\$|#)([0-9a-f]+)$/i.exec(t) ?? /^([0-9a-f]+)h$/i.exec(t)
  if (m) return parseInt(m[1]!, 16)
  if (/^\d+$/.test(t)) return parseInt(t, 10)
  m = /^([0-9a-f]+)$/i.exec(t)
  return m ? parseInt(m[1]!, 16) : null
}

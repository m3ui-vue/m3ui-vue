/**
 * Turns a HAR log (what a browser's Network panel exports as "Save all as HAR") into `MNetworkWaterfall` entries:
 * start times relative to the first request, HAR's timing phases as they are, the transfer size, and a resource
 * type from Chrome's `_resourceType` or else the MIME type.
 */
import type { NetworkEntry, NetworkResourceType } from '../components/MNetworkWaterfall.vue'

interface HarEntry {
  startedDateTime: string
  time?: number
  request: { method: string; url: string }
  response: { status: number; statusText?: string; content?: { size?: number; mimeType?: string }; _transferSize?: number; bodySize?: number }
  timings?: Record<string, number>
  _resourceType?: string
  _initiator?: { type?: string; url?: string }
}

/** The resource type of a MIME type (`application/json` → `fetch`, `image/png` → `image`) */
export function resourceTypeOf(mime: string | undefined, url = ''): NetworkResourceType {
  const m = (mime ?? '').toLowerCase()
  if (m.includes('html')) return 'document'
  if (m.includes('javascript') || m.includes('ecmascript') || /\.m?js(\?|$)/.test(url)) return 'script'
  if (m.includes('css')) return 'stylesheet'
  if (m.startsWith('image/')) return 'image'
  if (m.startsWith('font/') || m.includes('woff') || m.includes('opentype')) return 'font'
  if (m.startsWith('video/') || m.startsWith('audio/')) return 'media'
  if (m.includes('json') || m.includes('xml') || m.startsWith('text/plain')) return 'fetch'
  return 'other'
}

const CHROME_TYPES: Record<string, NetworkResourceType> = {
  document: 'document', script: 'script', stylesheet: 'stylesheet', image: 'image', font: 'font', media: 'media',
  xhr: 'xhr', fetch: 'fetch', websocket: 'websocket', manifest: 'other', other: 'other',
}

/** HAR (`{ log: { entries } }` or the entries array) → entries for MNetworkWaterfall */
export function fromHar(har: { log: { entries: HarEntry[] } } | HarEntry[]): NetworkEntry[] {
  const list = Array.isArray(har) ? har : har.log.entries
  if (!list.length) return []
  const t0 = Math.min(...list.map((e) => Date.parse(e.startedDateTime)))
  return list.map((e, i) => {
    const timings: Record<string, number> = {}
    for (const [k, v] of Object.entries(e.timings ?? {})) if (typeof v === 'number' && v >= 0) timings[k] = v
    const size = e.response._transferSize ?? (e.response.bodySize != null && e.response.bodySize >= 0 ? e.response.bodySize : e.response.content?.size)
    return {
      id: i,
      url: e.request.url,
      method: e.request.method,
      status: e.response.status,
      statusText: e.response.statusText,
      type: CHROME_TYPES[e._resourceType ?? ''] ?? resourceTypeOf(e.response.content?.mimeType, e.request.url),
      mimeType: e.response.content?.mimeType,
      size,
      start: Date.parse(e.startedDateTime) - t0,
      duration: e.time,
      timings,
      initiator: e._initiator?.url ?? e._initiator?.type,
    }
  })
}

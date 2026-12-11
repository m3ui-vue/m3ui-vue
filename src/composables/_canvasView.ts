/**
 * Internal (not exported from index.ts): pure helpers the zoom/pan canvases share (MFlow, MFlowMinimap, MDrawCanvas,
 * MInfiniteCanvas). The viewport is `_useZoomPan`'s: world point `p` shows at `p * zoom + (x, y)` px in the view.
 */
import type { ZoomPanRect, ZoomPanSize, ZoomPanViewport } from './_useZoomPan'

/** The part of the world in view, in world units, grown by `margin` view px on every side */
export function viewWorldRect(vp: ZoomPanViewport, view: ZoomPanSize, margin = 0): ZoomPanRect {
  const z = vp.zoom || 1
  return { x: (-vp.x - margin) / z, y: (-vp.y - margin) / z, width: (view.width + 2 * margin) / z, height: (view.height + 2 * margin) / z }
}

export interface GridPattern {
  /** On-screen spacing in px (a power-of-two multiple of the world spacing, so it never gets denser than `minGap`) */
  gap: number
  /** Where a grid line / dot falls in the first tile, in view px (0 ≤ x, y < gap) */
  x: number
  y: number
  /** Dot radius in px: follows the zoom, within 0.6–1.4 */
  r: number
}

/** A background grid of `size` world units seen through `vp`: coarser when zoomed out, so dots don't turn into a gray haze */
export function gridPattern(vp: ZoomPanViewport, size: number, minGap = 10): GridPattern {
  let gap = Math.max(1e-6, size * vp.zoom)
  while (gap < minGap) gap *= 2
  return { gap, x: ((vp.x % gap) + gap) % gap, y: ((vp.y % gap) + gap) % gap, r: Math.max(0.6, Math.min(1.4, vp.zoom)) }
}

/** The rectangle around all `rects`, or null when there are none */
export function unionRect(rects: Iterable<ZoomPanRect>): ZoomPanRect | null {
  let x1 = Infinity
  let y1 = Infinity
  let x2 = -Infinity
  let y2 = -Infinity
  for (const r of rects) {
    x1 = Math.min(x1, r.x)
    y1 = Math.min(y1, r.y)
    x2 = Math.max(x2, r.x + r.width)
    y2 = Math.max(y2, r.y + r.height)
  }
  return x1 === Infinity ? null : { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/** Whether `inner` lies wholly inside `outer` */
export const rectContains = (outer: ZoomPanRect, inner: ZoomPanRect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

/** Whether two rectangles overlap (touching edges count, so a zero-size item on the edge is kept) */
export const rectsOverlap = (a: ZoomPanRect, b: ZoomPanRect) =>
  a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y

// ── Minimap ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The world area a `width` × `height` minimap shows: everything (`blocks` and the `view`), centered, in the minimap's
 * own aspect, with 10% to spare
 */
export function minimapFrame(blocks: Iterable<ZoomPanRect>, view: ZoomPanRect, width: number, height: number): ZoomPanRect {
  const all = unionRect([view, ...blocks])!
  const w = Math.max(1, all.width)
  const h = Math.max(1, all.height)
  const scale = Math.max(w / width, h / height) * 1.1
  const vw = width * scale
  const vh = height * scale
  return { x: all.x + w / 2 - vw / 2, y: all.y + h / 2 - vh / 2, width: vw, height: vh }
}

/** An SVG path (fill-rule evenodd) dimming the minimap's `frame` outside the `view` */
export function minimapMask(frame: ZoomPanRect, view: ZoomPanRect) {
  const b = frame
  const v = view
  return `M${b.x},${b.y}h${b.width}v${b.height}h${-b.width}Z M${v.x},${v.y}v${v.height}h${v.width}v${-v.height}Z`
}

/** A client point over the minimap element (box `box`) in world units */
export function minimapPoint(clientX: number, clientY: number, box: { left: number; top: number; width: number; height: number }, frame: ZoomPanRect) {
  return {
    x: frame.x + ((clientX - box.left) / (box.width || 1)) * frame.width,
    y: frame.y + ((clientY - box.top) / (box.height || 1)) * frame.height,
  }
}

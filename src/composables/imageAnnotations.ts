// MImageAnnotator's data, and the conversions an app needs around it: to and from pixels, YOLO label files and COCO
// JSON. Plain functions without Vue or DOM, so they work on a server too.
import {
  boxBounds, boxCorners, pathDistance, pointInBox, pointInPolygon, pointsBounds, polygonArea, type Point2D, type TransformRect,
} from './transformGeometry'

interface ImageAnnotationBase {
  id: string
  /** The id of its label (class) */
  label?: string
  /** A comment, a description: free text of yours */
  note?: string
  /** Can be selected but not changed */
  locked?: boolean
  /** Not drawn (still in the list) */
  hidden?: boolean
  /** Anything of yours that should travel with it */
  data?: unknown
}
/** `x` / `y` the top-left corner before turning; `rotation` in degrees, clockwise around the center */
export interface ImageBoxAnnotation extends ImageAnnotationBase { type: 'box'; x: number; y: number; width: number; height: number; rotation?: number }
export interface ImagePolygonAnnotation extends ImageAnnotationBase { type: 'polygon'; points: [number, number][] }
export interface ImagePointAnnotation extends ImageAnnotationBase { type: 'point'; x: number; y: number }
/** An open line drawn by hand */
export interface ImageFreehandAnnotation extends ImageAnnotationBase { type: 'freehand'; points: [number, number][] }

/**
 * One annotation. Coordinates and sizes go from 0 to 1 over the image (`x` and `width` over its width, `y` and
 * `height` over its height), so they hold at any display size and for any resized copy of the image
 */
export type ImageAnnotation = ImageBoxAnnotation | ImagePolygonAnnotation | ImagePointAnnotation | ImageFreehandAnnotation
type WithoutId<T> = T extends ImageAnnotation ? Omit<T, 'id'> & { id?: string } : never
/** An annotation to add; without an `id` one is made up */
export type ImageAnnotationInput = WithoutId<ImageAnnotation>
export type ImageAnnotationType = ImageAnnotation['type']

/** A class annotations belong to */
export interface ImageAnnotationLabel {
  id: string
  /** Shown name (default: the id) */
  name?: string
  /** M3 color role or any CSS color (default: the next of a few roles) */
  color?: string
}

export interface ImageSize { width: number; height: number }

let seq = 0
export const annotationId = () => `a${Date.now().toString(36)}${(seq++).toString(36)}`

/** The same annotation with its coordinates in px of an image of `size` */
export function annotationToPixels<T extends ImageAnnotation>(a: T, size: ImageSize): T {
  return scaled(a, size.width, size.height)
}
/** The other way: px of an image of `size` to 0–1 */
export function annotationFromPixels<T extends ImageAnnotation>(a: T, size: ImageSize): T {
  return scaled(a, size.width ? 1 / size.width : 0, size.height ? 1 / size.height : 0)
}
function scaled<T extends ImageAnnotation>(a: T, sx: number, sy: number): T {
  if (a.type === 'box') return { ...a, x: a.x * sx, y: a.y * sy, width: a.width * sx, height: a.height * sy }
  if (a.type === 'point') return { ...a, x: a.x * sx, y: a.y * sy }
  return { ...a, points: a.points.map(([x, y]) => [x * sx, y * sy] as [number, number]) }
}

export const toPoints = (points: readonly (readonly [number, number])[]): Point2D[] => points.map(([x, y]) => ({ x, y }))

/** The upright rectangle around an annotation, in px of an image of `size` (a turned box needs the real proportions) */
export function annotationBounds(a: ImageAnnotation, size: ImageSize): TransformRect {
  const p = annotationToPixels(a, size)
  if (p.type === 'box') return boxBounds(p)
  if (p.type === 'point') return { x: p.x, y: p.y, width: 0, height: 0 }
  return pointsBounds(toPoints(p.points))
}

/** Its area in px², 0 for points and lines */
export function annotationArea(a: ImageAnnotation, size: ImageSize): number {
  const p = annotationToPixels(a, size)
  if (p.type === 'box') return p.width * p.height
  return p.type === 'polygon' ? polygonArea(toPoints(p.points)) : 0
}

/**
 * The annotation at a point (px of the image): pins and lines first, then the smallest shape, so one inside another
 * can be reached whatever their order. `tolerance` in the same px
 */
export function annotationAt(list: readonly ImageAnnotation[], at: Point2D, size: ImageSize, tolerance = 4): ImageAnnotation | null {
  let best: ImageAnnotation | null = null
  let rank = Infinity
  for (const a of list) {
    if (a.hidden) continue
    const p = annotationToPixels(a, size)
    let hit: boolean
    if (p.type === 'box') hit = pointInBox(at, p, tolerance)
    else if (p.type === 'point') hit = Math.hypot(p.x - at.x, p.y - at.y) <= tolerance * 3
    else {
      const pts = toPoints(p.points)
      hit = pathDistance(at, pts, p.type === 'polygon') <= tolerance || (p.type === 'polygon' && pointInPolygon(at, pts))
    }
    const r = annotationArea(a, size)
    // On a tie the later one, drawn on top
    if (hit && r <= rank) {
      best = a
      rank = r
    }
  }
  return best
}

// ── YOLO ──

const num = (v: number) => String(Math.round(v * 1e6) / 1e6)
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export interface YoloExportOptions {
  /** The classes, in the order of their numbers */
  labels: readonly ImageAnnotationLabel[]
  /** The image's size: only its proportions matter, for turned boxes */
  size: ImageSize
  /** `detect`: a box per line (`class cx cy w h`); `segment`: an outline per line (`class x1 y1 x2 y2 …`) */
  format?: 'detect' | 'segment'
}

/**
 * A YOLO label file (one line per annotation). Boxes and polygons only; those without a label of `labels` are left
 * out. A turned box goes as its bounds in `detect` and as its corners in `segment`
 */
export function annotationsToYolo(annotations: readonly ImageAnnotation[], o: YoloExportOptions): string {
  const lines: string[] = []
  for (const a of annotations) {
    const cls = o.labels.findIndex((l) => l.id === a.label)
    if (cls < 0 || (a.type !== 'box' && a.type !== 'polygon')) continue
    if (o.format === 'segment') {
      lines.push([cls, ...outline(a, o.size).flatMap((p) => [num(clamp01(p.x / o.size.width)), num(clamp01(p.y / o.size.height))])].join(' '))
      continue
    }
    const b = annotationBounds(a, o.size)
    const x1 = clamp01(b.x / o.size.width)
    const y1 = clamp01(b.y / o.size.height)
    const x2 = clamp01((b.x + b.width) / o.size.width)
    const y2 = clamp01((b.y + b.height) / o.size.height)
    lines.push([cls, num((x1 + x2) / 2), num((y1 + y2) / 2), num(x2 - x1), num(y2 - y1)].join(' '))
  }
  return lines.join('\n')
}

function outline(a: ImageBoxAnnotation | ImagePolygonAnnotation, size: ImageSize): Point2D[] {
  const p = annotationToPixels(a, size)
  return p.type === 'box' ? boxCorners(p) : toPoints(p.points)
}

/** Reads a YOLO label file, detection or segmentation lines; lines it can't read are skipped */
export function annotationsFromYolo(text: string, labels: readonly ImageAnnotationLabel[]): ImageAnnotation[] {
  const out: ImageAnnotation[] = []
  for (const line of text.split(/\r?\n/)) {
    const v = line.trim().split(/\s+/).map(Number)
    if (v.length < 5 || v.some((n) => !Number.isFinite(n))) continue
    const label = labels[v[0]!]?.id
    // Five numbers are a box; six, a box with the confidence a prediction adds
    if (v.length <= 6) {
      out.push({ id: annotationId(), type: 'box', label, x: v[1]! - v[3]! / 2, y: v[2]! - v[4]! / 2, width: v[3]!, height: v[4]! })
    } else {
      const points: [number, number][] = []
      for (let i = 1; i + 1 < v.length; i += 2) points.push([v[i]!, v[i + 1]!])
      out.push({ id: annotationId(), type: 'polygon', label, points })
    }
  }
  return out
}

// ── COCO ──

/** The parts of a COCO object detection file these functions read and write */
export interface CocoDataset {
  images: { id: number; file_name: string; width: number; height: number }[]
  categories: { id: number; name: string; supercategory?: string }[]
  annotations: {
    id: number
    image_id: number
    category_id: number
    /** x, y, width, height in px */
    bbox: [number, number, number, number]
    area?: number
    iscrowd?: 0 | 1
    /** Polygons as flat x, y lists in px; masks (RLE) are read as their `bbox` */
    segmentation?: number[][] | object
  }[]
}
export interface CocoImage { fileName: string; width: number; height: number; annotations: readonly ImageAnnotation[] }

/** A COCO file of one or more annotated images. Boxes and polygons only; those without a label are left out */
export function annotationsToCoco(images: readonly CocoImage[], labels: readonly ImageAnnotationLabel[]): CocoDataset {
  const out: CocoDataset = {
    images: images.map((im, i) => ({ id: i + 1, file_name: im.fileName, width: im.width, height: im.height })),
    categories: labels.map((l, i) => ({ id: i + 1, name: l.name ?? l.id })),
    annotations: [],
  }
  const r = (v: number) => Math.round(v * 100) / 100
  images.forEach((im, i) => {
    for (const a of im.annotations) {
      const cat = labels.findIndex((l) => l.id === a.label)
      if (cat < 0 || (a.type !== 'box' && a.type !== 'polygon')) continue
      const b = annotationBounds(a, im)
      out.annotations.push({
        id: out.annotations.length + 1,
        image_id: i + 1,
        category_id: cat + 1,
        bbox: [r(b.x), r(b.y), r(b.width), r(b.height)],
        area: r(annotationArea(a, im)),
        iscrowd: 0,
        segmentation: a.type === 'polygon' || a.rotation ? [outline(a, im).flatMap((p) => [r(p.x), r(p.y)])] : [],
      })
    }
  })
  return out
}

/**
 * One image's annotations out of a COCO file (the first image, without an `imageId`), with the file's categories as
 * labels (their ids as text). An object in several pieces gives a polygon per piece
 */
export function annotationsFromCoco(coco: CocoDataset, imageId?: number): { annotations: ImageAnnotation[]; labels: ImageAnnotationLabel[] } {
  const labels = coco.categories.map((c) => ({ id: String(c.id), name: c.name }))
  const image = imageId === undefined ? coco.images[0] : coco.images.find((im) => im.id === imageId)
  const annotations: ImageAnnotation[] = []
  if (!image) return { annotations, labels }
  for (const a of coco.annotations) {
    if (a.image_id !== image.id) continue
    const label = String(a.category_id)
    const pieces = Array.isArray(a.segmentation) ? (a.segmentation as number[][]).filter((p) => p.length >= 6) : []
    for (const flat of pieces) {
      const points: [number, number][] = []
      for (let i = 0; i + 1 < flat.length; i += 2) points.push([flat[i]!, flat[i + 1]!])
      annotations.push(annotationFromPixels<ImageAnnotation>({ id: annotationId(), type: 'polygon', label, points }, image))
    }
    if (!pieces.length) {
      const [x, y, width, height] = a.bbox
      annotations.push(annotationFromPixels<ImageAnnotation>({ id: annotationId(), type: 'box', label, x, y, width, height }, image))
    }
  }
  return { annotations, labels }
}

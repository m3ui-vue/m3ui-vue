import { describe, expect, it } from 'vitest'
import {
  annotationArea, annotationAt, annotationBounds, annotationFromPixels, annotationsFromCoco, annotationsFromYolo, annotationsToCoco,
  annotationsToYolo, annotationToPixels, type CocoDataset, type ImageAnnotation,
} from '../composables/imageAnnotations'

const size = { width: 400, height: 200 }
const labels = [{ id: 'cat', name: 'Cat' }, { id: 'dog' }]
const box: ImageAnnotation = { id: 'b', type: 'box', label: 'dog', x: 0.25, y: 0.5, width: 0.5, height: 0.25 }
const tri: ImageAnnotation = { id: 't', type: 'polygon', label: 'cat', points: [[0, 0], [0.5, 0], [0, 1]] }
const pin: ImageAnnotation = { id: 'p', type: 'point', x: 0.5, y: 0.5 }

describe('pixels', () => {
  it('goes to pixels and back', () => {
    expect(annotationToPixels(box, size)).toMatchObject({ x: 100, y: 100, width: 200, height: 50, label: 'dog' })
    for (const a of [box, tri, pin]) expect(annotationFromPixels(annotationToPixels(a, size), size)).toEqual(a)
    expect(annotationFromPixels(pin, { width: 0, height: 0 })).toMatchObject({ x: 0, y: 0 })
  })
  it('turns boxes in the real proportions', () => {
    expect(annotationBounds({ ...box, rotation: 90 }, size)).toEqual({ x: 175, y: 25, width: 50, height: 200 })
    expect(annotationArea(box, size)).toBe(10000)
    expect(annotationArea(tri, size)).toBe(20000)
    expect(annotationBounds(tri, size)).toEqual({ x: 0, y: 0, width: 200, height: 200 })
  })
})

describe('annotationAt', () => {
  const small: ImageAnnotation = { ...box, id: 's', x: 0.4, y: 0.55, width: 0.1, height: 0.1 }
  it('finds the smallest shape whatever the order, pins before shapes', () => {
    expect(annotationAt([small, box], { x: 170, y: 115 }, size)?.id).toBe('s')
    expect(annotationAt([box, small], { x: 120, y: 115 }, size)?.id).toBe('b')
    expect(annotationAt([pin, box], { x: 203, y: 103 }, size)?.id).toBe('p')
    expect(annotationAt([box], { x: 5, y: 5 }, size)).toBeNull()
    expect(annotationAt([{ ...box, hidden: true }], { x: 120, y: 115 }, size)).toBeNull()
    expect(annotationAt([tri], { x: 150, y: 150 }, size)).toBeNull()
    expect(annotationAt([], { x: 0, y: 0 }, size)).toBeNull()
  })
})

describe('YOLO', () => {
  it('writes and reads boxes', () => {
    const text = annotationsToYolo([box, tri, pin, { ...box, label: 'bird' }], { labels, size })
    expect(text).toBe('1 0.5 0.625 0.5 0.25\n0 0.25 0.5 0.5 1')
    const back = annotationsFromYolo(text + '\n\nnonsense\n', labels)
    expect(back).toHaveLength(2)
    expect(back[0]).toMatchObject({ type: 'box', label: 'dog', x: 0.25, y: 0.5, width: 0.5, height: 0.25 })
  })
  it('writes and reads outlines', () => {
    const text = annotationsToYolo([tri, box], { labels, size, format: 'segment' })
    expect(text.split('\n')).toEqual(['0 0 0 0.5 0 0 1', '1 0.25 0.5 0.75 0.5 0.75 0.75 0.25 0.75'])
    expect(annotationsFromYolo(text, labels)[0]).toMatchObject({ type: 'polygon', label: 'cat', points: [[0, 0], [0.5, 0], [0, 1]] })
  })
})

describe('COCO', () => {
  it('goes there and back', () => {
    const coco = annotationsToCoco([{ fileName: 'a.jpg', ...size, annotations: [box, tri, pin] }], labels)
    expect(coco.categories).toEqual([{ id: 1, name: 'Cat' }, { id: 2, name: 'dog' }])
    expect(coco.annotations).toHaveLength(2)
    expect(coco.annotations[0]).toMatchObject({ image_id: 1, category_id: 2, bbox: [100, 100, 200, 50], area: 10000, segmentation: [] })
    expect(coco.annotations[1]!.segmentation).toEqual([[0, 0, 200, 0, 0, 200]])
    const back = annotationsFromCoco(coco)
    expect(back.labels[0]).toEqual({ id: '1', name: 'Cat' })
    expect(back.annotations.map((a) => a.type)).toEqual(['box', 'polygon'])
    expect(back.annotations[1]).toMatchObject({ label: '1', points: [[0, 0], [0.5, 0], [0, 1]] })
  })
  it('reads masks as boxes and unknown images as nothing', () => {
    const coco: CocoDataset = {
      images: [{ id: 7, file_name: 'x', width: 100, height: 100 }], categories: [],
      annotations: [{ id: 1, image_id: 7, category_id: 3, bbox: [10, 20, 30, 40], segmentation: { counts: 'x', size: [100, 100] } }],
    }
    expect(annotationsFromCoco(coco, 7).annotations[0]).toMatchObject({ type: 'box', x: 0.1, y: 0.2, width: 0.3, height: 0.4 })
    expect(annotationsFromCoco(coco, 8).annotations).toEqual([])
  })
})

import { computed, inject, toValue, type ComputedRef, type InjectionKey, type MaybeRefOrGetter, type Ref } from 'vue'
import type { M3Locale } from './useLocale'
import type { FloorArea, FloorDecor, FloorDecorKind, FloorMeasure, FloorMerge, FloorPick, FloorStatus, FloorTable, FloorWall } from '../components/MFloorPlan.vue'

export type FloorTool = 'select' | 'wall' | 'area' | 'polygon'
export type FloorItemKind = 'table' | 'area' | 'wall' | 'decor'

/**
 * An MFloorPlan's state and actions. MFloorPlanToolbar and MFloorPlanInspector are built on it, and so can controls
 * of your own: inside the plan's slots with `useFloorPlan()`, or anywhere from its template ref (`plan.context`).
 * Every edit made through it is a step of the plan's undo history.
 */
export interface FloorPlanContext {
  tables: Ref<FloorTable[]>
  areas: Ref<FloorArea[]>
  walls: Ref<FloorWall[]>
  decor: Ref<FloorDecor[]>
  merges: Ref<FloorMerge[]>
  selection: Ref<(string | number)[]>
  picked: Ref<FloorPick>
  tool: Ref<FloorTool>
  editable: ComputedRef<boolean>
  /** A wall (tool `wall`) or a zone of any shape (tool `polygon`) is being drawn: finish it (also double-click / Enter) or cancel it (Escape) */
  drawingWall: ComputedRef<boolean>
  finishWall(): void
  cancelWall(): void
  /** A table's size in plan units (its own, or the default for its shape and seats) */
  tableSize(table: FloorTable): { w: number; h: number }
  /** The plan's real lengths (`measure`), if it has them */
  measure: ComputedRef<FloorMeasure | undefined>
  /** The decor kinds: built-in ones merged with `decorKinds` */
  kinds: ComputedRef<Record<string, FloorDecorKind>>
  statuses: ComputedRef<Record<string, FloorStatus>>
  /** The plan's size in plan units */
  size: ComputedRef<{ width: number; height: number }>
  canUndo: ComputedRef<boolean>
  canRedo: ComputedRef<boolean>
  undo(): void
  redo(): void
  /** Adds a table (at the plan's middle unless placed; numbered after the highest numbered one) and selects it */
  addTable(table?: Partial<FloorTable>): FloorTable
  /** Adds a decor item of a kind and picks it */
  addDecor(kind: string, item?: Partial<FloorDecor>): FloorDecor
  /** Changes one item (consecutive changes to the same item within a moment are one undo step) */
  update(kind: 'table', id: string | number, patch: Partial<FloorTable>): void
  update(kind: 'area', id: string | number, patch: Partial<FloorArea>): void
  update(kind: 'wall', id: string | number, patch: Partial<FloorWall>): void
  update(kind: 'decor', id: string | number, patch: Partial<FloorDecor>): void
  /** Removes what's picked (a wall's picked corner, or the whole item), or else the selected tables */
  removeSelected(): void
  removeTables(ids: (string | number)[]): void
  /** Copies the selected tables, or the picked zone or decor */
  duplicate(): void
  merge(ids?: (string | number)[], label?: string): FloorMerge | null
  split(idOrTable: string | number): void
  /** Lines the selected tables up by an edge or their centers (locked ones stay put); `ids` defaults to the selection */
  align(edge: FloorAlign, ids?: (string | number)[]): void
  /** Spaces three or more selected tables evenly along an axis, the outermost ones staying put */
  distribute(axis: 'x' | 'y', ids?: (string | number)[]): void
  /** Tables emphasized, the rest dimmed (`v-model:highlight`); null or empty: none */
  highlight: Ref<(string | number)[] | null>
  /** Counts for a legend or a summary: tables and seats per status, seats taken (`activeSeats`) */
  stats: ComputedRef<FloorPlanStats>
  /** The zoom level (1: the whole plan), and whether the plan zooms at all (`zoomable`) */
  zoom: ComputedRef<number>
  zoomable: ComputedRef<boolean>
  canZoomIn: ComputedRef<boolean>
  canZoomOut: ComputedRef<boolean>
  /** Zoomed in, or drawn bigger than its box (`minScale`): "whole plan" has something to do */
  canFit: ComputedRef<boolean>
  /** The zoom buttons' actions, on a spring: in / out about the middle, back to the whole plan */
  zoomIn(): void
  zoomOut(): void
  fitView(): void
  /** v-model:fullscreen's value (false when unbound) */
  fullscreen: ComputedRef<boolean>
  /** Flips v-model:fullscreen: your app decides what grows (useFullscreen) */
  toggleFullscreen(): void
}

/** An edge or center line `align` lines tables up by: left / center / right edges, or top / middle / bottom */
export type FloorAlign = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** What a plan holds, for a legend or a summary */
export interface FloorPlanStats {
  tables: number
  /** Seats of every table */
  seats: number
  /** Seats marked taken (`activeSeats`) */
  taken: number
  /**
   * Per status key: how many tables, their seats and ids (every status, 0 when none has it). A table without a
   * status counts as the status that looks plain (color `surface`, like the default `free`)
   */
  byStatus: Record<string, { tables: number; seats: number; ids: (string | number)[] }>
}

export const FLOOR_PLAN_KEY: InjectionKey<FloorPlanContext> = Symbol('m3-floor-plan')

/** The enclosing MFloorPlan's state and actions (inside its slots) */
export function useFloorPlan(): FloorPlanContext {
  const ctx = inject(FLOOR_PLAN_KEY, null)
  if (!ctx) throw new Error('useFloorPlan() must be called inside <MFloorPlan> (or pass the plan to your component)')
  return ctx
}

/** A plan as controls of yours take it: its template ref (or that ref's value), its `context`, or nothing */
export type FloorPlanTarget = { context: FloorPlanContext } | FloorPlanContext | null | undefined

/**
 * The context of a plan, for controls of your own wherever they are: the plan given (its template ref, or its
 * `context`), else the enclosing one (inside its slots), else null until there is one. What MFloorPlanToolbar,
 * MFloorPlanInspector and MFloorPlanLegend use for their `plan` prop. Call it in `setup`.
 */
export function useFloorPlanContext(plan?: MaybeRefOrGetter<FloorPlanTarget>): ComputedRef<FloorPlanContext | null> {
  const injected = inject(FLOOR_PLAN_KEY, null)
  return computed(() => {
    const p = toValue(plan)
    if (p && 'context' in p) return p.context
    return (p as FloorPlanContext | null | undefined) ?? injected
  })
}

const BUILTIN_NAMES: Record<string, keyof M3Locale> = {
  door: 'floorDecorDoor', window: 'floorDecorWindow', plant: 'floorDecorPlant', column: 'floorDecorColumn', restroom: 'floorDecorRestroom',
  kitchen: 'floorDecorKitchen', register: 'floorDecorRegister', stairs: 'floorDecorStairs', label: 'floorDecorLabel',
}
const BUILTIN_LABELS = new Set(['Door', 'Window', 'Plant', 'Column', 'Restroom', 'Kitchen', 'Register', 'Stairs', 'Label'])
/** A decor kind's name: a built-in one in the app's language (unless renamed), else its label or key */
export function floorDecorName(kind: string, kinds: Record<string, FloorDecorKind>, locale: M3Locale): string {
  const k = kinds[kind]
  if (BUILTIN_NAMES[kind] && (!k?.label || BUILTIN_LABELS.has(k.label))) return locale[BUILTIN_NAMES[kind]!] as string
  return k?.label ?? kind
}

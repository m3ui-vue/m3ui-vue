<script lang="ts">
/** A table on the plan, in plan units (not pixels) */
export interface FloorTable {
  id: string | number
  label: string
  x: number
  y: number
  shape?: 'round' | 'square' | 'rect'
  seats?: number
  /** Size in plan units (default: from the shape and the seats) */
  width?: number
  height?: number
  /** Degrees */
  rotation?: number
  /** A key of `statuses` */
  status?: string
  /** A small badge: minutes seated, the total, a count… */
  badge?: string | number
  /** Seats taken (numbered from 1, clockwise from the top-left), drawn in the status color */
  activeSeats?: number[]
  /** While editing it can't be moved, resized, turned or deleted (a fixed bar, the kitchen); it can still be picked */
  locked?: boolean
  data?: Record<string, unknown>
}
/** Tables joined together (drawn as one group) */
export interface FloorMerge {
  id: string | number
  tables: (string | number)[]
  label?: string
}
/** A zone of the room (terrace, main hall, VIP): a rectangle behind the tables */
export interface FloorArea {
  id: string | number
  label?: string
  x: number
  y: number
  width: number
  height: number
  /** An M3 color role or any CSS color */
  color?: string
  /**
   * A zone of any shape (an L-shaped room): its corners. x / y / width / height are then the box around them, kept up
   * to date. Double-click a rectangular zone's edge to give it corners
   */
  points?: [number, number][]
  /** While editing it can't be moved, resized, turned or deleted (a fixed bar, the kitchen); it can still be picked */
  locked?: boolean
}
/** A wall: a line through its points */
export interface FloorWall {
  id: string | number
  points: [number, number][]
  thickness?: number
  /** While editing it can't be moved, resized, turned or deleted (a fixed bar, the kitchen); it can still be picked */
  locked?: boolean
}
/** Something on the plan that isn't a table: a door, a window, a plant, a column, the register, a text label… */
export interface FloorDecor {
  id: string | number
  /** A built-in kind, or one of yours from `decorKinds` */
  kind: FloorDecorBuiltin | (string & {})
  x: number
  y: number
  width?: number
  height?: number
  rotation?: number
  /** Mirrored across its length: a door hinged on the other side */
  flip?: boolean
  /** The text of a label (or a caption under the others) */
  label?: string
  /** While editing it can't be moved, resized, turned or deleted (a fixed bar, the kitchen); it can still be picked */
  locked?: boolean
}
export type FloorDecorBuiltin = 'door' | 'window' | 'plant' | 'column' | 'restroom' | 'kitchen' | 'register' | 'stairs' | 'label'
/** How a decor kind looks: its default size, an icon, a shape and fill; yours or a built-in one restyled */
export interface FloorDecorKind {
  /** Name, for the accessible label */
  label?: string
  icon?: string
  width: number
  height: number
  /**
   * `box` a rounded rectangle, `round` a circle, `bar` a thin slab, `door` an opening with its leaf and swing (as on an
   * architect's plan), `window` a framed pane, `text` the item's label only. A door or window cuts the wall it sits on
   */
  shape?: 'box' | 'round' | 'bar' | 'door' | 'window' | 'text'
  /** Fill: an M3 color role (`surface`, `primary`…) or any CSS color */
  color?: string
}
/** Real lengths for the plan: `per` plan units make one `unit` (100 and 'm': a plan unit is a centimeter) */
export interface FloorMeasure {
  unit: string
  per: number
  /** Decimals shown (default 2) */
  decimals?: number
  /** Step of MFloorPlanInspector's size fields, in `unit` (default: the smallest the decimals show, 0.01 for 2) */
  step?: number
}
/** What's picked on the plan besides tables: a zone, a wall (and one of its corners, as a zone of any shape) or a decor item */
export type FloorPick = { kind: 'area' | 'wall' | 'decor'; id: string | number; vertex?: number } | null
/** How a status looks: an M3 color role ('primary', 'tertiary', 'error'…) or any CSS color, an icon, a name */
export interface FloorStatus {
  label: string
  color: string
  icon?: string
}
/** What Ctrl+C took, in plan units (shared by every plan on the page, so it pastes from one plan into another) */
let floorClipboard: { tables: FloorTable[]; decor: FloorDecor[]; areas: FloorArea[] } | null = null
</script>

<script setup lang="ts">
/**
 * A floor plan of tables: to arrange them (`editable`: drag one or several, snapped to a grid, arrows nudge) and to
 * run service (each table colored by its status, with a badge, a click to open it). Merged tables are drawn as one
 * group. Positions are plan units scaled to the component's width, so the same plan fits a phone and a wall screen
 * (`minScale` keeps it from getting too small to read: it pans instead). On a touch screen every table, seat button
 * and handle takes a touch at least 48px wide.
 * Not an M3 spec component.
 *
 * Editing: drag tables (Shift-click picks several), zones (resize by any corner), walls (drag a corner once picked;
 * double-click a wall for a new corner) and decor (resize by its corner); rotate the picked table or decor by the handle
 * above it (15° steps, Shift for free). Arrows nudge, Delete removes what's picked (a wall's picked corner, or the
 * selected tables), Ctrl+D duplicates, Ctrl+Z / Ctrl+Shift+Z undo and redo. `v-model:picked` says which zone, wall or
 * decor is picked, for an inspector of your own. The floor drags like a canvas (`floorDrag`, as MFlow): a drag on empty
 * floor pans the view, Shift + drag (Ctrl / ⌘ to toggle) or a finger held still then dragged selects with a rectangle.
 *
 * A zone that isn't picked is floor too (a click picks it, a drag pans or selects), so zones covering the room leave
 * it workable; once picked it drags and resizes.
 *
 * The zoom buttons, "whole plan", `centerOn` and `focusTable` move the view on a spring (the app's motion scheme;
 * at once with reduced motion); the wheel, a pinch and `v-model:zoom` follow at once. Shapes (tables' corners, zones,
 * chairs) scale with the plan; rings, handles and badges keep their size on screen.
 *
 * Keys (with the plan focused): + / − / 0 zoom in, out, to the whole plan; a double-click on the floor zooms in
 * (Shift: out); Space + drag pans from anywhere. Editing: V / W / Z / P pick the select, wall, zone and any-shape zone
 * tools; Alt while dragging or resizing leaves the grid; arrows nudge (Shift: 5 steps), R turns, Delete removes,
 * Ctrl+A / C / V / D / Z / Shift+Z select all, copy, paste, duplicate, undo and redo; Escape lets go.
 *
 * @slot table The inside of a table: `{ table, status, selected }`
 * @slot merge-label The text of a merge's label: `{ merge, tables }`. The plan places it (`mergeLabelPlacement`) and
 *   draws the pill in the merge's colors
 * @slot merge-actions A merge's actions (rename, change tables, split…): `{ merge, tables, close }`. They show in a
 *   floating toolbar beside its label while it's hovered or focused, or after a tap on it (touch); hidden while a table
 *   is dragged
 * @slot merge Anything of yours on a merge (kept for compatibility: prefer `#merge-label` / `#merge-actions`): `{ merge,
 *   tables }`, in a box the size of the merge's outline, drawn over the tables
 * @slot zoom-controls Controls of your own in place of the zoom pill (bottom right): `{ zoom, canZoomIn, canZoomOut,
 *   canFit, zoomIn, zoomOut, fitView, fullscreen, toggleFullscreen }`
 * @event table-click A table was clicked or opened with Enter (not after a drag)
 * @event move Tables moved by a drag or the arrows, with their new positions (`{ id, x, y }[]`), to save them
 */
import { haptic } from '../composables/haptics'
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { useLocale, formatMessage } from '../composables/useLocale'
import { FLOOR_PLAN_KEY, type FloorAlign, type FloorItemKind, type FloorPlanContext, type FloorPlanStats, type FloorTool } from '../composables/useFloorPlan'
import MIcon from './MIcon.vue'
import MContextualToolbar from './MContextualToolbar.vue'
import MIconButton from './MIconButton.vue'
import { vTooltip } from '../directives/vTooltip'
import { clampViewport, zoomAround } from '../composables/_useZoomPan'
import { TOUCH_TARGET } from '../composables/_touchTarget'
import { edgeSpeed, marqueeHits, marqueeOp, rectFromPoints, resolveSelection } from '../composables/_useMarquee'
import { shouldReduceMotion } from '../composables/motion'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'

const props = withDefaults(defineProps<{
  /** The plan's size in plan units */
  width?: number
  height?: number
  /** Status keys to their look. Defaults to `free`, `occupied`, `bill` and `reserved`, labeled from the locale */
  statuses?: Record<string, FloorStatus>
  /** Drag tables around; otherwise a click opens one */
  editable?: boolean
  /** Grid step in plan units (0: no snapping) */
  grid?: number
  /** Draw the grid: while editing (`true`, default), also outside editing (`'always'`: the room on its tiles), or never */
  showGrid?: boolean | 'always'
  /**
   * Where a table's middle snaps: `point` a grid point (default), `cell` the middle of a grid square, so tables sit in
   * the squares between the points while walls, zones and decor snap to the points (a plan of cells)
   */
  tableSnap?: 'point' | 'cell'
  /**
   * Snapping steps per grid square for walls, zones and decor: 2 puts them on the points and halfway between them
   * (tables keep to the grid). Drawn as smaller dots
   */
  subgrid?: number
  /** Draw chairs from `seats` */
  chairs?: boolean
  /**
   * Real lengths: while editing, the picked wall's or zone's sides, the wall being drawn, and the picked table's or
   * decor's size are labeled in your unit (the inspector's sizes too)
   */
  measure?: FloorMeasure
  /** Number the chairs (1 from the top-left, clockwise); in service a click on one emits `seat-click` */
  seatNumbers?: boolean
  /** Decor kinds of yours, or the built-in ones restyled (merged over them by name) */
  decorKinds?: Record<string, FloorDecorKind>
  /** What the turning handle turns: everything (`true`), nothing, or only these kinds (`['decor']` when your app keeps no tables' angles) */
  rotatable?: boolean | ('table' | 'decor')[]
  /**
   * Tables placed by cell: their `x` / `y` are a column and a row (whole numbers from 0), each cell this many plan
   * units wide. A table's middle sits in the middle of its cell and steps a cell at a time, and every table you get
   * back (`update:tables`, `move`, events, slots) is in columns and rows. Zones, walls and decor stay in plan units
   */
  cellSize?: number
  /**
   * Zoom and pan: Ctrl + wheel or a pinch zooms (from the plan's own size up to `maxZoom`), the wheel, two fingers,
   * a middle-button drag or (outside editing, or with a finger) a drag on empty floor pans, with + / − / fit buttons
   */
  zoomable?: boolean
  maxZoom?: number
  /**
   * What a drag on empty floor does while editing with the select tool. `pan` (default), as a canvas and as MFlow: a
   * drag pans the view (zoomed in, or drawn at `minScale`; with the whole plan in view there is nothing to pan, see
   * `fitDragSelect`), Shift + drag selects with a rectangle (adding; Ctrl / ⌘ toggles), and a finger held still for
   * a moment then dragged selects with a rectangle too. `select` (before 2.2.0): a mouse drag on the floor selects with a rectangle, a finger pans. A click or tap on
   * the floor deselects
   */
  floorDrag?: 'select' | 'pan'
  /**
   * With `floorDrag` `pan` and the whole plan in view (nothing to pan), a plain mouse drag on the floor selects with a
   * rectangle, as `select` does, instead of doing nothing. Zoomed in, it pans again
   */
  fitDragSelect?: boolean
  /**
   * The smallest scale the plan is drawn at, in px per plan unit (0.6 suits a phone). When fitting the plan to the
   * component's width would draw it smaller, it is drawn at this scale instead and the view pans: a drag on empty floor
   * (outside editing, or with a finger), the wheel or a middle-button drag, as when zoomed in; the component is then as
   * tall as the plan at this scale (a height of yours wins), and a table focused or reached with the arrows comes into
   * view. It's the scale the plan starts at, not a floor: with `zoomable` the user can still zoom out to the whole plan
   * (the zoom goes below 1), and Fit (the zoom toolbar's button, the 0 key) shows it whole. Default: none, the plan
   * always fits the width
   */
  minScale?: number
  /**
   * How the plan's scale comes from the component's box. `'width'` (default): from the box's width, and the box takes
   * the plan's proportions (its height follows). `'contain'`: the box keeps its own size (the width it's given and the
   * height of your CSS or `viewHeight`) and the whole plan fits inside it, in width and height. `'none'`: scale 1.
   * The scale is then held between `minScale` and `maxScale`; the user's zoom multiplies it
   */
  fit?: 'width' | 'contain' | 'none'
  /**
   * The largest scale the fit may give, in px per plan unit: past it the plan is drawn at `maxScale`, placed by
   * `align`, with floor around it, while the box keeps all its room. Default: none
   */
  maxScale?: number
  /**
   * The box's height when your CSS doesn't give one: px, any CSS length, or `'auto'` (the plan's height at the scale
   * it ends up with). With `fit="contain"` or `"none"` and no height anywhere, it's `'auto'`
   */
  viewHeight?: number | string
  /** Where the plan sits in the box when there's room around it: in the middle (default), or at the start corner */
  align?: 'center' | 'start'
  /**
   * Where a merge's label goes: on its outline's top edge (`'border'`, default), above the outline (`'outside'`, below
   * it when there's no room above) or inside its top corner (`'inside'`). It stays in sight while any of the merge does
   */
  mergeLabelPlacement?: 'border' | 'outside' | 'inside'
  /** The zoom buttons, when zoomable */
  zoomControls?: boolean
  /** An image under everything (a scanned floor plan to trace over), placed in plan units (default: the whole plan) */
  backgroundImage?: string
  backgroundBox?: { x: number; y: number; width: number; height: number }
  /** Its opacity */
  backgroundOpacity?: number
  /** Which point of a table `x` / `y` name: its middle (default) or its top-left corner (unturned), as your data keeps it */
  tableOrigin?: 'center' | 'corner'
  /**
   * Tables that overlap while editing: `warn` outlines them (default), `prevent` also undoes a move or a resize that
   * would make one overlap another, `allow` says nothing
   */
  overlap?: 'allow' | 'warn' | 'prevent'
  /**
   * How a resize handle steps (tables and decor): `grid` whole grid squares, `subgrid` the snapping step of walls
   * and zones (`subgrid`), `free` not at all. The change steps, not the size: a table drawn a little smaller than its
   * square keeps that margin and grows by whole squares
   */
  resizeSnap?: 'grid' | 'subgrid' | 'free'
  /** The handle that resizes the selected table (off when your tables keep one size) */
  resizable?: boolean
  /** Dragging (or nudging) a merged table moves its whole merge with it */
  dragMerged?: boolean
  /**
   * What a click on a table selects outside editing: nothing, one, or several (toggling; to merge them). While
   * editing, `multiple` keeps clicks toggling tables in and out of the selection, and a drag moves the table pressed
   * on its own (to bring the ones being merged together)
   */
  selectable?: 'none' | 'single' | 'multiple'
  /**
   * In service, a table carried onto another one emits `transfer` (to move its party, its bill): a mouse drags it, a
   * finger holds it down first. The table itself doesn't move
   */
  transferable?: boolean
  /** Whether a table's party may go to another table: `true`, or `false` / a reason (`transfer-refused` carries it) */
  canTransfer?: (from: FloorTable, to: FloorTable) => boolean | string
  /** Whether these tables may be merged: `true`, or `false` / a reason to refuse (shown by `merge-refused`) */
  canMerge?: (ids: (string | number)[]) => boolean | string
  /**
   * While a table is dragged, guide lines show where its edges or middle line up with another table's, and it snaps
   * to them (not with `cellSize`)
   */
  guides?: boolean
  /** Accessible name */
  label?: string
}>(), {
  width: 1000,
  height: 600,
  editable: false,
  grid: 10,
  showGrid: true,
  tableSnap: 'point',
  subgrid: 1,
  chairs: true,
  selectable: 'none',
  dragMerged: false,
  rotatable: true,
  resizable: true,
  resizeSnap: 'free',
  overlap: 'warn',
  tableOrigin: 'center',
  zoomable: false,
  maxZoom: 4,
  floorDrag: 'pan',
  fitDragSelect: false,
  zoomControls: true,
  fit: 'width',
  align: 'center',
  mergeLabelPlacement: 'border',
  backgroundOpacity: 0.5,
  guides: false,
})
/** The tables as you keep them: plan units, or cells (`cellSize`), by their middle or corner (`tableOrigin`) */
const outerTables = defineModel<FloorTable[]>('tables', { default: () => [] })
// Inside, a table's x / y are always its middle in plan units; these convert at the edge
/**
 * With `cellSize`, how far a table's middle sits from its cell's top-left corner along one axis: the middle of the
 * cell for a table no bigger than it, else half its own size (a 2-cell table covers its cell and the next one)
 */
const cellReach = (size: number) => Math.max(size, props.cellSize!) / 2
function toInner(t: FloorTable): FloorTable {
  const c = props.cellSize
  if (c) {
    const s = sizeOf(t)
    return { ...t, x: t.x * c + cellReach(s.w), y: t.y * c + cellReach(s.h) }
  }
  if (props.tableOrigin !== 'corner') return t
  const s = sizeOf(t)
  return { ...t, x: t.x + s.w / 2, y: t.y + s.h / 2 }
}
function toOuterXY(t: FloorTable, x: number, y: number) {
  const c = props.cellSize
  if (c) {
    const s = sizeOf(t)
    const cell = (v: number, span: number, size: number) => Math.min(Math.max(Math.round((v - cellReach(span)) / c), 0), Math.max(0, Math.floor(size / c) - 1))
    return { x: cell(x, s.w, props.width), y: cell(y, s.h, props.height) }
  }
  if (props.tableOrigin !== 'corner') return { x, y }
  const s = sizeOf(t)
  return { x: x - s.w / 2, y: y - s.h / 2 }
}
const toOuter = (t: FloorTable): FloorTable => ({ ...t, ...toOuterXY(t, t.x, t.y) })
const passThrough = () => !props.cellSize && props.tableOrigin !== 'corner'
const tables = computed<FloorTable[]>({
  get: () => (passThrough() ? outerTables.value : outerTables.value.map(toInner)),
  set: (list) => (outerTables.value = passThrough() ? list : list.map(toOuter)),
})
/** A table as you keep it, by id (what events and slots hand back) */
const outerById = computed(() => new Map(outerTables.value.map((t) => [t.id, t])))
const outerOf = (t: FloorTable) => outerById.value.get(t.id) ?? toOuter(t)
const merges = defineModel<FloorMerge[]>('merges', { default: () => [] })
const selection = defineModel<(string | number)[]>('selection', { default: () => [] })
const areas = defineModel<FloorArea[]>('areas', { default: () => [] })
const walls = defineModel<FloorWall[]>('walls', { default: () => [] })
const decor = defineModel<FloorDecor[]>('decor', { default: () => [] })
/**
 * While editing: `select` moves things, `wall` draws a wall (click each corner, double-click or Enter to end), `area`
 * drags out a rectangular zone, `polygon` draws a zone of any shape corner by corner (click the first corner, double-click
 * or Enter to close it)
 */
const tool = defineModel<'select' | 'wall' | 'area' | 'polygon'>('tool', { default: 'select' })
/** While editing: the zone, wall (and corner) or decor item picked, for an inspector of your own */
const picked = defineModel<FloorPick>('picked', { default: null })
/**
 * Tables to emphasize (a search, a waiter's section, a status picked in MFloorPlanLegend): the rest are dimmed. Null
 * or empty: none
 */
const highlight = defineModel<(string | number)[] | null>('highlight', { default: null })
// ── History: every edit the plan makes is a step Ctrl+Z takes back ──
type Snap = { tables: FloorTable[]; areas: FloorArea[]; walls: FloorWall[]; decor: FloorDecor[]; merges: FloorMerge[] }
const past = shallowRef<Snap[]>([])
const future = shallowRef<Snap[]>([])
const snap0 = (): Snap => ({ tables: tables.value, areas: areas.value, walls: walls.value, decor: decor.value, merges: merges.value })
/** Called before an edit: what it changes can be undone */
function record() {
  past.value = [...past.value, snap0()].slice(-100)
  future.value = []
}
function restore(sn: Snap) {
  const now = snap0()
  if (sn.tables !== now.tables) tables.value = sn.tables
  if (sn.areas !== now.areas) areas.value = sn.areas
  if (sn.walls !== now.walls) walls.value = sn.walls
  if (sn.decor !== now.decor) decor.value = sn.decor
  if (sn.merges !== now.merges) merges.value = sn.merges
}
function undo() {
  // While drawing, the last corner placed goes (the first one, the whole drawing)
  if (drawing.value) {
    const pts = distinct(drawing.value)
    drawing.value = pts.length > 1 ? pts.slice(0, -1) : null
    if (!drawing.value) hover.value = null
    return
  }
  const sn = past.value[past.value.length - 1]
  if (!sn) return
  future.value = [snap0(), ...future.value]
  past.value = past.value.slice(0, -1)
  restore(sn)
}
function redo() {
  const sn = future.value[0]
  if (!sn) return
  past.value = [...past.value, snap0()]
  future.value = future.value.slice(1)
  restore(sn)
}
const emit = defineEmits<{
  merge: [merge: FloorMerge]
  split: [merge: FloorMerge]
  'merge-refused': [ids: (string | number)[], reason: string]
  transfer: [from: FloorTable, to: FloorTable]
  'seat-click': [table: FloorTable, seat: number, event: MouseEvent]
  'transfer-refused': [from: FloorTable, to: FloorTable, reason: string]
  'table-click': [table: FloorTable, event: MouseEvent | KeyboardEvent]
  /**
   * A right click on a table, or (outside editing, without `transferable`) a finger held on it: for a menu of quick
   * actions. The browser's own menu stays closed while you listen
   */
  'table-contextmenu': [table: FloorTable, event: MouseEvent]
  move: [moved: { id: string | number; x: number; y: number }[]]
}>()
const locale = useLocale()
const statuses = computed<Record<string, FloorStatus>>(() => props.statuses ?? {
  free: { label: locale.floorFree, color: 'surface' },
  occupied: { label: locale.floorOccupied, color: 'primary', icon: 'restaurant' },
  bill: { label: locale.floorBillRequested, color: 'tertiary', icon: 'receipt_long' },
  reserved: { label: locale.floorReserved, color: 'secondary', icon: 'event' },
})

const root = ref<HTMLElement>()
/** A finger: bigger handles */
const coarse = ref(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)
/** Px per plan unit that fits the plan to the component's width */
const fitScale = ref(1)
/** The component's own size, px (its client box) */
const viewBox = ref({ w: 0, h: 0 })
/**
 * `fit="contain"` / `"none"` with no height from anywhere: the box collapsed (everything inside is absolute), so it
 * takes the plan's height (as `viewHeight="auto"`)
 */
const collapsed = ref(false)
/** The box takes the plan's height at its final scale */
const autoHeight = computed(() => props.viewHeight === 'auto' || (props.fit !== 'width' && props.viewHeight == null && collapsed.value))
/** Px per plan unit the fit asks for, before `minScale` / `maxScale` */
const fitTarget = computed(() => {
  if (props.fit === 'none') return 1
  if (props.fit === 'contain' && viewBox.value.h && !autoHeight.value) return Math.min(fitScale.value, viewBox.value.h / props.height)
  return fitScale.value
})
/** Px per plan unit at zoom 1: the fit, held between `minScale` and `maxScale` */
const base = computed(() => {
  let b = fitTarget.value
  if (props.maxScale) b = Math.min(b, props.maxScale)
  if (props.minScale) b = Math.max(b, props.minScale)
  return b
})
/**
 * The zoom that shows the whole plan. `minScale` is the scale the plan starts at (readable on a phone), not a floor:
 * when it draws the plan bigger than the box, the user can zoom out below 1, down to this, and Fit goes here
 */
const fitZoom = computed(() => {
  if (!props.zoomable || !props.minScale) return 1
  const fit = props.maxScale ? Math.min(fitTarget.value, props.maxScale) : fitTarget.value
  // A box that takes the plan's height at minScale (fit width): the width decides
  return Math.min(1, fit / base.value)
})
/** The box follows the plan's shape exactly (`fit="width"` at the width's own scale): box and plan are one */
const boxIsPlan = computed(() => props.fit === 'width' && base.value === fitScale.value && !boxHeight.value)
/** More plan than box at zoom 1 (drawn at `minScale`, or bigger than a box of yours): it pans */
const overflow = computed(() => {
  if (boxIsPlan.value) return false
  const p = planSize()
  const v = viewSize()
  return p.w > v.w + 0.5 || p.h > v.h + 0.5
})
/**
 * The plan's edge is marked whenever the box isn't the plan itself. Always, not only while there's floor around it:
 * marked only then, it blinked on and off as a zoom crossed the box's size (and once an animated zoom settled); where
 * the plan covers the box, the mark sits on its edge and is clipped
 */
const roomy = computed(() => !boxIsPlan.value)
function measureBox() {
  const el = root.value
  if (!el) return
  fitScale.value = (el.clientWidth || props.width) / props.width
  viewBox.value = { w: el.clientWidth, h: el.clientHeight }
  if (props.fit !== 'width' && props.viewHeight == null && !el.style.height) collapsed.value = el.clientHeight === 0
}
/** A height for the box from `viewHeight`, or the plan's own at its scale ('auto'); none: your CSS or the aspect */
const boxHeight = computed(() => {
  if (autoHeight.value) return `${props.height * base.value}px`
  if (typeof props.viewHeight === 'number') return `${props.viewHeight}px`
  return props.viewHeight || ''
})
/**
 * Fullscreen (v-model:fullscreen). Bound, a button for it shows with the zoom controls; the plan doesn't go
 * fullscreen itself (a toolbar or inspector beside it would be left out): your app decides what grows, e.g. with
 * useFullscreen(). Unbound (undefined), no button
 */
const fullscreen = defineModel<boolean | undefined>('fullscreen', { default: undefined })
function toggleFullscreen() {
  fullscreen.value = !fullscreen.value
}
/** Zoom (1: drawn at the fit, or at `minScale`, then below 1 down to the whole plan; up to `maxZoom`), with `zoomable` */
const zoom = defineModel<number>('zoom', { default: 1 })
/** Where the zoomed plan sits in the component, px (0 or less: the plan covers the view) */
const pan = ref({ x: 0, y: 0 })
const zoomed = computed(() => (props.zoomable ? Math.min(Math.max(zoom.value, fitZoom.value), props.maxZoom) : 1))
/** More plan than view at the current zoom: zoomed in, or drawn at `minScale` and not zoomed out to the whole plan */
const pannable = computed(() => {
  const p = planSize()
  const v = viewSize()
  const z = zoomed.value
  return p.w * z > v.w + 0.5 || p.h * z > v.h + 0.5
})
/** Px per plan unit, zoom included: everything is drawn and measured with it */
const scale = computed(() => base.value * zoomed.value)
/**
 * True while the scale changes (zoom, the component resized) and a moment after: tables slide when they move, not
 * when the whole plan grows or shrinks around them (the transition is off in the same render as the new positions)
 */
const rescaling = ref(false)
let rescaleTimer = 0
watch(scale, () => {
  rescaling.value = true
  clearTimeout(rescaleTimer)
  rescaleTimer = window.setTimeout(() => (rescaling.value = false), 150)
}, { flush: 'sync' })
onBeforeUnmount(() => clearTimeout(rescaleTimer))
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => {
    measureBox()
    pan.value = clampPan(pan.value)
  })
  ro.observe(root.value!)
  measureBox()
  root.value!.addEventListener('wheel', onWheel, { passive: false })
  // Space + drag: before what's under the pointer (a table) takes the press
  root.value!.addEventListener('pointerdown', onPlanPointerCapture, true)
  // Added by hand rather than in the template: a Vue listener on the way down would stamp the event, and Vue skips
  // handlers attached the same instant (the tables' own pointerdown, under a frozen test clock)
  root.value!.addEventListener('pointerdown', onFingerDown, { capture: true })
  root.value!.addEventListener('touchmove', onTouchMove, { passive: false })
})
onBeforeUnmount(() => {
  ro?.disconnect()
  root.value?.removeEventListener('wheel', onWheel)
  root.value?.removeEventListener('pointerdown', onFingerDown, { capture: true })
  root.value?.removeEventListener('touchmove', onTouchMove)
})

// ── Zoom and pan ────────────────────────────────────────────────────────────────────────────────────────
/** The plan at zoom 1, px */
const planSize = () => ({ w: props.width * base.value, h: props.height * base.value })
/** The view, px: the plan at zoom 1 when the box follows its shape, else the component's own box */
function viewSize() {
  const p = planSize()
  return boxIsPlan.value ? p : { w: viewBox.value.w || p.w, h: viewBox.value.h || p.h }
}
/**
 * The pan kept so the zoomed plan always covers the view along a side it's bigger than, and sits by `align` along a
 * side it doesn't fill (in the middle, or at the start)
 */
function clampPan(p: { x: number; y: number }, z = zoomed.value) {
  const { w, h } = viewSize()
  const c = planSize()
  const v = clampViewport({ ...p, zoom: z }, { width: w, height: h }, { x: 0, y: 0, width: c.w, height: c.h }, 'contain')
  if (props.align !== 'start') return { x: v.x, y: v.y }
  return { x: c.w * z <= w ? 0 : v.x, y: c.h * z <= h ? 0 : v.y }
}
/**
 * The box's size: with `fit="width"`, the container's width and the plan's height at its scale (its own proportions
 * when nothing holds the scale back); else your CSS, or `viewHeight`
 */
const rootSize = computed((): { height?: string; aspectRatio?: string } => {
  if (boxHeight.value) return { height: boxHeight.value }
  if (props.fit !== 'width') return {}
  return { aspectRatio: base.value === fitScale.value ? `${props.width} / ${props.height}` : `${props.width * fitScale.value} / ${props.height * base.value}` }
})
// A change of scale or placement that doesn't resize the box (maxScale, align, fit) still re-places the plan
watch([base, () => props.align, () => props.fit], () => { pan.value = clampPan(pan.value) })
/** "Fit": back to the scale the box gives, the plan placed by `align` (animated) */
function recenter() {
  const p = planSize()
  const v = viewSize()
  // The whole plan: zoom 1, or below it when minScale draws the plan bigger than the box
  const z = fitZoom.value
  setView({ ...clampPan({ x: (v.w - p.w * z) / 2, y: (v.h - p.h * z) / 2 }, z), zoom: z }, true)
}
// The zoom the pan was last worked out for (a v-model change from outside zooms about the middle)
let panZoom = 1
/**
 * Zooms to `z`, keeping the plan point under (px, py) (px in the component; default its middle) where it is. At once
 * (the wheel, a pinch: they already move with the hand), or with `animate` on a spring (the buttons)
 */
function zoomTo(z: number, px?: number, py?: number, animate = false) {
  if (!props.zoomable) return
  const next = Math.min(Math.max(z, fitZoom.value), props.maxZoom)
  const { w, h } = viewSize()
  // (a pointer without coordinates, as some synthetic events come, zooms about the middle)
  const ax = Number.isFinite(px) ? px! : w / 2
  const ay = Number.isFinite(py) ? py! : h / 2
  // Clicked again while moving: on from where the view is headed (MFlow's zoomAt), not from halfway
  const from = animate && viewAnim ? { x: viewAnim.x.t, y: viewAnim.y.t, zoom: viewAnim.z.t } : { ...pan.value, zoom: panZoom }
  setView({ ...clampPan(zoomAround(from, next, ax, ay), next), zoom: next }, animate)
}
watch(zoomed, (z) => {
  if (z !== panZoom) zoomTo(z)
})
/** Centers the view on a plan point (in plan units), zooming to `z` if given (animated) */
function centerOn(x: number, y: number, z = zoomed.value) {
  const to = Math.min(Math.max(props.zoomable ? z : 1, fitZoom.value), props.maxZoom)
  const { w, h } = viewSize()
  const s = base.value * to
  setView({ ...clampPan({ x: w / 2 - x * s, y: h / 2 - y * s }, to), zoom: to }, true)
}
/** The + / − buttons: by `factor` from where the view is headed, animated */
function zoomBy(factor: number) {
  zoomTo((viewAnim ? viewAnim.z.t : zoomed.value) * factor, undefined, undefined, true)
}

// ── Animated view changes (zoom buttons, fit, centering), as MFlow's viewport ──
// A spring on x, y and zoom (the app's defaultSpatial; 4ms substeps, so a dropped frame stays stable), its velocity
// kept when a new target comes mid-flight. While it runs the plan stays drawn at the scale it started from and only
// its layer moves (`viewPreview`: translate + scale, composited, nothing re-laid out); when it settles, or a gesture
// stops it, the real zoom and pan are set once, where the layer already shows them
type Spring1 = { p: number; v: number; t: number }
let viewAnim: { x: Spring1; y: Spring1; z: Spring1 } | null = null
let viewRaf = 0
let viewLast = 0
const SUBSTEP = 0.004
/** The view being animated, drawn as a transform over the plan as it was last laid out */
const viewPreview = shallowRef<{ x: number; y: number; zoom: number } | null>(null)
/** Sets zoom and pan at once, as the plan is laid out from now on */
function commitView(v: { x: number; y: number; zoom: number }) {
  viewPreview.value = null
  pan.value = clampPan({ x: v.x, y: v.y }, v.zoom)
  panZoom = v.zoom
  zoom.value = v.zoom
}
/** A gesture takes over: the view stays where the animation had it */
function stopViewAnim() {
  if (viewRaf) cancelAnimationFrame(viewRaf)
  viewRaf = 0
  const a = viewAnim
  viewAnim = null
  if (a) commitView({ x: a.x.p, y: a.y.p, zoom: a.z.p })
}
onBeforeUnmount(() => cancelAnimationFrame(viewRaf))
function setView(target: { x: number; y: number; zoom: number }, animate: boolean) {
  if (!animate || shouldReduceMotion() || typeof requestAnimationFrame === 'undefined') {
    stopViewAnim()
    commitView(target)
    return
  }
  const cur = viewAnim
  const at = cur ? { x: cur.x.p, y: cur.y.p, zoom: cur.z.p } : { ...pan.value, zoom: panZoom }
  viewAnim = {
    x: { p: at.x, v: cur?.x.v ?? 0, t: target.x },
    y: { p: at.y, v: cur?.y.v ?? 0, t: target.y },
    z: { p: at.zoom, v: cur?.z.v ?? 0, t: target.zoom },
  }
  if (!viewRaf) {
    viewLast = 0
    viewRaf = requestAnimationFrame(stepView)
  }
}
function stepView(now: number) {
  const a = viewAnim
  if (!a) return void (viewRaf = 0)
  // The first frame only takes the time: no step measured from before it was asked
  const dt = viewLast ? Math.min(0.064, (now - viewLast) / 1000) : 0
  viewLast = now
  const { stiffness, dampingRatio } = DEFAULT_SPATIAL
  const damp = 2 * dampingRatio * Math.sqrt(stiffness)
  let done = true
  for (const s of [a.x, a.y, a.z]) {
    for (let t = 0; t < dt; t += SUBSTEP) {
      const h = Math.min(SUBSTEP, dt - t)
      s.v += (-stiffness * (s.p - s.t) - damp * s.v) * h
      s.p += s.v * h
    }
    const eps = s === a.z ? 0.0005 : 0.1
    if (Math.abs(s.p - s.t) < eps && Math.abs(s.v) < eps * 10) {
      s.p = s.t
      s.v = 0
    } else done = false
  }
  if (done) {
    viewAnim = null
    viewRaf = 0
    commitView({ x: a.x.t, y: a.y.t, zoom: a.z.t })
    return
  }
  viewPreview.value = { x: a.x.p, y: a.y.p, zoom: a.z.p }
  viewRaf = requestAnimationFrame(stepView)
}
/** The plan layer's transform: the pan, or while animating the view being shown over the plan as laid out */
const viewTransform = computed(() => {
  const v = viewPreview.value
  if (v) return `translate(${v.x}px, ${v.y}px) scale(${v.zoom / zoomed.value})`
  return pan.value.x || pan.value.y ? `translate(${pan.value.x}px, ${pan.value.y}px)` : undefined
})
function onWheel(e: WheelEvent) {
  if (!props.zoomable && !overflow.value) return
  stopViewAnim()
  const r = root.value!.getBoundingClientRect()
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1
  const zooming = e.ctrlKey || e.metaKey
  const next = () => clampPan({ x: pan.value.x - (e.shiftKey ? e.deltaY : e.deltaX) * unit, y: pan.value.y - (e.shiftKey ? 0 : e.deltaY) * unit })
  if (zooming && props.zoomable) {
    // Ctrl + wheel, and a trackpad's pinch (which comes as one)
    e.preventDefault()
    zoomTo(zoomed.value * Math.exp(-e.deltaY * unit * 0.002), e.clientX - r.left, e.clientY - r.top)
  } else if (zoomed.value > 1) {
    e.preventDefault()
    pan.value = next()
  } else if (pannable.value && !zooming) {
    // Drawn at minScale: the wheel pans while there's somewhere to go, else the page scrolls
    const p = next()
    if (p.x === pan.value.x && p.y === pan.value.y) return
    e.preventDefault()
    pan.value = p
  }
}
/** A drag that pans the view */
function startPan(e: PointerEvent, done?: () => void) {
  e.preventDefault()
  stopViewAnim()
  const p0 = { ...pan.value }
  let moved = false
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId || gesture) return
    moved ||= Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) >= 4
    pan.value = clampPan({ x: p0.x + ev.clientX - e.clientX, y: p0.y + ev.clientY - e.clientY })
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    // A drag that panned from a table doesn't also open it
    if (moved) {
      suppressClick = true
      setTimeout(() => (suppressClick = false))
    }
    done?.()
    window.removeEventListener('pointermove', mv)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', mv)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
// Two fingers pinch and pan, whatever they land on; a drag they interrupt is dropped
const fingers = new Map<number, { x: number; y: number }>()
let gesture: { d: number; z: number; mid: { x: number; y: number }; pan: { x: number; y: number } } | null = null
/** Bumped when two fingers take over, so a drag that started with one of them lets go without committing */
let gestureRun = 0
function onFingerDown(e: PointerEvent) {
  if (!props.zoomable || e.pointerType !== 'touch') return
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (fingers.size === 1) {
    window.addEventListener('pointermove', onFingerMove)
    window.addEventListener('pointerup', onFingerUp)
    window.addEventListener('pointercancel', onFingerUp)
  }
  if (fingers.size === 2) startGesture()
}
function startGesture() {
  stopViewAnim()
  const [a, b] = [...fingers.values()]
  const r = root.value!.getBoundingClientRect()
  const mid = { x: (a!.x + b!.x) / 2 - r.left, y: (a!.y + b!.y) / 2 - r.top }
  gesture = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, z: zoomed.value, mid, pan: { ...pan.value } }
  gestureRun++
  // Whatever one finger was dragging goes back
  draft.value = null
  areaDraft.value = null
  decorDraft.value = null
  wallDraft.value = null
  sizeDraft.value = null
  marquee.value = null
  transferDrag.value = null
  guideLines.value = []
}
function onFingerMove(e: PointerEvent) {
  if (!fingers.has(e.pointerId)) return
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (!gesture || fingers.size < 2) return
  const [a, b] = [...fingers.values()]
  const r = root.value!.getBoundingClientRect()
  const mid = { x: (a!.x + b!.x) / 2 - r.left, y: (a!.y + b!.y) / 2 - r.top }
  const z = Math.min(Math.max(gesture.z * (Math.hypot(a!.x - b!.x, a!.y - b!.y) / gesture.d), fitZoom.value), props.maxZoom)
  // The plan point first under the fingers' middle stays under it: zoomed about where they started, moved with them
  const at = zoomAround({ ...gesture.pan, zoom: gesture.z }, z, gesture.mid.x, gesture.mid.y)
  pan.value = clampPan({ x: at.x + mid.x - gesture.mid.x, y: at.y + mid.y - gesture.mid.y }, z)
  panZoom = z
  zoom.value = z
}
function onFingerUp(e: PointerEvent) {
  fingers.delete(e.pointerId)
  if (fingers.size < 2) gesture = null
  if (!fingers.size) {
    window.removeEventListener('pointermove', onFingerMove)
    window.removeEventListener('pointerup', onFingerUp)
    window.removeEventListener('pointercancel', onFingerUp)
  }
}
/**
 * Fingers dragging something on the plan (a corner, a wall, a zone…). Its `touch-action: none` isn't enough: Chrome
 * ignores it on SVG shapes (walls and corners are), so the page scrolled under the finger and the drag was cancelled
 */
let holding = 0
/** While two fingers zoom, a finger drags something, or a table is carried to another one, the page doesn't scroll */
function onTouchMove(e: TouchEvent) {
  if (holding || gesture || transferDrag.value || (props.zoomable && pannable.value && e.touches.length > 1)) e.preventDefault()
}
/**
 * While drawing (walls, zones), a finger draws: the page doesn't scroll under it. Drawn at minScale, a sideways drag
 * pans the plan and an upright one scrolls the page (unless the plan is taller than the view too)
 */
const touchAction = computed(() => {
  if (props.editable && tool.value !== 'select') return 'none'
  if (zoomed.value > 1) return 'none'
  if (pannable.value) return planSize().h * zoomed.value > viewSize().h + 0.5 ? 'none' : props.zoomable ? 'pan-y' : 'pan-y pinch-zoom'
  return !props.zoomable ? undefined : 'pan-x pan-y'
})
/**
 * Near the view's edges while something is dragged in, the zoomed plan scrolls (as MFlow's canvas does), so a corner
 * or a table can be taken past what's on screen. `.at(ev)` arms it with where the pointer is; `onPan` runs after each
 * scroll, for the drag to bring what it holds along
 */
const EDGE_ZONE = 40
function edgePan(onPan: () => void) {
  let x = 0
  let y = 0
  let armed = false
  let last = 0
  let raf = 0
  // Toward the edge the pointer is near: the pan moves the other way
  const speed = (p: number, lo: number, hi: number) => -edgeSpeed(p, lo, hi, EDGE_ZONE, 1)
  const tick = () => {
    raf = requestAnimationFrame(tick)
    const t = performance.now()
    const dt = last ? Math.min((t - last) / 1000, 1 / 30) : 1 / 60
    last = t
    if (!armed || !pannable.value || !root.value) return
    // The part of the plan on screen: a plan taller than the window scrolls at the window's edge
    const r = root.value.getBoundingClientRect()
    const [x1, x2] = [Math.max(r.left, 0), Math.min(r.right, window.innerWidth || r.right)]
    const [y1, y2] = [Math.max(r.top, 0), Math.min(r.bottom, window.innerHeight || r.bottom)]
    if (x2 - x1 < EDGE_ZONE * 3 || y2 - y1 < EDGE_ZONE * 3) return
    const vx = speed(x, x1, x2)
    const vy = speed(y, y1, y2)
    if (!vx && !vy) return
    const next = clampPan({ x: pan.value.x + vx * 600 * dt, y: pan.value.y + vy * 600 * dt })
    if (next.x === pan.value.x && next.y === pan.value.y) return
    pan.value = next
    onPan()
  }
  raf = requestAnimationFrame(tick)
  return {
    at(ev: { clientX: number; clientY: number }) {
      x = ev.clientX
      y = ev.clientY
      armed = true
    },
    stop: () => cancelAnimationFrame(raf),
  }
}
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onFingerMove)
  window.removeEventListener('pointerup', onFingerUp)
  window.removeEventListener('pointercancel', onFingerUp)
})

// ── Geometry ────────────────────────────────────────────────────────────────────────────────────────────
const CHAIR = 16
type FloorBox = { w: number; h: number }
function sizeOf(t: FloorTable): FloorBox {
  const n = t.seats ?? 4
  const shape = t.shape ?? 'square'
  if (t.width && (t.height || shape !== 'rect')) return { w: t.width, h: t.height ?? t.width }
  if (shape === 'round') {
    const d = Math.max(60, 40 + n * 8)
    return { w: d, h: d }
  }
  if (shape === 'square') return { w: 72, h: 72 }
  return { w: Math.max(100, Math.ceil(n / 2) * 40 + 20), h: 72 }
}
/** Chairs around a table, as centers relative to its center */
function chairsOf(t: FloorTable, s: FloorBox): { x: number; y: number; r: number }[] {
  const n = t.seats ?? 0
  if (!props.chairs || !n) return []
  const gap = CHAIR / 2 + 4
  if ((t.shape ?? 'square') === 'round') {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2
      return { x: Math.cos(a) * (s.w / 2 + gap), y: Math.sin(a) * (s.h / 2 + gap), r: (a * 180) / Math.PI + 90 }
    })
  }
  // Long sides first (top and bottom), then the ends
  const sides: { len: number; at: (f: number) => { x: number; y: number; r: number } }[] = [
    { len: s.w, at: (f) => ({ x: -s.w / 2 + f * s.w, y: -s.h / 2 - gap, r: 0 }) },
    { len: s.w, at: (f) => ({ x: -s.w / 2 + f * s.w, y: s.h / 2 + gap, r: 180 }) },
    { len: s.h, at: (f) => ({ x: -s.w / 2 - gap, y: -s.h / 2 + f * s.h, r: 270 }) },
    { len: s.h, at: (f) => ({ x: s.w / 2 + gap, y: -s.h / 2 + f * s.h, r: 90 }) },
  ]
  const square = (t.shape ?? 'square') === 'square'
  const per = [0, 0, 0, 0]
  for (let i = 0; i < n; i++) {
    if (square) per[i % 4]!++
    else if (i >= n - 2 && n % 2 === 0 && n >= 6) per[i === n - 2 ? 2 : 3]!++
    else per[i % 2]!++
  }
  const list = sides.flatMap((side, k) => Array.from({ length: per[k]! }, (_, i) => side.at((i + 1) / (per[k]! + 1))))
  // Numbered clockwise from the top-left corner, as people count round a table
  const start = Math.atan2(-s.h / 2, -s.w / 2)
  const turn = (c: { x: number; y: number }) => (Math.atan2(c.y, c.x) - start + Math.PI * 4) % (Math.PI * 2)
  return list.sort((a, b) => turn(a) - turn(b))
}

// While a drag moves tables, their positions live here until the drop
const draft = shallowRef<Map<string | number, { x: number; y: number }> | null>(null)
/** A table being resized by its handle: its size until the drop */
const sizeDraft = shallowRef<{ id: string | number; w: number; h: number } | null>(null)
const placed = computed(() =>
  tables.value.map((t) => {
    const at = draft.value?.get(t.id) ?? { x: t.x, y: t.y }
    const size = sizeDraft.value?.id === t.id ? { w: sizeDraft.value.w, h: sizeDraft.value.h } : sizeOf(t)
    return { t, x: at.x, y: at.y, size, chairs: chairsOf(t, size), status: t.status ? statuses.value[t.status] : undefined }
  }),
)
const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success', 'surface'])
/** A taken chair: the table's status color, full strength (primary when it has none) */
function seatTaken(st?: FloorStatus) {
  const c = !st || st.color === 'surface' ? 'primary' : st.color
  return ROLES.has(c) ? { background: `var(--color-${c})`, color: `var(--color-on-${c})` } : { background: c, color: '#fff' }
}
function look(st?: FloorStatus) {
  if (!st || st.color === 'surface') return { background: 'var(--color-surface-container-highest)', color: 'var(--color-on-surface)' }
  if (ROLES.has(st.color)) return { background: `var(--color-${st.color}-container)`, color: `var(--color-on-${st.color}-container)` }
  return { background: st.color, color: '#fff' }
}
/**
 * How a merge is drawn: tables that sit together share one outline (a cluster); clusters apart from each other get
 * an outline each, joined by a dashed line, so a merge across the room doesn't swallow the tables in between
 */
const mergeShapes = computed(() =>
  merges.value.map((m) => {
    const ms = placed.value.filter((p) => m.tables.includes(p.t.id))
    if (!ms.length) return null
    const pad = CHAIR + 10
    const boxes = ms.map((p) => ({ x1: p.x - p.size.w / 2 - pad, y1: p.y - p.size.h / 2 - pad, x2: p.x + p.size.w / 2 + pad, y2: p.y + p.size.h / 2 + pad }))
    // Union-find over touching boxes
    const parent = boxes.map((_, i) => i)
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)))
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        if (a.x1 <= b.x2 && b.x1 <= a.x2 && a.y1 <= b.y2 && b.y1 <= a.y2) parent[find(i)] = find(j)
      }
    const groups = new Map<number, typeof boxes>()
    boxes.forEach((b, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), b]))
    const clusters = [...groups.values()].map((bs) => {
      const x1 = Math.min(...bs.map((b) => b.x1))
      const y1 = Math.min(...bs.map((b) => b.y1))
      const x2 = Math.max(...bs.map((b) => b.x2))
      const y2 = Math.max(...bs.map((b) => b.y2))
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 }
    })
    // Each cluster linked to the nearest one already linked (a small spanning tree)
    const links: [number, number, number, number][] = []
    for (let i = 1; i < clusters.length; i++) {
      let best = 0
      for (let j = 1; j < i; j++) if (Math.hypot(clusters[j]!.cx - clusters[i]!.cx, clusters[j]!.cy - clusters[i]!.cy) < Math.hypot(clusters[best]!.cx - clusters[i]!.cx, clusters[best]!.cy - clusters[i]!.cy)) best = j
      links.push([clusters[best]!.cx, clusters[best]!.cy, clusters[i]!.cx, clusters[i]!.cy])
    }
    return { m, clusters, links }
  }).filter((b) => !!b),
)

// ── Merge labels and actions ──
const LABEL_ROOM = 28
/**
 * Where each merge's label goes, px in the plan's own box (moved by the pan): by `mergeLabelPlacement`, against the
 * part of its first outline that's in sight, and pulled back to the view's right edge (`maxRight`), so it stays on
 * screen while any of the merge is. `below`: an outside label with no room above
 */
const mergeLabels = computed(() => {
  const { w: vw, h: vh } = viewSize()
  const vx = -pan.value.x
  const vy = -pan.value.y
  const k = scale.value
  const out: { m: FloorMerge; left: number; top: number; maxRight: number; shift: string }[] = []
  for (const ms of mergeShapes.value) {
    const b = ms?.clusters[0]
    if (!ms || !b) continue
    const x1 = Math.max(b.x * k, vx)
    const y1 = Math.max(b.y * k, vy)
    const x2 = Math.min((b.x + b.w) * k, vx + vw)
    const y2 = Math.min((b.y + b.h) * k, vy + vh)
    if (x2 <= x1 || y2 <= y1) continue
    const place = props.mergeLabelPlacement
    let left = x1 + (place === 'inside' ? 8 : 12)
    let top = y1
    let shift = '-50%'
    if (place === 'inside') { top = y1 + 6; shift = '0' }
    else if (place === 'outside') {
      const room = b.y * k >= LABEL_ROOM && y1 - vy >= LABEL_ROOM
      if (room) { top = y1 - 4; shift = '-100%' } else { top = y2 + 4; shift = '0' }
    }
    left = Math.min(left, vx + vw - 4)
    out.push({ m: ms.m, left, top, maxRight: vx + vw - 4, shift })
  }
  return out
})
/** The merge whose actions are showing, and the pill they hang from */
const openMerge = ref<string | number | null>(null)
const pillEls = new Map<string | number, HTMLElement>()
const actionsTarget = shallowRef<HTMLElement | null>(null)
let closeTimer = 0
function showActions(id: string | number) {
  clearTimeout(closeTimer)
  actionsTarget.value = pillEls.get(id) ?? null
  openMerge.value = id
}
function hideActionsSoon() {
  clearTimeout(closeTimer)
  closeTimer = window.setTimeout(() => (openMerge.value = null), 250)
}
function closeActions() {
  clearTimeout(closeTimer)
  openMerge.value = null
}
// The toolbar closes itself on a press outside it, the pill included: that press's click mustn't open it again
let closedBy: { id: string | number; at: number } | null = null
function onActionsOpen(v: boolean) {
  if (v) return
  if (openMerge.value !== null) closedBy = { id: openMerge.value, at: performance.now() }
  closeActions()
}
onBeforeUnmount(() => clearTimeout(closeTimer))
const openMergeData = computed(() => merges.value.find((m) => m.id === openMerge.value) ?? null)
function keepActions() { clearTimeout(closeTimer) }
const actionsBar = ref<InstanceType<typeof MContextualToolbar> | null>(null)
function onPillEnter(e: PointerEvent, id: string | number) { if (e.pointerType !== 'touch') showActions(id) }
let pillPointer = ''
function onPillDown(e: PointerEvent) { pillPointer = e.pointerType }
/**
 * A tap toggles them (touch; with a mouse, hovering already opened them, so a click keeps them); Enter / Space opens
 * them and moves the focus in (Escape gives it back)
 */
function onPillClick(e: MouseEvent, id: string | number) {
  const keyboard = e.detail === 0
  const mouse = pillPointer === 'mouse'
  pillPointer = ''
  if (mouse) return showActions(id)
  if (openMerge.value === id && !keyboard) return closeActions()
  if (!keyboard && closedBy?.id === id && performance.now() - closedBy.at < 500) return
  showActions(id)
  if (keyboard) nextTick(() => actionsBar.value?.focus())
}
function onPillBlur(e: FocusEvent) {
  const to = e.relatedTarget as Element | null
  if (!to?.closest?.('.m3-contextual-toolbar')) hideActionsSoon()
}

// ── Dragging ────────────────────────────────────────────────────────────────────────────────────────────
let drag: { id: number; sx: number; sy: number; start: Map<string | number, { x: number; y: number }>; moved: boolean; pick?: string | number; run: number; pan0: { x: number; y: number }; last: { clientX: number; clientY: number }; edge: ReturnType<typeof edgePan> } | null = null
let suppressClick = false
/** The step walls, zones and decor snap to: the grid, or a part of it (`subgrid`) */
const step = computed(() => (props.grid ? props.grid / Math.max(1, Math.round(props.subgrid)) : 0))
/** Alt held: drop and resize off the grid (as in design tools) */
const free = ref(false)
const snap = (v: number) => (step.value && !free.value ? Math.round(v / step.value) * step.value : v)
/** The step a table moves by: its cell, or the grid */
const tableStep = computed(() => props.cellSize || props.grid)
/** A table's middle: on a grid point, or with `tableSnap="cell"` (or `cellSize`) in the middle of a grid square */
const snapTable = (v: number) => {
  const g = tableStep.value
  if (!g || free.value) return v
  if (props.tableSnap !== 'cell' && !props.cellSize) return Math.round(v / g) * g
  return Math.round((v - g / 2) / g) * g + g / 2
}
/** The step a resize handle moves by (0: free) */
const resizeStep = computed(() => (free.value ? 0 : props.resizeSnap === 'grid' ? props.grid || 0 : props.resizeSnap === 'subgrid' ? step.value : 0))
/** A size changed by `delta`, in whole steps of `unit` (0: as is), never below `min` */
function steppedSize(size: number, delta: number, unit: number, min: number) {
  if (!unit) return Math.max(min, size + delta)
  let n = Math.round(delta / unit)
  while (n < 0 && size + n * unit < min) n++
  return size + n * unit
}
/** Where a dropped table's middle lands: snapped as above, or with `cellSize` so it covers whole cells from its own */
function snapTableAt(t: FloorTable, x: number, y: number) {
  const c = props.cellSize
  if (!c) return { x: snapTable(x), y: snapTable(y) }
  const s = sizeOf(t)
  return { x: Math.round((x - cellReach(s.w)) / c) * c + cellReach(s.w), y: Math.round((y - cellReach(s.h)) / c) * c + cellReach(s.h) }
}
function clamp(t: FloorTable, x: number, y: number) {
  const s = sizeOf(t)
  return { x: Math.min(props.width - s.w / 2, Math.max(s.w / 2, x)), y: Math.min(props.height - s.h / 2, Math.max(s.h / 2, y)) }
}
// A finger has no Shift: holding a table down adds it to the selection (or takes it out)
const LONG_PRESS = 450
let longPress = 0
let longPressed = false
function onDown(e: PointerEvent, t: FloorTable) {
  lastTablePointer = e.pointerType
  t = touched(e, t, e.pointerType === 'touch')
  if (!props.editable && props.transferable && e.button === 0) return startTransfer(e, t)
  if (!props.editable || e.button !== 0 || tool.value !== 'select') return
  e.stopPropagation()
  picked.value = null
  const touch = e.pointerType === 'touch'
  longPressed = false
  clearTimeout(longPress)
  if (touch) {
    longPress = window.setTimeout(() => {
      if (!drag || drag.moved) return
      longPressed = true
      selection.value = selection.value.includes(t.id) ? selection.value.filter((x) => x !== t.id) : [...selection.value, t.id]
      haptic('longPress')
    }, LONG_PRESS)
  } else if (!selection.value.includes(t.id) && !toggling.value) selection.value = e.shiftKey || e.ctrlKey || e.metaKey ? [...selection.value, t.id] : [t.id]
  // A touch picks the table once it moves (or on release), so a long press can add to what's picked. With
  // `selectable="multiple"` the selection is the click's to change, and a drag moves only the table pressed (not the
  // rest of the selection nor its merge): to bring the tables being merged together one by one
  // Locked tables are picked, never carried
  const ids = (toggling.value ? [t.id] : withMerged(selection.value.includes(t.id) ? selection.value : [t.id])).filter((id) => !tables.value.find((x) => x.id === id)?.locked)
  drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, start: new Map(tables.value.filter((x) => ids.includes(x.id)).map((x) => [x.id, { x: x.x, y: x.y }])), moved: false, pick: touch && !toggling.value && !selection.value.includes(t.id) ? t.id : undefined, run: gestureRun, pan0: { ...pan.value }, last: e, edge: edgePan(() => drag?.moved && drag.run === gestureRun && dragTables()) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id || drag.run !== gestureRun) return
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (e.pointerType === 'touch' ? 8 : 4)) return
  if (!drag.moved) {
    clearTimeout(longPress)
    if (drag.pick !== undefined) selection.value = [drag.pick]
  }
  drag.moved = true
  drag.last = e
  drag.edge.at(e)
  dragTables()
}
/** The dragged tables under the pointer (the view may have scrolled since the drag began) */
function dragTables() {
  if (!drag) return
  const dx = (drag.last.clientX - drag.sx - (pan.value.x - drag.pan0.x)) / scale.value
  const dy = (drag.last.clientY - drag.sy - (pan.value.y - drag.pan0.y)) / scale.value
  const next = new Map<string | number, { x: number; y: number }>()
  for (const [id, p] of drag.start) next.set(id, clamp(tables.value.find((x) => x.id === id)!, p.x + dx, p.y + dy))
  applyGuides(next)
  draft.value = next
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  clearTimeout(longPress)
  if (longPressed) {
    suppressClick = true
    setTimeout(() => (suppressClick = false))
  }
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
  drag.edge.stop()
  const d = draft.value
  const moved = drag.moved && d && e.type !== 'pointercancel' && drag.run === gestureRun
  drag = null
  draft.value = null
  const lined = guided
  guided = { x: false, y: false }
  guideLines.value = []
  if (!moved) return
  suppressClick = true
  setTimeout(() => (suppressClick = false))
  if (!d!.size) return
  // An axis a guide lined up keeps the guide's position; the other one snaps to the grid
  commitMoves(new Map([...d!].map(([id, p]) => {
    const t = tables.value.find((x) => x.id === id)!
    const at = snapTableAt(t, p.x, p.y)
    return [id, clamp(t, lined.x ? p.x : at.x, lined.y ? p.y : at.y)]
  })))
}
/** Two boxes overlap (touching edges don't) */
const crosses = (a: { x1: number; y1: number; x2: number; y2: number }, b: typeof a) => a.x1 < b.x2 - 0.5 && b.x1 < a.x2 - 0.5 && a.y1 < b.y2 - 0.5 && b.y1 < a.y2 - 0.5
/** The tables that overlap another one (their turned boxes), while editing */
const overlapping = computed(() => {
  const out = new Set<string | number>()
  if (!props.editable || props.overlap === 'allow') return out
  const boxes = placed.value.map((p) => ({ id: p.t.id, b: boxOf(p) }))
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (crosses(boxes[i]!.b, boxes[j]!.b)) {
        out.add(boxes[i]!.id)
        out.add(boxes[j]!.id)
      }
  return out
})
/** With `overlap="prevent"`: whether tables moved or resized like this would overlap one another or the rest */
function wouldOverlap(changed: Map<string | number, { x?: number; y?: number; w?: number; h?: number }>) {
  if (props.overlap !== 'prevent') return false
  const boxes = tables.value.map((t) => {
    const c = changed.get(t.id)
    const s0 = sizeOf(t)
    const size = { w: c?.w ?? s0.w, h: c?.h ?? s0.h }
    return { id: t.id, b: boxOf({ t, x: c?.x ?? t.x, y: c?.y ?? t.y, size }) }
  })
  return boxes.some((a) => changed.has(a.id) && boxes.some((b) => b.id !== a.id && crosses(a.b, b.b)))
}
function commitMoves(next: Map<string | number, { x: number; y: number }>) {
  // Refused: the tables go back where they were
  if (wouldOverlap(next)) return haptic('reject')
  record()
  tables.value = tables.value.map((t) => (next.has(t.id) ? { ...t, ...next.get(t.id)! } : t))
  emit('move', [...next].map(([id, p]) => ({ id, ...toOuterXY(tables.value.find((t) => t.id === id)!, p.x, p.y) })))
}
/**
 * Resizing the selected table by its corner handle: the drag read along the table's own axes, growing it both ways so
 * its middle stays on its grid point or cell; a round table with Shift (or one that is a circle) stays a circle
 */
function onTableResize(e: PointerEvent, t: FloorTable) {
  if (!props.editable || e.button !== 0) return
  e.stopPropagation()
  e.preventDefault()
  const s0 = sizeOf(t)
  const rad = ((t.rotation ?? 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const circle = (t.shape ?? 'square') === 'round' && s0.w === s0.h
  let shift = false
  const key = (ev: KeyboardEvent) => (shift = ev.shiftKey)
  window.addEventListener('keydown', key)
  window.addEventListener('keyup', key)
  // By cell, the table keeps its cell and grows right and down over the next ones; else about its middle
  const c = props.cellSize
  const corner = c ? { x: t.x - cellReach(s0.w), y: t.y - cellReach(s0.h) } : null
  const middleFor = (w: number, h: number) => (corner ? { x: corner.x + cellReach(w), y: corner.y + cellReach(h) } : { x: t.x, y: t.y })
  follow(e, (dx, dy) => {
    // Growing both ways (about its middle), each side moves a whole step: twice a step in all
    const k = corner ? 1 : 2
    const unit = resizeStep.value * k
    let w = steppedSize(s0.w, k * (dx * cos + dy * sin), unit, 20)
    let h = steppedSize(s0.h, k * (-dx * sin + dy * cos), unit, 20)
    if (circle !== shift) w = h = Math.max(w, h)
    sizeDraft.value = { id: t.id, w, h }
    if (corner) draft.value = new Map([[t.id, middleFor(w, h)]])
  }, () => {
    const d = sizeDraft.value!
    sizeDraft.value = null
    draft.value = null
    const at = middleFor(d.w, d.h)
    if (wouldOverlap(new Map([[t.id, { ...at, w: d.w, h: d.h }]]))) return
    record()
    tables.value = tables.value.map((x) => (x.id === t.id ? { ...x, ...at, width: Math.round(d.w), height: Math.round(d.h) } : x))
  })
  const off = () => {
    window.removeEventListener('keydown', key)
    window.removeEventListener('keyup', key)
    window.removeEventListener('pointerup', off)
  }
  window.addEventListener('pointerup', off)
}

// ── In service: carrying a table's party to another table ──
/** The table being carried: where the pointer is (plan units) and the table under it, if any */
const transferDrag = shallowRef<{ id: string | number; label: string; x: number; y: number; over: string | number | null; ok: boolean } | null>(null)
const tableAt = (x: number, y: number, skip: string | number) =>
  placed.value.find((p) => {
    if (p.t.id === skip) return false
    const b = boxOf(p)
    return x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2
  })?.t
function transferCheck(from: FloorTable, to: FloorTable) {
  return props.canTransfer?.(outerOf(from), outerOf(to)) ?? true
}
function startTransfer(e: PointerEvent, t: FloorTable) {
  const touch = e.pointerType === 'touch'
  const sx = e.clientX
  const sy = e.clientY
  const run = gestureRun
  let active = false
  const at = (ev: PointerEvent) => {
    const p = toPlan(ev)
    const over = tableAt(p.x, p.y, t.id)
    transferDrag.value = { id: t.id, label: t.label, x: p.x, y: p.y, over: over?.id ?? null, ok: !over || transferCheck(t, over) === true }
  }
  const begin = (ev: PointerEvent) => {
    active = true
    document.body.style.userSelect = 'none'
    haptic('longPress')
    at(ev)
  }
  // A finger holds the table down first, so a swipe still scrolls the page
  const timer = touch ? window.setTimeout(() => begin(e), LONG_PRESS) : 0
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    if (run !== gestureRun) return end()
    if (!active) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < (touch ? 8 : 4)) return
      if (touch) {
        // A finger that moves before the hold carries nothing: on a plan bigger than the view, it pans
        end()
        if (pannable.value) startPan(e)
        return
      }
      begin(ev)
    }
    at(ev)
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    const d = transferDrag.value
    const was = active
    end()
    if (!was || !d || ev.type === 'pointercancel') return
    suppressClick = true
    setTimeout(() => (suppressClick = false))
    const to = d.over !== null ? tables.value.find((x) => x.id === d.over) : undefined
    if (!to) return
    const ok = transferCheck(t, to)
    if (ok === true) emit('transfer', outerOf(t), outerOf(to))
    else emit('transfer-refused', outerOf(t), outerOf(to), typeof ok === 'string' ? ok : '')
  }
  function end() {
    clearTimeout(timer)
    if (active) document.body.style.userSelect = ''
    active = false
    transferDrag.value = null
    window.removeEventListener('pointermove', mv)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  window.addEventListener('pointermove', mv)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
/** Editing with `selectable="multiple"`: a click toggles a table in the selection (to merge them), a drag moves that table alone */
const toggling = computed(() => props.editable && props.selectable === 'multiple')
function onClick(e: MouseEvent, t: FloorTable) {
  if (suppressClick) return
  t = touched(e, t, ((e as PointerEvent).pointerType || lastTablePointer) === 'touch')
  if (toggling.value) selection.value = selection.value.includes(t.id) ? selection.value.filter((x) => x !== t.id) : [...selection.value, t.id]
  else if (props.editable && !(e.shiftKey || e.ctrlKey || e.metaKey)) selection.value = [t.id]
  else if (!props.editable && props.selectable === 'single') selection.value = selection.value.length === 1 && selection.value[0] === t.id ? [] : [t.id]
  else if (!props.editable && props.selectable === 'multiple')
    selection.value = selection.value.includes(t.id) ? selection.value.filter((x) => x !== t.id) : [...selection.value, t.id]
  emit('table-click', outerOf(t), e)
}
/** With `dragMerged`, the tables merged with these come along */
function withMerged(ids: (string | number)[]) {
  if (!props.dragMerged) return ids
  const all = new Set(ids)
  for (const id of ids) for (const m of merges.value) if (m.tables.includes(id)) m.tables.forEach((x) => all.add(x))
  return [...all]
}
function onKey(e: KeyboardEvent, t: FloorTable) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    emit('table-click', outerOf(t), e)
    return
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
  // Outside editing the arrows go from table to table, Home and End to the first and the last (reading order)
  if (!props.editable) {
    const to = dir ? nearestTable(t.id, dir[0]!, dir[1]!) : e.key === 'Home' ? readingOrder.value[0] : e.key === 'End' ? readingOrder.value[readingOrder.value.length - 1] : null
    if (to === null || to === undefined) return
    e.preventDefault()
    focusOn(to)
    return
  }
  if (!dir) return
  e.preventDefault()
  const step = (tableStep.value || 1) * (e.shiftKey ? 5 : 1)
  const ids = withMerged(selection.value.includes(t.id) ? selection.value : [t.id]).filter((id) => !tables.value.find((x) => x.id === id)?.locked)
  if (!ids.length) return
  commitMoves(new Map(tables.value.filter((x) => ids.includes(x.id)).map((x) => [x.id, clamp(x, x.x + dir[0]! * step, x.y + dir[1]! * step)])))
}
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
})
// ── Zones, walls and decor ───────────────────────────────────────────────────────────────────────────────
const BUILTIN_DECOR: Record<FloorDecorBuiltin, FloorDecorKind> = {
  door: { label: 'Door', icon: 'door_front', width: 60, height: 14, shape: 'door' },
  window: { label: 'Window', icon: 'window', width: 80, height: 10, shape: 'window' },
  plant: { label: 'Plant', icon: 'potted_plant', width: 40, height: 40 },
  column: { label: 'Column', width: 30, height: 30, shape: 'round', color: 'var(--color-outline)' },
  restroom: { label: 'Restroom', icon: 'wc', width: 48, height: 48 },
  kitchen: { label: 'Kitchen', icon: 'skillet', width: 48, height: 48 },
  register: { label: 'Register', icon: 'point_of_sale', width: 48, height: 48 },
  stairs: { label: 'Stairs', icon: 'stairs', width: 60, height: 60 },
  label: { label: 'Label', width: 120, height: 30, shape: 'text' },
}
const kinds = computed<Record<string, FloorDecorKind>>(() => {
  const out: Record<string, FloorDecorKind> = { ...BUILTIN_DECOR }
  for (const [k, v] of Object.entries(props.decorKinds ?? {})) out[k] = { ...out[k], ...v }
  return out
})
const kindOf = (d: FloorDecor): FloorDecorKind => kinds.value[d.kind] ?? { width: 40, height: 40 }
const decorSize = (d: FloorDecor) => ({ w: d.width ?? kindOf(d).width, h: d.height ?? kindOf(d).height })
function decorLook(k: FloorDecorKind) {
  const shape = k.shape ?? 'box'
  if (shape === 'text') return {}
  // Doors and windows take the plan's own color, so the wall they sit on looks cut there
  if ((shape === 'door' || shape === 'window') && !k.color) return { backgroundColor: 'inherit' }
  const c = k.color ?? (shape === 'bar' ? 'surface-container-highest' : 'surface-container-high')
  const bg = c.startsWith('surface') || c.startsWith('var(') || c.startsWith('#') || c.startsWith('rgb') || c.startsWith('hsl')
    ? (c.startsWith('surface') ? `var(--color-${c})` : c)
    : `var(--color-${c}-container)`
  return { background: bg, borderRadius: shape === 'round' ? '9999px' : shape === 'bar' || shape === 'door' || shape === 'window' ? '2px' : '8px' }
}
/** A door's swing: the quarter circle its leaf sweeps, from the open leaf down to the far jamb, in px */
const doorSwing = (w: number) => `M0 0 L0 ${-w} A${w} ${w} 0 0 1 ${w} 0 Z`
function areaLook(color?: string) {
  const c = color ?? 'secondary'
  return ROLES.has(c) ? { background: `color-mix(in srgb, var(--color-${c}-container) 45%, transparent)`, borderColor: `var(--color-${c})` } : { background: `color-mix(in srgb, ${c} 18%, transparent)`, borderColor: c }
}
// `picked` (a v-model) is declared with the other models
const isPicked = (kind: 'area' | 'wall' | 'decor', id: string | number) => picked.value?.kind === kind && picked.value.id === id
const toPlan = (e: { clientX: number; clientY: number }) => {
  const r = root.value!.getBoundingClientRect()
  return { x: (e.clientX - r.left - pan.value.x) / scale.value, y: (e.clientY - r.top - pan.value.y) / scale.value }
}
/** A double-click ends a wall being drawn; on the floor (zoomable) it zooms in about the pointer, Shift: out */
function onPlanDblclick(e: MouseEvent) {
  if (drawing.value) return finishWall()
  if (!props.zoomable || (props.editable && tool.value !== 'select') || !isFloor(e)) return
  const r = root.value!.getBoundingClientRect()
  const to = (viewAnim ? viewAnim.z.t : zoomed.value) * (e.shiftKey ? 1 / 2 : 2)
  zoomTo(to, e.clientX - r.left, e.clientY - r.top, true)
}
/** A click (or tap) on a zone that isn't picked picks it; one ending a pan or a rectangle doesn't */
function onZoneClick(e: MouseEvent, a: FloorArea) {
  if (!props.editable || tool.value !== 'select' || suppressClick || isPicked('area', a.id)) return
  if (e.shiftKey || e.ctrlKey || e.metaKey) return
  picked.value = { kind: 'area', id: a.id }
  selection.value = []
}
/** A generic drag in plan units: `move` gets the offset from where it started, `end` runs once if it moved */
function follow(e: PointerEvent, move: (dx: number, dy: number) => void, end: () => void, opts: { tap?: () => void; cancel?: () => void } = {}) {
  // Keys (Delete, Enter) reach the plan while something on it is being edited. Without a focus ring: the pointer
  // put it there, and Chrome would otherwise ring the whole plan after a click (focusVisible: false)
  root.value?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
  const sx = e.clientX
  const sy = e.clientY
  let moved = false
  const run = gestureRun
  // Near the edges the zoomed view scrolls, and the offset counts what it scrolled
  const pan0 = { ...pan.value }
  let last: { clientX: number; clientY: number } = e
  const report = () => move((last.clientX - sx - (pan.value.x - pan0.x)) / scale.value, (last.clientY - sy - (pan.value.y - pan0.y)) / scale.value)
  const edge = edgePan(() => moved && run === gestureRun && report())
  const touch = e.pointerType === 'touch'
  if (touch) holding++
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId || run !== gestureRun) return
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < (ev.pointerType === 'touch' ? 6 : 4)) return
    moved = true
    last = ev
    edge.at(ev)
    report()
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    window.removeEventListener('pointermove', mv)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    edge.stop()
    if (touch) holding = Math.max(0, holding - 1)
    const ok = run === gestureRun && ev.type !== 'pointercancel'
    if (moved && ok) end()
    else if (!moved && ok) opts.tap?.()
    else opts.cancel?.()
  }
  window.addEventListener('pointermove', mv)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
const areaDraft = shallowRef<FloorArea | null>(null)
const shownAreas = computed(() => areas.value.map((a) => (areaDraft.value?.id === a.id ? areaDraft.value : a)).concat(areaDraft.value && !areas.value.some((a) => a.id === areaDraft.value!.id) ? [areaDraft.value] : []))
type Corner = 'nw' | 'ne' | 'sw' | 'se'
/** The box around a zone's corners */
function boxAround(pts: [number, number][]) {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}
/** A zone of any shape with its box brought up to date */
const shaped = (a: FloorArea, points: [number, number][]): FloorArea => ({ ...a, points, ...boxAround(points) })
const rectCorners = (a: FloorArea): [number, number][] => [[a.x, a.y], [a.x + a.width, a.y], [a.x + a.width, a.y + a.height], [a.x, a.y + a.height]]
const polyPath = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x * scale.value} ${y * scale.value}`).join('') + 'Z'
function areaSvgLook(color?: string) {
  const c = color ?? 'secondary'
  return ROLES.has(c) ? { fill: `color-mix(in srgb, var(--color-${c}-container) 45%, transparent)`, stroke: `var(--color-${c})` } : { fill: `color-mix(in srgb, ${c} 18%, transparent)`, stroke: c }
}
/**
 * Where a corner being placed lands: on a wall's corner or a zone's (yours, not the one moving) within a few px, so
 * walls join end to end; else on the snapping step
 */
function snapPoint(x: number, y: number, skip?: { kind: 'wall' | 'area'; id: string | number; vertex?: number }): [number, number] {
  let best: [number, number] | null = null
  // A finger covers more than a mouse's tip: it reaches farther
  let bestD = (coarse.value ? 24 : 12) / scale.value
  const consider = (pts: [number, number][], kind: 'wall' | 'area', id: string | number | null) =>
    pts.forEach((p, i) => {
      if (skip && skip.kind === kind && skip.id === id && (skip.vertex === undefined || skip.vertex === i)) return
      const d = Math.hypot(p[0] - x, p[1] - y)
      if (d < bestD) {
        bestD = d
        best = p
      }
    })
  for (const w of walls.value) consider(w.points, 'wall', w.id)
  for (const a of areas.value) consider(a.points ?? rectCorners(a), 'area', a.id)
  // The wall or zone being drawn closes on its own corners (but not the one just placed)
  if (drawing.value) consider(drawing.value.slice(0, -1), 'wall', null)
  if (best) return [best[0], best[1]]
  // Close to the plan's edge it lands on it (in its corner, on both), and never past it: a finger can't reach the
  // screen's very edge, where the phone takes the swipe for itself
  const reach = (coarse.value ? 24 : 6) / scale.value
  const onEdge = (v: number, max: number) => (v < reach ? 0 : v > max - reach ? max : Math.min(max, Math.max(0, snap(v))))
  return [onEdge(x, props.width), onEdge(y, props.height)]
}
/** A move (dx, dy) of something whose box is `b`, cut short at the plan's edges (what already sits past one may stay) */
function keepIn(dx: number, dy: number, b: { x1: number; y1: number; x2: number; y2: number }): [number, number] {
  return [
    Math.min(Math.max(dx, Math.min(0, -b.x1)), Math.max(0, props.width - b.x2)),
    Math.min(Math.max(dy, Math.min(0, -b.y1)), Math.max(0, props.height - b.y2)),
  ]
}
/** A snapped coordinate kept inside the plan, unless it already sat outside */
const inPlan = (v: number, was: number, max: number) => (was < 0 || was > max ? v : Math.min(max, Math.max(0, v)))
const pointsBox = (pts: [number, number][]) => {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }
}
/** The segment of a line (closed: a zone's outline) nearest a point: the index to insert a corner before */
function nearestSegment(pts: [number, number][], p: { x: number; y: number }, closed: boolean) {
  let best = 1
  let bestD = Infinity
  const n = closed ? pts.length + 1 : pts.length
  for (let i = 1; i < n; i++) {
    const [ax, ay] = pts[i - 1]!
    const [bx, by] = pts[i % pts.length]!
    const len = (bx - ax) ** 2 + (by - ay) ** 2
    const t = len ? Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / len)) : 0
    const d = Math.hypot(ax + t * (bx - ax) - p.x, ay + t * (by - ay) - p.y)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}
/** Double-click on a zone: a new corner on its nearest edge (a rectangle becomes a zone of any shape) */
function onAreaDblclick(e: MouseEvent, a: FloorArea) {
  if (!props.editable || tool.value !== 'select' || a.locked) return
  e.stopPropagation()
  const p = toPlan(e)
  const pts = a.points ?? rectCorners(a)
  const at = nearestSegment(pts, p, true)
  record()
  areas.value = areas.value.map((x) => (x.id === a.id ? shaped(x, [...pts.slice(0, at), [snap(p.x), snap(p.y)], ...pts.slice(at)]) : x))
  picked.value = { kind: 'area', id: a.id, vertex: at }
}
/** Dragging a corner of a zone of any shape */
function onAreaVertexDown(e: PointerEvent, a: FloorArea, vertex: number) {
  if (!props.editable || tool.value !== 'select' || e.button !== 0 || !a.points) return
  e.stopPropagation()
  picked.value = { kind: 'area', id: a.id, vertex }
  if (a.locked) return
  const p0 = a.points[vertex]!
  follow(e, (dx, dy) => {
    const at = snapPoint(p0[0] + dx, p0[1] + dy, { kind: 'area', id: a.id, vertex })
    areaDraft.value = shaped(a, a.points!.map((p, i) => (i === vertex ? at : p)))
  }, () => {
    const d = areaDraft.value!
    areaDraft.value = null
    record()
    areas.value = areas.value.map((x) => (x.id === a.id ? d : x))
  })
}
function onAreaDown(e: PointerEvent, a: FloorArea, corner: Corner | null) {
  if (!props.editable || tool.value !== 'select' || e.button !== 0) return
  // A zone not picked is floor: a drag on it pans or selects as on the floor, a click picks it (onZoneClick). Zones
  // often cover the whole room, and one moved by every drag left no floor to work on
  if (!corner && !isPicked('area', a.id)) return
  e.stopPropagation()
  picked.value = { kind: 'area', id: a.id }
  selection.value = []
  if (a.locked) return
  if (a.points) {
    const box = pointsBox(a.points)
    follow(e, (mx, my) => {
      const [dx, dy] = keepIn(mx, my, box)
      areaDraft.value = shaped(a, a.points!.map(([x, y]) => [x + dx, y + dy]))
    }, () => {
      const d = areaDraft.value!
      areaDraft.value = null
      // Moved by whole steps, so its corners stay where they snapped
      const ox = snap(d.points![0]![0]) - d.points![0]![0]
      const oy = snap(d.points![0]![1]) - d.points![0]![1]
      record()
      areas.value = areas.value.map((x) => (x.id === a.id ? shaped(d, d.points!.map(([px, py]) => [px + ox, py + oy])) : x))
    })
    return
  }
  follow(e, (mx, my) => {
    if (!corner) {
      const [dx, dy] = keepIn(mx, my, { x1: a.x, y1: a.y, x2: a.x + a.width, y2: a.y + a.height })
      areaDraft.value = { ...a, x: a.x + dx, y: a.y + dy }
      return
    }
    // The opposite corner stays put; the one dragged stops at the plan's edge
    const min = step.value || 20
    const left = corner.includes('w')
    const top = corner[0] === 'n'
    const maxW = Math.max(a.width, left ? a.x + a.width : props.width - a.x)
    const maxH = Math.max(a.height, top ? a.y + a.height : props.height - a.y)
    const w = Math.min(maxW, Math.max(min, a.width + (left ? -mx : mx)))
    const h = Math.min(maxH, Math.max(min, a.height + (top ? -my : my)))
    areaDraft.value = { ...a, x: left ? a.x + a.width - w : a.x, y: top ? a.y + a.height - h : a.y, width: w, height: h }
  }, () => {
    const d = areaDraft.value!
    areaDraft.value = null
    record()
    areas.value = areas.value.map((x) => (x.id === a.id ? { ...d, x: snap(d.x), y: snap(d.y), width: snap(d.width) || d.width, height: snap(d.height) || d.height } : x))
  })
}
const decorDraft = shallowRef<FloorDecor | null>(null)
const shownDecor = computed(() => decor.value.map((d) => (decorDraft.value?.id === d.id ? decorDraft.value : d)))
function onDecorDown(e: PointerEvent, d: FloorDecor, resize = false) {
  if (!props.editable || tool.value !== 'select' || e.button !== 0) return
  e.stopPropagation()
  picked.value = { kind: 'decor', id: d.id }
  selection.value = []
  if (d.locked) return
  const s0 = decorSize(d)
  // Its turned box, so it stops at the plan's edges
  const rad = ((d.rotation ?? 0) * Math.PI) / 180
  const hw = (s0.w * Math.abs(Math.cos(rad)) + s0.h * Math.abs(Math.sin(rad))) / 2
  const hh = (s0.w * Math.abs(Math.sin(rad)) + s0.h * Math.abs(Math.cos(rad))) / 2
  const box = { x1: d.x - hw, y1: d.y - hh, x2: d.x + hw, y2: d.y + hh }
  follow(e, (mx, my) => {
    if (resize) return (decorDraft.value = resizedDecor(d, s0, mx, my))
    const [dx, dy] = keepIn(mx, my, box)
    decorDraft.value = { ...d, x: d.x + dx, y: d.y + dy }
  }, () => {
    const n = decorDraft.value!
    decorDraft.value = null
    record()
    decor.value = decor.value.map((x) => (x.id === d.id ? (resize ? resizedDecor(d, s0, 0, 0, Math.round(n.width!), Math.round(n.height!)) : { ...n, x: snap(n.x), y: snap(n.y) }) : x))
  })
}
/**
 * Decor resized by its corner handle, dragged by (dx, dy) on the plan: the drag is read along the item's own axes
 * (it may be turned), its corner follows the pointer and the opposite corner stays where it was. Or straight to a
 * size `w` × `h`, from the same corner
 */
function resizedDecor(d: FloorDecor, s0: { w: number; h: number }, dx: number, dy: number, w?: number, h?: number): FloorDecor {
  const rad = ((d.rotation ?? 0) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const width = w ?? steppedSize(s0.w, dx * cos + dy * sin, resizeStep.value, 10)
  const height = h ?? steppedSize(s0.h, -dx * sin + dy * cos, resizeStep.value, 6)
  // The middle moves half the growth, turned back onto the plan
  const gx = (width - s0.w) / 2
  const gy = (height - s0.h) / 2
  return { ...d, width, height, x: d.x + gx * cos - gy * sin, y: d.y + gx * sin + gy * cos }
}
/** The resize cursor that matches the corner handle's direction once the item is turned */
const RESIZE_CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize']
const resizeCursor = (deg = 0) => RESIZE_CURSORS[Math.round((((45 + deg) % 180) + 180) % 180 / 45) % 4]
/** Arrows move the picked zone, decor or wall (or the wall's picked corner) by a snapping step; Shift by five */
function nudgePicked(dx: number, dy: number) {
  const pk = picked.value!
  if (lockedPick()) return
  if (pk.kind === 'area') {
    const a = areas.value.find((x) => x.id === pk.id)
    if (a?.points) update('area', a.id, { ...shaped(a, a.points.map(([x, y], i) => (pk.vertex === undefined || i === pk.vertex ? [x + dx, y + dy] : [x, y]))) })
    else if (a) update('area', a.id, { x: a.x + dx, y: a.y + dy })
  } else if (pk.kind === 'decor') {
    const d = decor.value.find((x) => x.id === pk.id)
    if (d) update('decor', d.id, { x: d.x + dx, y: d.y + dy })
  } else {
    const w = walls.value.find((x) => x.id === pk.id)
    if (w) update('wall', w.id, { points: w.points.map(([x, y], i) => (pk.vertex === undefined || i === pk.vertex ? [x + dx, y + dy] : [x, y])) })
  }
}
const wallDraft = shallowRef<FloorWall | null>(null)
const shownWalls = computed(() => walls.value.map((w) => (wallDraft.value?.id === w.id ? wallDraft.value : w)))
const wallPath = (w: FloorWall) => w.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x * scale.value} ${y * scale.value}`).join('')
function onWallDown(e: PointerEvent, w: FloorWall, vertex = -1) {
  if (!props.editable || tool.value !== 'select' || e.button !== 0) return
  e.stopPropagation()
  picked.value = { kind: 'wall', id: w.id, ...(vertex >= 0 && { vertex }) }
  selection.value = []
  if (w.locked) return
  const box = pointsBox(w.points)
  follow(e, (mx, my) => {
    // A wall stops at the plan's edges; a corner lands on another wall's corner nearby (they join), on the plan's
    // edge, or on the step
    const [dx, dy] = keepIn(mx, my, box)
    wallDraft.value = vertex < 0
      ? { ...w, points: w.points.map(([x, y]) => [x + dx, y + dy]) }
      : { ...w, points: w.points.map((p, i) => (i === vertex ? snapPoint(p[0] + mx, p[1] + my, { kind: 'wall', id: w.id, vertex }) : p)) }
  }, () => {
    const n = wallDraft.value!
    wallDraft.value = null
    record()
    // A moved corner already sits where it snapped (maybe on another wall's corner); a moved wall steps
    walls.value = walls.value.map((x) => (x.id === w.id ? (vertex >= 0 ? n : { ...n, points: n.points.map(([x, y]) => [inPlan(snap(x), x, props.width), inPlan(snap(y), y, props.height)] as [number, number]) }) : x))
  })
}
// Drawing new walls and zones
const drawing = ref<[number, number][] | null>(null)
const hover = ref<[number, number] | null>(null)
let made = 0
const newId = (p: string) => `${p}${Date.now().toString(36)}${made++}`
/** The rectangle being dragged out on empty floor to select the tables it touches, in plan units */
const marquee = shallowRef<{ x: number; y: number; w: number; h: number } | null>(null)
/** A table's box on the plan, turned (the box around it), in plan units */
function boxOf(p: { x: number; y: number; size: FloorBox; t: FloorTable }) {
  const rad = ((rotationOf('table', p.t.id, p.t.rotation) ?? 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad))
  const sn = Math.abs(Math.sin(rad))
  const hw = (p.size.w * c + p.size.h * sn) / 2
  const hh = (p.size.w * sn + p.size.h * c) / 2
  return { x1: p.x - hw, y1: p.y - hh, x2: p.x + hw, y2: p.y + hh }
}
/**
 * With a finger every table takes touches 48px wide (TOUCH_TARGET), so the areas of small tables close together
 * overlap, and the one drawn last would take them all. Instead the table nearest the touch takes it (the one
 * touched when the touch lands on a table itself)
 */
function touched(e: { clientX: number; clientY: number }, t: FloorTable, touch: boolean): FloorTable {
  if (!touch || !coarse.value || !root.value || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return t
  const at = toPlan(e)
  let best = t
  let bestD = Infinity
  for (const p of placed.value) {
    const b = boxOf(p)
    const d = Math.hypot(Math.max(b.x1 - at.x, 0, at.x - b.x2), Math.max(b.y1 - at.y, 0, at.y - b.y2))
    if (d < bestD || (d === bestD && p.t.id === t.id)) {
      best = p.t
      bestD = d
    }
  }
  return best
}
/** Empty floor: the plan itself, its zones' and walls' layers, the background — not a table, zone, wall or decor */
const isFloor = (e: Event) => {
  const el = e.target as Element
  return el === e.currentTarget || el === viewEl.value || el === svgEl.value || el === zoneSvg.value || el.hasAttribute?.('data-floor-bg')
}
/** Drags out a rectangle from where `e` went down, selecting the tables it covers (`op`: replace, add or toggle) */
function startMarquee(e: PointerEvent, op: ReturnType<typeof marqueeOp>) {
  const p0 = toPlan(e)
  const before = selection.value
  if (op === 'replace') {
    selection.value = []
    picked.value = null
  }
  // A finger's rectangle shows from the start (a dot), so the long press is seen to have worked
  if (e.pointerType === 'touch') marquee.value = { x: p0.x, y: p0.y, w: 0, h: 0 }
  const done = () => {
    marquee.value = null
    marqueeing.value = false
  }
  marqueeing.value = true
  follow(e, (dx, dy) => {
    const box = rectFromPoints(p0, { x: p0.x + dx, y: p0.y + dy })
    marquee.value = { x: box.x, y: box.y, w: box.width, h: box.height }
    const hit = placed.value.filter((p) => {
      const b = boxOf(p)
      return marqueeHits({ x: b.x1, y: b.y1, width: b.x2 - b.x1, height: b.y2 - b.y1 }, box)
    }).map((p) => p.t.id)
    const next = resolveSelection(before, hit, op)
    if (next.length !== selection.value.length || next.some((id, i) => id !== selection.value[i])) selection.value = next
  }, () => {
    done()
    suppressClick = true
    setTimeout(() => (suppressClick = false))
  }, { tap: done, cancel: done })
}
/** True while the view is dragged by the floor (`floorDrag="pan"`): the cursor grabs */
const floorPanning = ref(false)
/** True while a rectangle is dragged out */
const marqueeing = ref(false)
/** Shift held over the plan (`floorDrag="pan"`): the cursor shows a drag would select */
const shiftHeld = ref(false)
/**
 * `floorDrag="pan"`: a drag on the floor pans (when there's anything to pan), a click deselects. With a finger, held
 * still for LONG_PRESS it turns into a rectangle that adds to the selection; moving first pans (or scrolls the page)
 */
function floorDragPan(e: PointerEvent) {
  const touch = e.pointerType === 'touch'
  const canPan = (props.zoomable || overflow.value) && pannable.value
  // A finger on a plan with nothing to pan leaves the page to scroll (touch-action): keep the browser's gesture
  if (!touch) e.preventDefault()
  stopViewAnim()
  const p0 = { ...pan.value }
  const slop = touch ? 8 : 4
  // A second finger (a pinch) takes over: letting go then neither deselects nor starts a rectangle
  const run = gestureRun
  let moved = false
  let timer = 0
  const stop = () => {
    clearTimeout(timer)
    floorPanning.value = false
    window.removeEventListener('pointermove', mv)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
  }
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId || gesture) return
    if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < slop) return
    moved = true
    clearTimeout(timer)
    if (!canPan) return
    floorPanning.value = true
    pan.value = clampPan({ x: p0.x + ev.clientX - e.clientX, y: p0.y + ev.clientY - e.clientY })
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    stop()
    if (ev.type === 'pointercancel' || run !== gestureRun) return
    if (moved) {
      suppressClick = true
      setTimeout(() => (suppressClick = false))
    } else {
      selection.value = []
      picked.value = null
    }
  }
  if (touch) {
    timer = window.setTimeout(() => {
      if (moved || gesture || run !== gestureRun) return
      stop()
      haptic('longPress')
      startMarquee(e, 'add')
    }, LONG_PRESS)
  }
  window.addEventListener('pointermove', mv)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
/**
 * The plan moves by its pan, never by scrolling: its box is `overflow: hidden`, but the browser still scrolls it to
 * bring something focused into view (a table at the edge while zoomed, Tab, scrollIntoView), and then everything in
 * it, the zoom buttons too, sits off by that much. Put back at once
 */
function unscroll(e: Event) {
  const el = e.currentTarget as HTMLElement
  if (el.scrollTop || el.scrollLeft) {
    el.scrollTop = 0
    el.scrollLeft = 0
  }
}
/** Space held over the plan: a drag anywhere pans (as in design tools) */
const spaceHeld = ref(false)
/** The pointer is over the plan: Space is ours only then (else it scrolls the page) */
let hovering = false
function onShiftKey(e: KeyboardEvent) {
  shiftHeld.value = e.shiftKey
  free.value = e.altKey && !!props.editable
  if (e.key === ' ' && (props.zoomable || overflow.value)) {
    const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')
    if (e.type === 'keyup') spaceHeld.value = false
    else if (hovering && !typing) {
      e.preventDefault()
      spaceHeld.value = true
    }
  }
}
// (Keys let go in another window never send their keyup here)
const forgetShift = () => {
  shiftHeld.value = false
  free.value = false
  spaceHeld.value = false
}
onMounted(() => {
  window.addEventListener('keydown', onShiftKey)
  window.addEventListener('keyup', onShiftKey)
  window.addEventListener('blur', forgetShift)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onShiftKey)
  window.removeEventListener('keyup', onShiftKey)
  window.removeEventListener('blur', forgetShift)
})
/** The plan's cursor while editing: crosshair to draw; with `floorDrag="pan"`, grab / grabbing, or crosshair with Shift */
const planCursor = computed(() => {
  if (spaceHeld.value && pannable.value) return floorPanning.value ? 'cursor-grabbing' : 'cursor-grab'
  if (!props.editable) return undefined
  if (tool.value !== 'select') return 'cursor-crosshair'
  if (props.floorDrag !== 'pan') return undefined
  if (floorPanning.value) return 'cursor-grabbing'
  if (shiftHeld.value || marqueeing.value) return 'cursor-crosshair'
  return (props.zoomable || overflow.value) && pannable.value ? 'cursor-grab' : undefined
})
/** Space + drag pans from anywhere, over tables too: caught before what's under the pointer takes it */
function onPlanPointerCapture(e: PointerEvent) {
  if (!spaceHeld.value || e.button !== 0 || gesture || !(props.zoomable || overflow.value) || !pannable.value) return
  e.stopPropagation()
  floorPanning.value = true
  startPan(e, () => (floorPanning.value = false))
}
function onPlanPointer(e: PointerEvent) {
  // The second finger of a pinch only zooms
  if (gesture) return
  // A zone that isn't picked counts as floor (onAreaDown let it through)
  const floor = isFloor(e) || (props.editable && !!(e.target as Element).closest?.('[data-floor-zone]'))
  const onTable = !!(e.target as Element).closest?.('[data-floor-table]')
  // As a canvas: a drag on the floor pans, Shift (or Ctrl / ⌘) + drag or a finger's long press selects. With nothing
  // to pan (the whole plan in view) a mouse drag selects with fitDragSelect
  if (props.editable && props.floorDrag === 'pan' && tool.value === 'select' && floor && e.button === 0) {
    const canPan = (props.zoomable || overflow.value) && pannable.value
    if (e.pointerType !== 'touch' && (e.shiftKey || e.ctrlKey || e.metaKey || (!canPan && props.fitDragSelect))) startMarquee(e, marqueeOp(e))
    else floorDragPan(e)
    return
  }
  // Panning: the middle button anywhere; on empty floor (or, outside editing, on a table) once zoomed in or drawn at
  // minScale, outside editing or with a finger picking (while drawing, one finger draws and two pan)
  if ((props.zoomable || overflow.value) && (e.button === 1 || (e.button === 0 && pannable.value && (floor || (!props.editable && onTable && !props.transferable)) && (!props.editable || (e.pointerType === 'touch' && tool.value === 'select'))))) {
    startPan(e)
    return
  }
  if (!props.editable) return
  if (tool.value === 'select') {
    if (!floor) return
    const adding = e.shiftKey || e.ctrlKey || e.metaKey
    if (!adding) {
      selection.value = []
      picked.value = null
    }
    // A mouse or a pen drags out a rectangle (a finger scrolls, or holds a table down to add it)
    if (e.pointerType === 'touch' || e.button !== 0) return
    // Shift adds to the selection, Ctrl / ⌘ toggles what the box covers (MSelectionBox's and MFlow's rules)
    startMarquee(e, marqueeOp(e))
    return
  }
  const p = toPlan(e)
  if (tool.value === 'wall' || tool.value === 'polygon') {
    if (e.button !== 0) return
    const at = snapPoint(p.x, p.y)
    if (e.pointerType === 'touch') return drawByFinger(e, p, at)
    placeCorner(at)
    return
  }
  const at = snapPoint(p.x, p.y)
  const id = newId('area')
  areaDraft.value = { id, x: at[0], y: at[1], width: 0, height: 0 }
  follow(e, (mx, my) => {
    // The far corner stops at the plan's edge, and lands on it nearby
    const [ex, ey] = snapPoint(at[0] + mx, at[1] + my)
    const dx = ex - at[0]
    const dy = ey - at[1]
    areaDraft.value = { id, x: Math.min(at[0], at[0] + dx), y: Math.min(at[1], at[1] + dy), width: Math.abs(dx), height: Math.abs(dy) }
  }, () => {
    const d = areaDraft.value!
    areaDraft.value = null
    if (d.width > 10 && d.height > 10) {
      record()
      areas.value = [...areas.value, { ...d, x: snap(d.x), y: snap(d.y), width: snap(d.width) || d.width, height: snap(d.height) || d.height }]
      picked.value = { kind: 'area', id }
    }
  })
}
const samePoint = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1]
/**
 * A corner of the wall or zone being drawn. A zone closes when its first corner is placed again; placing the last
 * corner again ends what's drawn (a double-click does the same with a mouse, a second tap there with a finger)
 */
function placeCorner(at: [number, number]) {
  const pts = drawing.value
  if (pts) {
    const n = distinct(pts).length
    if (tool.value === 'polygon' && n >= 3 && samePoint(at, pts[0]!)) return finishWall()
    if (n >= (tool.value === 'polygon' ? 3 : 2) && samePoint(at, pts[pts.length - 1]!)) return finishWall()
  }
  drawing.value = [...(pts ?? [at]), at]
}
/**
 * A finger draws where it lifts, not where it lands: while it's down the next side follows it (snapped, as a mouse's
 * hover shows it), so it can be put right before it counts, also on a corner the finger itself covers. A tap places a
 * corner where it is; a second finger (a pinch) drops what this one was doing
 */
function drawByFinger(e: PointerEvent, p: { x: number; y: number }, at: [number, number]) {
  const fresh = !drawing.value
  if (fresh) drawing.value = [at]
  hover.value = at
  follow(e, (dx, dy) => (hover.value = snapPoint(p.x + dx, p.y + dy)), () => {
    const h = hover.value
    hover.value = null
    if (drawing.value && h) placeCorner(h)
  }, {
    // The first tap is the first corner, already down
    tap: () => {
      hover.value = null
      if (!fresh) placeCorner(at)
    },
    cancel: () => {
      hover.value = null
      if (fresh) drawing.value = null
    },
  })
}
function onPlanMove(e: PointerEvent) {
  if (e.pointerType !== 'touch') pointerPlan = toPlan(e)
  // A finger's preview is its drag's
  if (drawing.value && e.pointerType !== 'touch') {
    const p = toPlan(e)
    hover.value = snapPoint(p.x, p.y)
  }
}
/** Corners without one repeated right after itself (a double-click places the last one twice) */
const distinct = (pts: [number, number][]) => pts.filter((p, i, a) => !i || p[0] !== a[i - 1]![0] || p[1] !== a[i - 1]![1])
/** Ends what's being drawn: a wall (two corners or more) or, with the polygon tool, a zone (three or more) */
function finishWall() {
  let pts = drawing.value ? distinct(drawing.value) : null
  drawing.value = null
  hover.value = null
  if (!pts) return
  if (tool.value === 'polygon') {
    // Closing on the first corner doesn't repeat it
    const [f, l] = [pts[0]!, pts[pts.length - 1]!]
    if (pts.length > 1 && f[0] === l[0] && f[1] === l[1]) pts = pts.slice(0, -1)
    if (pts.length < 3) return
    const id = newId('area')
    record()
    areas.value = [...areas.value, shaped({ id, x: 0, y: 0, width: 0, height: 0 }, pts)]
    picked.value = { kind: 'area', id }
    return
  }
  if (pts.length > 1) {
    record()
    walls.value = [...walls.value, { id: newId('wall'), points: pts }]
  }
}
function onPlanKey(e: KeyboardEvent) {
  if (drawing.value && (e.key === 'Enter' || e.key === 'Escape')) {
    e.preventDefault()
    if (e.key === 'Enter') finishWall()
    else drawing.value = null
    return
  }
  // Keys typed into a field of yours (a slot, an overlay) are its own
  if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  // Zoom: + / − about the middle, 0 the whole plan (also in service)
  if (props.zoomable && !mod && !e.altKey) {
    const z = e.key === '+' || e.key === '=' ? 1.5 : e.key === '-' || e.key === '_' ? 1 / 1.5 : 0
    if (z) {
      e.preventDefault()
      zoomBy(z)
      return
    }
    if (e.key === '0') {
      e.preventDefault()
      recenter()
      return
    }
  }
  if (!props.editable) return
  // Tools: V select, W wall, Z zone, P zone of any shape (not while drawing one)
  const toolKey = ({ v: 'select', w: 'wall', z: 'area', p: 'polygon' } as Record<string, FloorTool>)[key]
  if (toolKey && !mod && !e.altKey && !e.shiftKey && !drawing.value) {
    e.preventDefault()
    tool.value = toolKey
    return
  }
  if (e.key === 'Escape' && (selection.value.length || picked.value)) {
    e.preventDefault()
    e.stopPropagation()
    selection.value = []
    picked.value = null
    return
  }
  if (mod && key === 'a' && tool.value === 'select') {
    e.preventDefault()
    selectAll()
    return
  }
  if (mod && key === 'c') {
    if (copy()) e.preventDefault()
    return
  }
  if (mod && key === 'v' && floorClipboard) {
    e.preventDefault()
    paste()
    return
  }
  if (!mod && !e.altKey && key === 'r' && tool.value === 'select') {
    if (rotateSelected(e.shiftKey ? -15 : 15)) e.preventDefault()
    return
  }
  if (mod && key === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
    return
  }
  if (mod && key === 'y') {
    e.preventDefault()
    redo()
    return
  }
  if (mod && key === 'd') {
    e.preventDefault()
    duplicate()
    return
  }
  const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
  if (dir && picked.value && tool.value === 'select') {
    e.preventDefault()
    const by = (step.value || 1) * (e.shiftKey ? 5 : 1)
    nudgePicked(dir[0]! * by, dir[1]! * by)
    return
  }
  if (e.key !== 'Delete' && e.key !== 'Backspace') return
  if (!picked.value && !selection.value.length) return
  e.preventDefault()
  removeSelected()
}
/** The picked zone, wall or decor is locked */
function lockedPick() {
  const pk = picked.value
  if (!pk) return false
  const list: { id: string | number; locked?: boolean }[] = pk.kind === 'area' ? areas.value : pk.kind === 'wall' ? walls.value : decor.value
  return !!list.find((x) => x.id === pk.id)?.locked
}
function removeSelected() {
  if (!picked.value) {
    const ids = selection.value.filter((id) => !tables.value.find((t) => t.id === id)?.locked)
    if (ids.length) removeTables(ids)
    return
  }
  const { kind, id, vertex } = picked.value
  if (lockedPick()) return
  record()
  if (kind === 'area') {
    const a = areas.value.find((x) => x.id === id)
    // A picked corner of a zone of any shape goes (it keeps at least three)
    if (a?.points && vertex !== undefined && a.points.length > 3) {
      areas.value = areas.value.map((x) => (x.id === id ? shaped(x, x.points!.filter((_, i) => i !== vertex)) : x))
      picked.value = { kind: 'area', id }
      return
    }
    areas.value = areas.value.filter((x) => x.id !== id)
  }
  if (kind === 'wall') {
    const w = walls.value.find((x) => x.id === id)
    // A picked corner goes (a wall keeps at least two); otherwise the whole wall
    if (w && vertex !== undefined && w.points.length > 2) {
      walls.value = walls.value.map((x) => (x.id === id ? { ...x, points: x.points.filter((_, i) => i !== vertex) } : x))
      picked.value = { kind: 'wall', id }
      return
    }
    walls.value = walls.value.filter((x) => x.id !== id)
  }
  if (kind === 'decor') decor.value = decor.value.filter((d) => d.id !== id)
  picked.value = null
}
const svgEl = ref<SVGSVGElement>()
const zoneSvg = ref<SVGSVGElement>()
const viewEl = ref<HTMLElement>()
/** Removes tables (and takes them out of their merges; a merge left with one table goes) */
function removeTables(ids: (string | number)[]) {
  record()
  tables.value = tables.value.filter((t) => !ids.includes(t.id))
  merges.value = merges.value.map((m) => ({ ...m, tables: m.tables.filter((x) => !ids.includes(x)) })).filter((m) => m.tables.length > 1)
  selection.value = []
}
/** A copy of the selected tables, or of the picked zone or decor, a grid step or two away */
function duplicate() {
  const off = Math.max(20, (props.grid || 10) * 2)
  if (selection.value.length) {
    const toff = props.cellSize || off
    // Past it, or back the other way when it would leave the plan
    const by = (v: number, half: number, max: number) => (v + toff + half <= max ? v + toff : v - toff)
    const copies = tables.value.filter((t) => selection.value.includes(t.id)).map((t) => {
      const sz = sizeOf(t)
      return { ...t, id: newId('table'), ...clamp(t, by(t.x, sz.w / 2, props.width), by(t.y, sz.h / 2, props.height)), status: undefined, badge: undefined }
    })
    record()
    tables.value = [...tables.value, ...copies]
    selection.value = copies.map((t) => t.id)
    return
  }
  const pk = picked.value
  if (pk?.kind === 'area') {
    const a = areas.value.find((x) => x.id === pk.id)
    if (!a) return
    // Inside the plan: back up and to the left when there's no room past it
    const dx = a.x + a.width + off <= props.width ? off : Math.max(-a.x, -off)
    const dy = a.y + a.height + off <= props.height ? off : Math.max(-a.y, -off)
    const c: FloorArea = a.points ? shaped({ ...a, id: newId('area') }, a.points.map(([x, y]) => [x + dx, y + dy])) : { ...a, id: newId('area'), x: a.x + dx, y: a.y + dy }
    record()
    areas.value = [...areas.value, c]
    picked.value = { kind: 'area', id: c.id }
  } else if (pk?.kind === 'decor') {
    const d = decor.value.find((x) => x.id === pk.id)
    if (!d) return
    const s = decorSize(d)
    const inside = (v: number, half: number, max: number) => (v + off + half <= max ? v + off : Math.max(half, v - off))
    const c = { ...d, id: newId('decor'), x: inside(d.x, s.w / 2, props.width), y: inside(d.y, s.h / 2, props.height) }
    record()
    decor.value = [...decor.value, c]
    picked.value = { kind: 'decor', id: c.id }
  }
}
// ── Rotating a table or a decor item by its handle (15° steps; Shift: free) ──
const rotateDraft = shallowRef<{ id: string | number; kind: 'table' | 'decor'; deg: number } | null>(null)
function onRotateDown(e: PointerEvent, kind: 'table' | 'decor', id: string | number, cx: number, cy: number) {
  if (!props.editable || e.button !== 0) return
  e.stopPropagation()
  e.preventDefault()
  const r = root.value!.getBoundingClientRect()
  const angle = (ev: PointerEvent) => (Math.atan2(ev.clientY - (r.top + pan.value.y + cy * scale.value), ev.clientX - (r.left + pan.value.x + cx * scale.value)) * 180) / Math.PI + 90
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    let deg = ((angle(ev) % 360) + 360) % 360
    if (!ev.shiftKey) deg = Math.round(deg / 15) * 15 % 360
    rotateDraft.value = { id, kind, deg }
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    window.removeEventListener('pointermove', mv)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    const d = rotateDraft.value
    rotateDraft.value = null
    if (!d) return
    record()
    if (kind === 'table') tables.value = tables.value.map((t) => (t.id === id ? { ...t, rotation: d.deg } : t))
    else decor.value = decor.value.map((x) => (x.id === id ? { ...x, rotation: d.deg } : x))
  }
  window.addEventListener('pointermove', mv)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
const canRotate = (kind: 'table' | 'decor') => props.rotatable === true || (Array.isArray(props.rotatable) && props.rotatable.includes(kind))
const rotationOf = (kind: 'table' | 'decor', id: string | number, base?: number) => (rotateDraft.value?.kind === kind && rotateDraft.value.id === id ? rotateDraft.value.deg : base ?? 0)

/**
 * Merges tables (the selection by default, with what they're already merged with) into one group. `canMerge` can
 * refuse (the `merge-refused` event says why). Returns the merge, or null.
 */
function merge(ids: (string | number)[] = selection.value, label?: string): FloorMerge | null {
  const all = [...new Set(ids.flatMap((id) => merges.value.find((m) => m.tables.includes(id))?.tables ?? [id]))]
  if (all.length < 2) return null
  const ok = props.canMerge?.(all) ?? true
  if (ok !== true) {
    emit('merge-refused', all, typeof ok === 'string' ? ok : '')
    return null
  }
  const name = label ?? all.map((id) => tables.value.find((t) => t.id === id)?.label ?? id).join(' + ')
  const m: FloorMerge = { id: newId('merge'), tables: all, label: name }
  record()
  merges.value = [...merges.value.filter((x) => !x.tables.some((id) => all.includes(id))), m]
  selection.value = []
  emit('merge', m)
  return m
}
/** Splits a merge (by its id, or the one a table is in) back into its tables */
function split(idOrTable: string | number) {
  const m = merges.value.find((x) => x.id === idOrTable) ?? merges.value.find((x) => x.tables.includes(idOrTable))
  if (!m) return
  record()
  merges.value = merges.value.filter((x) => x !== m)
  emit('split', m)
}
// ── The context the toolbar, the inspector and your own controls work through ──
let lastEdit = { key: '', at: 0 }
function update(kind: FloorItemKind, id: string | number, patch: Record<string, unknown>) {
  // Typing a label or dragging a slider is one undo step, not one per keystroke
  const key = `${kind}:${id}:${Object.keys(patch).sort().join()}`
  const now = performance.now()
  if (key !== lastEdit.key || now - lastEdit.at > 1000) record()
  lastEdit = { key, at: now }
  const apply = <T extends { id: string | number }>(list: T[]) => list.map((x) => (x.id === id ? { ...x, ...patch } : x))
  // A table's patch is in your units (cells, a corner): applied to your list as it is
  if (kind === 'table') outerTables.value = apply(outerTables.value)
  else if (kind === 'area') areas.value = apply(areas.value)
  else if (kind === 'wall') walls.value = apply(walls.value)
  else decor.value = apply(decor.value)
}
function addTable(t: Partial<FloorTable> = {}): FloorTable {
  const n = Math.max(0, ...tables.value.map((x) => Number(x.label)).filter((x) => Number.isFinite(x))) + 1
  const draft: FloorTable = { id: newId('table'), label: String(n), x: 0, y: 0, shape: 'square', seats: 4, ...t }
  // A position given is in your units; otherwise the plan's middle
  const at = toInner(draft)
  const table: FloorTable = { ...draft, x: t.x !== undefined ? at.x : snapTable(props.width / 2), y: t.y !== undefined ? at.y : snapTable(props.height / 2) }
  record()
  tables.value = [...tables.value, table]
  selection.value = [table.id]
  picked.value = null
  return outerOf(table)
}
function addDecor(kind: string, d: Partial<FloorDecor> = {}): FloorDecor {
  const item: FloorDecor = { id: newId('decor'), kind, x: snap(props.width / 2), y: snap(props.height / 2), ...(kinds.value[kind]?.shape === 'text' && { label: kinds.value[kind]?.label ?? kind }), ...d }
  record()
  decor.value = [...decor.value, item]
  picked.value = { kind: 'decor', id: item.id }
  selection.value = []
  return item
}
// ── Service: emphasizing tables, finding one, the keyboard between them, a menu on one ──
/** Dimmed: there's a highlight and this table isn't in it */
const dimmed = (id: string | number) => !!highlight.value?.length && !highlight.value.includes(id)
const tableEl = (id: string | number) =>
  [...(root.value?.querySelectorAll<HTMLElement>('[data-floor-table]') ?? [])].find((el) => el.dataset.floorTable === String(id))
/** The table a short pulse points out (focusTable) */
const pulse = ref<string | number | null>(null)
let pulseTimer = 0
onBeforeUnmount(() => clearTimeout(pulseTimer))
/**
 * Points a table out: zoomed in on it (with `zoomable`; to `zoom`, or at least 2×), a pulse around it, and the focus.
 * Gives it back as you keep it, or null when there's no such table
 */
async function focusTable(id: string | number, opts: { zoom?: number } = {}): Promise<FloorTable | null> {
  const t = tables.value.find((x) => x.id === id)
  if (!t) return null
  if (props.zoomable) centerOn(t.x, t.y, opts.zoom ?? Math.max(zoomed.value, Math.min(2, props.maxZoom)))
  else if (overflow.value && outOfView(t.id)) centerOn(t.x, t.y)
  // Off and on again, so a second call replays it
  pulse.value = null
  await nextTick()
  pulse.value = id
  clearTimeout(pulseTimer)
  pulseTimer = window.setTimeout(() => (pulse.value = null), 1700)
  activeId.value = id
  tableEl(id)?.focus({ preventScroll: true })
  return outerOf(t)
}
/** Outside editing the tables are one stop in the tab order (the last one focused); arrows go from table to table */
const activeId = ref<string | number | null>(null)
const readingOrder = computed(() => [...placed.value].sort((a, b) => a.y - b.y || a.x - b.x).map((p) => p.t.id))
const tabStop = computed(() => {
  const ids = readingOrder.value
  if (activeId.value !== null && ids.includes(activeId.value)) return activeId.value
  return selection.value.find((id) => ids.includes(id)) ?? ids[0] ?? null
})
/** The nearest table the way an arrow points: ahead of this one, the straightest ahead winning */
function nearestTable(from: string | number, dx: number, dy: number) {
  const a = placed.value.find((p) => p.t.id === from)
  if (!a) return null
  let best: string | number | null = null
  let score = Infinity
  for (const p of placed.value) {
    if (p.t.id === from) continue
    const vx = p.x - a.x
    const vy = p.y - a.y
    const ahead = vx * dx + vy * dy
    if (ahead <= 1) continue
    const aside = Math.abs(vx * dy - vy * dx)
    const sc = ahead + aside * 2
    if (sc < score) {
      score = sc
      best = p.t.id
    }
  }
  return best
}
/**
 * Whether a table is out of the view: zoomed in, its middle (as before minScale); drawn at minScale only, any part of
 * it
 */
function outOfView(id: string | number) {
  const p = placed.value.find((x) => x.t.id === id)
  if (!p) return false
  const { w, h } = viewSize()
  const k = scale.value
  const b = zoomed.value > 1 ? { x1: p.x, y1: p.y, x2: p.x, y2: p.y } : boxOf(p)
  return b.x1 * k + pan.value.x < -0.5 || b.y1 * k + pan.value.y < -0.5 || b.x2 * k + pan.value.x > w + 0.5 || b.y2 * k + pan.value.y > h + 0.5
}
function focusOn(id: string | number) {
  activeId.value = id
  const p = placed.value.find((x) => x.t.id === id)
  // Zoomed in (or drawn at minScale), a table off screen comes into view
  if (p && pannable.value && outOfView(id)) centerOn(p.x, p.y)
  tableEl(id)?.focus({ preventScroll: true })
}
const instance = getCurrentInstance()
let lastTablePointer = ''
function onTableContextMenu(e: MouseEvent, t: FloorTable) {
  // A finger held on a table carries it (transferable) or adds it to the selection (editing): no menu then
  const touch = lastTablePointer === 'touch' || (e as PointerEvent).pointerType === 'touch'
  t = touched(e, t, touch)
  if (props.transferable && !props.editable) e.preventDefault()
  if (touch && (props.editable || props.transferable)) return
  if (!instance?.vnode.props?.onTableContextmenu) return
  e.preventDefault()
  emit('table-contextmenu', outerOf(t), e)
}
/** Tables and seats per status, seats taken */
const stats = computed<FloorPlanStats>(() => {
  const byStatus: FloorPlanStats['byStatus'] = Object.fromEntries(Object.keys(statuses.value).map((k) => [k, { tables: 0, seats: 0, ids: [] }]))
  // A table without a status is drawn as a plain one: it counts as the status that looks plain (color 'surface')
  const plain = Object.keys(statuses.value).find((k) => statuses.value[k]!.color === 'surface')
  let seats = 0
  let taken = 0
  for (const t of outerTables.value) {
    const n = t.seats ?? 0
    seats += n
    taken += t.activeSeats?.length ?? 0
    const key = t.status ?? plain
    if (key) {
      const b = (byStatus[key] ??= { tables: 0, seats: 0, ids: [] })
      b.tables++
      b.seats += n
      b.ids.push(t.id)
    }
  }
  return { tables: outerTables.value.length, seats, taken, byStatus }
})

// ── Editing: lining tables up, copy and paste, turning by keys ──
const boxesOf = (ids: (string | number)[]) => placed.value.filter((p) => ids.includes(p.t.id)).map((p) => ({ p, b: boxOf(p) }))
/** Lines tables up by an edge or their centers (their turned boxes); locked ones stay, and count as where to line up */
function alignTables(edge: FloorAlign, ids: (string | number)[] = selection.value) {
  const list = boxesOf(ids)
  if (list.length < 2) return
  const x1 = Math.min(...list.map((i) => i.b.x1))
  const x2 = Math.max(...list.map((i) => i.b.x2))
  const y1 = Math.min(...list.map((i) => i.b.y1))
  const y2 = Math.max(...list.map((i) => i.b.y2))
  const next = new Map<string | number, { x: number; y: number }>()
  for (const { p, b } of list) {
    if (p.t.locked) continue
    const dx = edge === 'left' ? x1 - b.x1 : edge === 'right' ? x2 - b.x2 : edge === 'center' ? (x1 + x2) / 2 - (b.x1 + b.x2) / 2 : 0
    const dy = edge === 'top' ? y1 - b.y1 : edge === 'bottom' ? y2 - b.y2 : edge === 'middle' ? (y1 + y2) / 2 - (b.y1 + b.y2) / 2 : 0
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) next.set(p.t.id, clamp(p.t, p.t.x + dx, p.t.y + dy))
  }
  if (next.size) commitMoves(next)
}
/** Spaces three or more tables evenly along an axis (equal gaps between their boxes); the outermost two stay */
function distribute(axis: 'x' | 'y', ids: (string | number)[] = selection.value) {
  const list = boxesOf(ids)
  if (list.length < 3) return
  const lo = (b: { x1: number; y1: number }) => (axis === 'x' ? b.x1 : b.y1)
  const hi = (b: { x2: number; y2: number }) => (axis === 'x' ? b.x2 : b.y2)
  list.sort((a, b) => lo(a.b) + hi(a.b) - (lo(b.b) + hi(b.b)))
  const start = lo(list[0]!.b)
  const total = list.reduce((sum, i) => sum + hi(i.b) - lo(i.b), 0)
  const gap = (hi(list[list.length - 1]!.b) - start - total) / (list.length - 1)
  const next = new Map<string | number, { x: number; y: number }>()
  let at = start
  for (const { p, b } of list) {
    const d = at - lo(b)
    if (Math.abs(d) > 1e-6 && !p.t.locked) next.set(p.t.id, clamp(p.t, axis === 'x' ? p.t.x + d : p.t.x, axis === 'y' ? p.t.y + d : p.t.y))
    at += hi(b) - lo(b) + gap
  }
  if (next.size) commitMoves(next)
}
/** Where the pointer is on the plan (plan units), for Ctrl+V; null once it leaves */
let pointerPlan: { x: number; y: number } | null = null
const forgetPointer = () => {
  pointerPlan = null
  hovering = false
}
/** Copies the selected tables, or the picked zone or decor (also Ctrl+C); false when nothing is picked */
function copy(): boolean {
  if (selection.value.length) {
    floorClipboard = { tables: tables.value.filter((t) => selection.value.includes(t.id)), decor: [], areas: [] }
    return true
  }
  const pk = picked.value
  const d = pk?.kind === 'decor' ? decor.value.find((x) => x.id === pk.id) : undefined
  const a = pk?.kind === 'area' ? areas.value.find((x) => x.id === pk.id) : undefined
  if (!d && !a) return false
  floorClipboard = { tables: [], decor: d ? [d] : [], areas: a ? [a] : [] }
  return true
}
/**
 * Pastes what was copied (also Ctrl+V), centered on `at` (plan units; default where the pointer is, else a little past
 * the originals) and snapped; picks it. Pasted tables have no status, badge or taken seats
 */
function paste(at?: { x: number; y: number }) {
  const c = floorClipboard
  if (!c || !(c.tables.length || c.decor.length || c.areas.length)) return
  const boxes = [
    ...c.tables.map((t) => boxOf({ t, x: t.x, y: t.y, size: sizeOf(t) })),
    ...c.decor.map((d) => ({ x1: d.x - decorSize(d).w / 2, y1: d.y - decorSize(d).h / 2, x2: d.x + decorSize(d).w / 2, y2: d.y + decorSize(d).h / 2 })),
    ...c.areas.map((a) => ({ x1: a.x, y1: a.y, x2: a.x + a.width, y2: a.y + a.height })),
  ]
  const cx = (Math.min(...boxes.map((b) => b.x1)) + Math.max(...boxes.map((b) => b.x2))) / 2
  const cy = (Math.min(...boxes.map((b) => b.y1)) + Math.max(...boxes.map((b) => b.y2))) / 2
  const off = props.cellSize || Math.max(20, (props.grid || 10) * 2)
  const to = at ?? pointerPlan ?? { x: cx + off, y: cy + off }
  const dx = to.x - cx
  const dy = to.y - cy
  const inPlanX = (v: number, half: number) => Math.min(props.width - half, Math.max(half, v))
  const inPlanY = (v: number, half: number) => Math.min(props.height - half, Math.max(half, v))
  const newTables = c.tables.map((t) => {
    const p = snapTableAt(t, t.x + dx, t.y + dy)
    return { ...t, id: newId('table'), ...clamp(t, p.x, p.y), status: undefined, badge: undefined, activeSeats: undefined }
  })
  const newDecor = c.decor.map((d) => ({ ...d, id: newId('decor'), x: inPlanX(snap(d.x + dx), decorSize(d).w / 2), y: inPlanY(snap(d.y + dy), decorSize(d).h / 2) }))
  const newAreas = c.areas.map((a) => {
    const ox = Math.min(props.width - a.width - a.x, Math.max(-a.x, snap(dx)))
    const oy = Math.min(props.height - a.height - a.y, Math.max(-a.y, snap(dy)))
    return a.points ? shaped({ ...a, id: newId('area') }, a.points.map(([x, y]) => [x + ox, y + oy])) : { ...a, id: newId('area'), x: a.x + ox, y: a.y + oy }
  })
  record()
  if (newTables.length) tables.value = [...tables.value, ...newTables]
  if (newDecor.length) decor.value = [...decor.value, ...newDecor]
  if (newAreas.length) areas.value = [...areas.value, ...newAreas]
  if (newTables.length) {
    selection.value = newTables.map((t) => t.id)
    picked.value = null
  } else {
    selection.value = []
    picked.value = newDecor[0] ? { kind: 'decor', id: newDecor[0].id } : { kind: 'area', id: newAreas[0]!.id }
  }
}
/** Selects every table (also Ctrl+A while editing) */
function selectAll() {
  picked.value = null
  selection.value = tables.value.map((t) => t.id)
}
/** Turns the selected tables, or the picked decor, by `deg` (also R, Shift+R: 15° either way); locked ones stay */
function rotateSelected(deg: number): boolean {
  const turned = (r = 0) => (((r + deg) % 360) + 360) % 360
  if (selection.value.length) {
    if (!canRotate('table')) return false
    const ids = selection.value.filter((id) => !tables.value.find((t) => t.id === id)?.locked)
    if (!ids.length) return false
    record()
    tables.value = tables.value.map((t) => (ids.includes(t.id) ? { ...t, rotation: turned(t.rotation) } : t))
    return true
  }
  const pk = picked.value
  const d = pk?.kind === 'decor' ? decor.value.find((x) => x.id === pk.id) : undefined
  if (!d || d.locked || !canRotate('decor')) return false
  record()
  decor.value = decor.value.map((x) => (x.id === d.id ? { ...x, rotation: turned(x.rotation) } : x))
  return true
}

// ── Guides: a dragged table lines up with the others ──
/** The guide lines shown while dragging, in plan units */
const guideLines = shallowRef<{ x1: number; y1: number; x2: number; y2: number }[]>([])
/** The axes a guide took over from the grid, for the drop */
let guided = { x: false, y: false }
/** Moves the dragged tables (`next`, plan units) onto the nearest line up within a few pixels, and draws the guides */
function applyGuides(next: Map<string | number, { x: number; y: number }>) {
  guided = { x: false, y: false }
  if (!props.guides || props.cellSize || !next.size) {
    if (guideLines.value.length) guideLines.value = []
    return
  }
  const byId = new Map(tables.value.map((t) => [t.id, t]))
  const boxNow = () => {
    const bs = [...next].map(([id, p]) => boxOf({ t: byId.get(id)!, x: p.x, y: p.y, size: sizeOf(byId.get(id)!) }))
    return { x1: Math.min(...bs.map((b) => b.x1)), y1: Math.min(...bs.map((b) => b.y1)), x2: Math.max(...bs.map((b) => b.x2)), y2: Math.max(...bs.map((b) => b.y2)) }
  }
  const others = placed.value.filter((p) => !next.has(p.t.id)).map((p) => boxOf(p))
  const thr = 6 / scale.value
  const xs = (b: { x1: number; x2: number }) => [b.x1, (b.x1 + b.x2) / 2, b.x2]
  const ys = (b: { y1: number; y2: number }) => [b.y1, (b.y1 + b.y2) / 2, b.y2]
  const nearest = (mine: number[], theirs: number[][]) => {
    let best = Infinity
    for (const m of mine) for (const o of theirs.flat()) if (Math.abs(o - m) <= thr && Math.abs(o - m) < Math.abs(best)) best = o - m
    return best
  }
  const g0 = boxNow()
  const sx = nearest(xs(g0), others.map(xs))
  const sy = nearest(ys(g0), others.map(ys))
  for (const [id, p] of next) {
    const t = byId.get(id)!
    next.set(id, clamp(t, Number.isFinite(sx) ? p.x + sx : p.x, Number.isFinite(sy) ? p.y + sy : p.y))
  }
  guided = { x: Number.isFinite(sx), y: Number.isFinite(sy) }
  const g = boxNow()
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = []
  for (const o of others) {
    if (guided.x) for (const v of xs(o)) if (xs(g).some((m) => Math.abs(m - v) < 0.01)) lines.push({ x1: v, x2: v, y1: Math.min(g.y1, o.y1), y2: Math.max(g.y2, o.y2) })
    if (guided.y) for (const v of ys(o)) if (ys(g).some((m) => Math.abs(m - v) < 0.01)) lines.push({ y1: v, y2: v, x1: Math.min(g.x1, o.x1), x2: Math.max(g.x2, o.x2) })
  }
  guideLines.value = lines
}

const context: FloorPlanContext = {
  // In your units, as you keep them
  tables: outerTables,
  areas,
  walls,
  decor,
  merges,
  selection,
  picked,
  tool,
  editable: computed(() => props.editable),
  drawingWall: computed(() => !!drawing.value),
  finishWall,
  cancelWall: () => {
    drawing.value = null
    hover.value = null
  },
  kinds,
  tableSize: (t: FloorTable) => sizeOf(t),
  measure: computed(() => props.measure),
  statuses,
  size: computed(() => ({ width: props.width, height: props.height })),
  canUndo: computed(() => past.value.length > 0 || !!drawing.value),
  canRedo: computed(() => future.value.length > 0),
  undo,
  redo,
  addTable,
  addDecor,
  update: update as FloorPlanContext['update'],
  removeSelected,
  removeTables,
  duplicate,
  merge,
  split,
  align: alignTables,
  distribute,
  highlight,
  stats,
  zoom: zoomed,
  zoomable: computed(() => !!props.zoomable),
  canZoomIn: computed(() => !!props.zoomable && zoomed.value < props.maxZoom),
  canZoomOut: computed(() => !!props.zoomable && zoomed.value > fitZoom.value + 1e-3),
  canFit: computed(() => pannable.value),
  zoomIn: () => zoomBy(1.5),
  zoomOut: () => zoomBy(1 / 1.5),
  fitView: recenter,
  fullscreen: computed(() => !!fullscreen.value),
  toggleFullscreen,
}
provide(FLOOR_PLAN_KEY, context)
/** What #zoom-controls gets, to draw controls of your own */
const zoomScope = computed(() => ({
  zoom: zoomed.value,
  fullscreen: fullscreen.value,
  toggleFullscreen,
  canZoomIn: context.canZoomIn.value,
  canZoomOut: context.canZoomOut.value,
  canFit: context.canFit.value,
  zoomIn: context.zoomIn,
  zoomOut: context.zoomOut,
  fitView: context.fitView,
}))

defineExpose({
  /** Everything above and more, for MFloorPlanToolbar / MFloorPlanInspector outside the plan (`:plan="plan"`) */
  context,
  addTable,
  addDecor,
  update,
  removeSelected,
  /** Merge tables (default: the selection) / split a merge (by its id or a table's) */
  merge,
  split,
  /** Undo / redo the plan's own edits (also Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y) */
  undo,
  redo,
  canUndo: computed(() => past.value.length > 0 || !!drawing.value),
  canRedo: computed(() => future.value.length > 0),
  /** Copy the selected tables, or the picked zone or decor (also Ctrl+D) */
  duplicate,
  /** Remove tables, taking them out of their merges (Delete does it for the selection) */
  removeTables,
  /**
   * Zoom (with `zoomable`): to a level, keeping the plan point under (px, py) in place (at once; `animate`, the 4th
   * argument, springs there as the + / − buttons do); and centering on a plan point, zooming to `z` if given (animated)
   */
  zoomTo,
  centerOn,
  /** The plan as a standalone SVG string, or a PNG Blob (`pixelRatio` px per plan unit) */
  toSVG,
  toPNG,
  /** Points a table out: zoomed in on it (with `zoomable`; the view springs there), a pulse around it, the focus */
  focusTable,
  /** Line the selected tables up by an edge or their centers / space three or more evenly (locked ones stay) */
  align: alignTables,
  distribute,
  /** Copy what's selected or picked / paste it at a plan point (default: the pointer); also Ctrl+C / Ctrl+V */
  copy,
  paste,
  /** Select every table (also Ctrl+A) */
  selectAll,
  /** Turn the selected tables or the picked decor (also R / Shift+R, 15°) */
  rotateSelected,
  /** Tables and seats per status, seats taken */
  stats,
})
/** Double-click on a wall: a new corner there, on the nearest segment */
function onWallDblclick(e: MouseEvent, w: FloorWall) {
  if (!props.editable || tool.value !== 'select' || w.locked) return
  e.stopPropagation()
  const p = toPlan(e)
  const best = nearestSegment(w.points, p, false)
  const pt: [number, number] = [snap(p.x), snap(p.y)]
  record()
  walls.value = walls.value.map((x) => (x.id === w.id ? { ...x, points: [...x.points.slice(0, best), pt, ...x.points.slice(best)] } : x))
  picked.value = { kind: 'wall', id: w.id, vertex: best }
}

// ── Export: the plan as a picture ──
const esc = (t: unknown) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/**
 * The plan as a standalone SVG (plan units, its own colors resolved from the theme): zones, walls, decor, merges,
 * tables with their chairs and labels, and the background image if any. Icons are left out (they're a font)
 */
function toSVG(): string {
  const cs = getComputedStyle(root.value!)
  const v = (name: string) => cs.getPropertyValue(name).trim()
  // Theme variables to the colors they hold, so the file looks the same anywhere
  const resolve = (c: string) => c.replace(/var\((--[\w-]+)\)/g, (_, n: string) => v(n) || 'currentColor')
  const role = (c: string, suffix = '') => (ROLES.has(c) ? v(`--color-${c}${suffix}`) : resolve(c))
  const font = cs.fontFamily.replace(/"/g, "'")
  const out: string[] = []
  const W = props.width
  const H = props.height
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${esc(font)}">`)
  out.push(`<rect width="${W}" height="${H}" fill="${esc(cs.backgroundColor)}"/>`)
  if (props.backgroundImage) {
    const b = props.backgroundBox ?? { x: 0, y: 0, width: W, height: H }
    out.push(`<image href="${esc(props.backgroundImage)}" x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" opacity="${props.backgroundOpacity}" preserveAspectRatio="none"/>`)
  }
  const labelColor = v('--color-on-surface-variant')
  for (const a of areas.value) {
    const c = a.color ?? 'secondary'
    const fill = ROLES.has(c) ? role(c, '-container') : resolve(c)
    const paint = `fill="${esc(fill)}" fill-opacity="${ROLES.has(c) ? 0.45 : 0.18}" stroke="${esc(role(c))}"`
    if (a.points) out.push(`<polygon points="${a.points.map((p) => p.join(',')).join(' ')}" ${paint}/>`)
    else out.push(`<rect x="${a.x}" y="${a.y}" width="${a.width}" height="${a.height}" rx="8" ${paint}/>`)
    const at = a.points?.[0] ?? [a.x, a.y]
    if (a.label) out.push(`<text x="${at[0] + 8}" y="${at[1] + 18}" font-size="12" fill="${esc(labelColor)}">${esc(a.label)}</text>`)
  }
  const wall = v('--m3-floor-wall')
  for (const w of walls.value) out.push(`<polyline points="${w.points.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${esc(wall)}" stroke-width="${w.thickness ?? 8}" stroke-linecap="round" stroke-linejoin="round"/>`)
  const planBg = cs.backgroundColor
  for (const d of decor.value) {
    const k = kindOf(d)
    const { w, h } = decorSize(d)
    const shape = k.shape ?? 'box'
    out.push(`<g transform="translate(${d.x} ${d.y}) rotate(${d.rotation ?? 0})${d.flip ? ' scale(-1 1)' : ''}">`)
    if (shape === 'text') out.push(`<text text-anchor="middle" dominant-baseline="central" font-size="16" fill="${esc(labelColor)}">${esc(d.label)}</text>`)
    else if (shape === 'door') {
      out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${esc(k.color ? resolve(k.color) : planBg)}"/>`)
      out.push(`<path d="M${-w / 2} ${-h / 2} L${-w / 2} ${-h / 2 - w} A${w} ${w} 0 0 1 ${w / 2} ${-h / 2} Z" fill="${esc(wall)}" fill-opacity="0.06" stroke="${esc(wall)}" stroke-opacity="0.55" stroke-dasharray="3 3"/>`)
      out.push(`<line x1="${-w / 2}" y1="${-h / 2}" x2="${-w / 2}" y2="${-h / 2 - w}" stroke="${esc(wall)}" stroke-width="2"/>`)
      out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="3" height="${h}" fill="${esc(wall)}"/><rect x="${w / 2 - 3}" y="${-h / 2}" width="3" height="${h}" fill="${esc(wall)}"/>`)
    } else if (shape === 'window') {
      out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${esc(k.color ? resolve(k.color) : planBg)}" stroke="${esc(wall)}" stroke-width="1.5"/>`)
      out.push(`<line x1="${-w / 2}" y1="0" x2="${w / 2}" y2="0" stroke="${esc(v('--m3-floor-window') || v('--color-primary'))}" stroke-width="1.5"/>`)
    } else {
      const look = decorLook(k) as { background?: string }
      out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${shape === 'round' ? Math.min(w, h) / 2 : shape === 'bar' ? 2 : 8}" fill="${esc(resolve(look.background ?? 'transparent'))}"/>`)
      if (d.label) out.push(`<text y="${h / 2 + 12}" text-anchor="middle" font-size="11" fill="${esc(labelColor)}">${esc(d.label)}</text>`)
    }
    out.push('</g>')
  }
  const merge = v('--m3-floor-merge')
  for (const ms of mergeShapes.value) {
    for (const b of ms!.clusters) out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="16" fill="none" stroke="${esc(merge)}" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="6 5"/>`)
    for (const l of ms!.links) out.push(`<line x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}" stroke="${esc(merge)}" stroke-opacity="0.6" stroke-width="2" stroke-dasharray="6 5"/>`)
  }
  const chair = v('--m3-floor-chair')
  for (const p of placed.value) {
    const r = p.t.rotation ?? 0
    const lk = look(p.status)
    out.push(`<g transform="translate(${p.x} ${p.y}) rotate(${r})">`)
    p.chairs.forEach((ch, i) => {
      const taken = p.t.activeSeats?.includes(i + 1) ? (seatTaken(p.status) as { background: string }).background : chair
      out.push(`<rect x="${-CHAIR / 2}" y="${(-CHAIR * 0.75) / 2}" width="${CHAIR}" height="${CHAIR * 0.75}" rx="4" fill="${esc(resolve(taken))}" transform="translate(${ch.x} ${ch.y}) rotate(${ch.r})"/>`)
    })
    const { w, h } = p.size
    if ((p.t.shape ?? 'square') === 'round') out.push(`<ellipse rx="${w / 2}" ry="${h / 2}" fill="${esc(resolve(lk.background))}"/>`)
    else out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="8" fill="${esc(resolve(lk.background))}"/>`)
    out.push(`<text transform="rotate(${-r})" text-anchor="middle" dominant-baseline="central" font-size="14" font-weight="500" fill="${esc(resolve(lk.color))}">${esc(p.t.label)}</text>`)
    out.push('</g>')
  }
  out.push('</svg>')
  return out.join('')
}
/**
 * The plan as a PNG, `pixelRatio` px per plan unit. A background image from another origin without CORS taints the
 * canvas, and then this rejects
 */
async function toPNG(pixelRatio = 2): Promise<Blob> {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toSVG())}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(props.width * pixelRatio)
  canvas.height = Math.round(props.height * pixelRatio)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toPNG: the canvas gave no image'))), 'image/png'))
}

// ── Measurements: lengths in your unit while editing ──
const measuredNumber = (v: number) => {
  const m = props.measure!
  const d = m.decimals ?? 2
  return new Intl.NumberFormat(locale.lang, { minimumFractionDigits: d, maximumFractionDigits: d }).format(v / m.per)
}
const measured = (v: number) => `${measuredNumber(v)} ${props.measure!.unit}`
/** A size, its unit once: "6,4 × 2,2 m" */
const measuredSize = (w: number, h: number) => `${measuredNumber(w)} × ${measuredNumber(h)} ${props.measure!.unit}`
/**
 * Where a size label goes around something (its box in plan units, `gap` px away): below, else above, right or left,
 * the first spot whose label covers no other table (its size guessed from the text: it's one line of label-small)
 */
function labelSpot(box: { x1: number; y1: number; x2: number; y2: number }, text: string, gap: number, skip?: string | number) {
  const k = scale.value
  const hw = (text.length * 6.5 + 12) / 2 / k
  const hh = 18 / 2 / k
  const g = gap / k
  const cx = (box.x1 + box.x2) / 2
  const cy = (box.y1 + box.y2) / 2
  const spots = [
    { x: cx, y: box.y2 + g },
    { x: cx, y: box.y1 - g },
    { x: box.x2 + g + hw, y: cy },
    { x: box.x1 - g - hw, y: cy },
  ]
  const others = placed.value.filter((p) => p.t.id !== skip).map(boxOf)
  const free = spots.find((s) => !others.some((b) => s.x - hw < b.x2 && s.x + hw > b.x1 && s.y - hh < b.y2 && s.y + hh > b.y1))
  return free ?? spots[0]!
}
const measureLabels = computed(() => {
  const out: { x: number; y: number; text: string }[] = []
  if (!props.measure || !props.editable) return out
  const sides = (pts: [number, number][], closed: boolean) => {
    const n = closed ? pts.length : pts.length - 1
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i]!
      const [bx, by] = pts[(i + 1) % pts.length]!
      const len = Math.hypot(bx - ax, by - ay)
      if (len > 0) out.push({ x: (ax + bx) / 2, y: (ay + by) / 2, text: measured(len) })
    }
  }
  const pk = picked.value
  if (pk?.kind === 'wall') {
    const w = shownWalls.value.find((x) => x.id === pk.id)
    if (w) sides(w.points, false)
  } else if (pk?.kind === 'area') {
    const a = shownAreas.value.find((x) => x.id === pk.id)
    if (a) sides(a.points ?? rectCorners(a), true)
  } else if (pk?.kind === 'decor') {
    const d = shownDecor.value.find((x) => x.id === pk.id)
    if (d) {
      const sz = decorSize(d)
      const r = Math.max(sz.w, sz.h) / 2
      const text = measuredSize(sz.w, sz.h)
      out.push({ ...labelSpot({ x1: d.x - r, y1: d.y - r, x2: d.x + r, y2: d.y + r }, text, 14), text })
    }
  } else if (selection.value.length === 1) {
    const p = placed.value.find((x) => x.t.id === selection.value[0])
    if (p) {
      const text = measuredSize(p.size.w, p.size.h)
      out.push({ ...labelSpot(boxOf(p), text, props.chairs && p.t.seats ? CHAIR + 12 : 12, p.t.id), text })
    }
  }
  if (drawing.value && hover.value) {
    const last = drawing.value[drawing.value.length - 1]!
    sides([last, hover.value], false)
  }
  return out
})
const ariaOf = (p: (typeof placed.value)[number]) =>
  [p.t.label, p.status?.label, p.t.seats ? formatMessage(locale.floorSeats, { n: String(p.t.seats) }, locale.lang) : '', p.t.badge !== undefined ? String(p.t.badge) : '', overlapping.value.has(p.t.id) ? locale.floorOverlaps : ''].filter(Boolean).join(', ')
// A radial gradient draws its dot in the middle of each tile: moved back half a tile so the dots sit on the points.
// Drawn on the plan only (its opaque floor would hide one on the box): outside its edge nothing can be placed anyway
const gridStyle = computed(() => {
  // The grid: while editing (true), also in service ('always': the room drawn on its tiles), or never
  if (!props.showGrid || !props.grid || (!props.editable && props.showGrid !== 'always')) return {}
  const g = (props.grid >= 10 ? props.grid : props.grid * Math.ceil(10 / Math.max(1, props.grid))) * scale.value
  const dot = 'radial-gradient(circle, var(--color-outline-variant) 1px, transparent 1.2px)'
  const sub = Math.max(1, Math.round(props.subgrid))
  const fine = g / sub
  const at = (t: number) => `${-t / 2}px ${-t / 2}px`
  if (sub === 1 || props.grid < 10 || fine < 6) return { backgroundImage: dot, backgroundSize: `${g}px ${g}px`, backgroundPosition: at(g) }
  return {
    backgroundImage: `${dot}, radial-gradient(circle, color-mix(in srgb, var(--color-outline-variant) 70%, transparent) 0.6px, transparent 0.9px)`,
    backgroundSize: `${g}px ${g}px, ${fine}px ${fine}px`,
    backgroundPosition: `${at(g)}, ${at(fine)}`,
  }
})
</script>

<template>
  <div
    ref="root"
    class="m3-floor-plan select-none"
    :style="{ ...rootSize, touchAction }"
    role="group"
    tabindex="-1"
    :aria-label="label ?? locale.floorPlan"
    :class="planCursor"
    @pointerdown="onPlanPointer"
    @pointermove="onPlanMove"
    @dblclick="onPlanDblclick"
    @pointerenter="hovering = true"
    @keydown="onPlanKey"
    @pointerleave="forgetPointer"
    @scroll="unscroll"
  >
    <!-- Everything on the plan, as big as the zoom makes it, moved by the pan -->
    <div
      ref="viewEl"
      class="m3-floor-view absolute top-0 left-0"
      :class="roomy && 'm3-floor-bounds'"
      :style="{ width: `${width * scale}px`, height: `${height * scale}px`, transform: viewTransform, transformOrigin: viewPreview ? '0 0' : undefined, '--m3-floor-k': viewPreview ? viewPreview.zoom / zoomed : undefined, ...gridStyle }"
    >
    <img
      v-if="backgroundImage"
      :src="backgroundImage"
      alt=""
      draggable="false"
      data-floor-bg
      class="absolute max-w-none select-none"
      :style="{
        left: `${(backgroundBox?.x ?? 0) * scale}px`,
        top: `${(backgroundBox?.y ?? 0) * scale}px`,
        width: `${(backgroundBox?.width ?? width) * scale}px`,
        height: `${(backgroundBox?.height ?? height) * scale}px`,
        opacity: backgroundOpacity,
      }"
    />
    <!-- Zones -->
    <div
      v-for="a in shownAreas.filter((x) => !x.points)"
      :key="`a${a.id}`"
      class="m3-floor-zone absolute border"
      :class="[!editable || tool !== 'select' ? 'pointer-events-none' : isPicked('area', a.id) && !a.locked && 'cursor-move touch-none']"
      :data-floor-zone="a.id"
      :style="{ left: `${a.x * scale}px`, top: `${a.y * scale}px`, width: `${a.width * scale}px`, height: `${a.height * scale}px`, '--m3-floor-s': scale, ...areaLook(a.color) }"
      @pointerdown="onAreaDown($event, a, null)"
      @click="onZoneClick($event, a)"
      @dblclick="onAreaDblclick($event, a)"
    >
      <span v-if="isPicked('area', a.id)" class="m3-floor-sel" aria-hidden="true" />
      <slot name="area" :area="a" :picked="isPicked('area', a.id)" :scale="scale">
        <span v-if="a.label" class="absolute top-1 left-2 text-label-medium text-on-surface-variant">{{ a.label }}</span>
      </slot>
      <template v-if="editable && isPicked('area', a.id) && !a.locked">
        <span
          v-for="c in (['nw', 'ne', 'sw', 'se'] as const)"
          :key="c"
          class="m3-floor-handle absolute size-3 rounded-xs border-2 border-primary bg-surface"
          :class="[c[0] === 'n' ? '-top-1.5' : '-bottom-1.5', c[1] === 'w' ? '-left-1.5' : '-right-1.5', c === 'nw' || c === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize']"
          :data-corner="c"
          :data-reach="c"
          @pointerdown="onAreaDown($event, a, c)"
        />
      </template>
    </div>

    <!-- Zones of any shape: their outline, then their label (or your #area) in the box around them -->
    <svg ref="zoneSvg" class="pointer-events-none absolute inset-0 size-full overflow-visible">
      <g v-for="a in shownAreas.filter((x) => x.points)" :key="`ap${a.id}`">
        <path
          :d="polyPath(a.points!)"
          stroke-width="1"
          stroke-linejoin="round"
          :style="areaSvgLook(a.color)"
          :class="[editable && tool === 'select' && 'pointer-events-auto', isPicked('area', a.id) && !a.locked && 'cursor-move touch-none', isPicked('area', a.id) && 'm3-floor-zone-picked']"
          :data-zone="a.id"
          :data-floor-zone="a.id"
          @pointerdown="onAreaDown($event, a, null)"
          @click="onZoneClick($event, a)"
          @dblclick="onAreaDblclick($event, a)"
        />
        <template v-if="editable && isPicked('area', a.id) && !a.locked">
          <!-- With a finger, an unseen 48px circle around each corner takes the touch -->
          <template v-if="coarse">
            <circle
              v-for="(pt, i) in a.points"
              :key="`h${i}`"
              :cx="pt[0] * scale"
              :cy="pt[1] * scale"
              r="24"
              fill="transparent"
              class="pointer-events-auto cursor-move touch-none"
              data-corner-hit
              @pointerdown="onAreaVertexDown($event, a, i)"
            />
          </template>
          <circle
            v-for="(pt, i) in a.points"
            :key="i"
            :cx="pt[0] * scale"
            :cy="pt[1] * scale"
            :r="(picked?.vertex === i ? 7 : 5) * (coarse ? 1.6 : 1)"
            class="pointer-events-auto cursor-move touch-none stroke-primary"
            :class="picked?.vertex === i ? 'fill-primary' : 'fill-surface'"
            stroke-width="2"
            :data-zone-corner="i"
            @pointerdown="onAreaVertexDown($event, a, i)"
          />
        </template>
      </g>
    </svg>
    <div
      v-for="a in shownAreas.filter((x) => x.points)"
      :key="`al${a.id}`"
      class="pointer-events-none absolute"
      :style="{ left: `${a.x * scale}px`, top: `${a.y * scale}px`, width: `${a.width * scale}px`, height: `${a.height * scale}px` }"
    >
      <slot name="area" :area="a" :picked="isPicked('area', a.id)" :scale="scale">
        <span
          v-if="a.label"
          class="absolute text-label-medium whitespace-nowrap text-on-surface-variant"
          :style="{ left: `${(a.points![0]![0] - a.x) * scale + 8}px`, top: `${(a.points![0]![1] - a.y) * scale + 4}px` }"
        >{{ a.label }}</span>
      </slot>
    </div>

    <!-- Walls -->
    <svg ref="svgEl" class="pointer-events-none absolute inset-0 size-full overflow-visible">
      <g v-for="w in shownWalls" :key="`w${w.id}`">
        <!-- With a finger, a wall is a thin line: a wider, unseen band takes the touch -->
        <path
          v-if="coarse && editable && tool === 'select'"
          :d="wallPath(w)"
          fill="none"
          stroke="transparent"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="pointer-events-auto cursor-move touch-none"
          data-wall-hit
          :stroke-width="Math.max((w.thickness ?? 8) * scale, 28)"
          @pointerdown="onWallDown($event, w)"
          @dblclick="onWallDblclick($event, w)"
        />
        <path
          :d="wallPath(w)"
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="m3-floor-wall"
          :class="[editable && tool === 'select' && 'pointer-events-auto cursor-move touch-none', isPicked('wall', w.id) && 'm3-floor-wall-picked']"
          :stroke-width="(w.thickness ?? 8) * scale"
          @pointerdown="onWallDown($event, w)"
          @dblclick="onWallDblclick($event, w)"
        />
        <template v-if="editable && isPicked('wall', w.id) && !w.locked">
          <template v-if="coarse">
            <circle
              v-for="(pt, i) in w.points"
              :key="`h${i}`"
              :cx="pt[0] * scale"
              :cy="pt[1] * scale"
              r="24"
              fill="transparent"
              class="pointer-events-auto cursor-move touch-none"
              data-corner-hit
              @pointerdown="onWallDown($event, w, i)"
            />
          </template>
          <circle
            v-for="(pt, i) in w.points"
            :key="i"
            :cx="pt[0] * scale"
            :cy="pt[1] * scale"
            :r="(picked?.vertex === i ? 8 : 6) * (coarse ? 1.6 : 1)"
            class="pointer-events-auto cursor-move touch-none stroke-primary"
            :class="picked?.vertex === i ? 'fill-primary' : 'fill-surface'"
            stroke-width="2"
            @pointerdown="onWallDown($event, w, i)"
          />
        </template>
      </g>
      <path
        v-if="drawing && tool === 'polygon'"
        :d="polyPath(hover ? [...drawing, hover] : drawing)"
        class="m3-floor-zone-draft stroke-primary"
        stroke-dasharray="6 4"
        stroke-width="2"
      />
      <path
        v-else-if="drawing"
        :d="wallPath({ id: 'new', points: hover ? [...drawing, hover] : drawing })"
        fill="none"
        class="stroke-primary"
        stroke-dasharray="6 4"
        stroke-linecap="round"
        :stroke-width="8 * scale"
      />
    </svg>

    <!-- Decor -->
    <div
      v-for="d in shownDecor"
      :key="`d${d.id}`"
      class="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center text-on-surface-variant"
      :class="[
        editable && tool === 'select' ? 'cursor-move touch-none' : 'pointer-events-none',
      ]"
      :style="{ left: `${d.x * scale}px`, top: `${d.y * scale}px`, width: `${decorSize(d).w * scale}px`, height: `${decorSize(d).h * scale}px`, rotate: `${rotationOf('decor', d.id, d.rotation)}deg`, ...decorLook(kindOf(d)) }"
      :aria-label="d.label ?? kindOf(d).label ?? d.kind"
      role="img"
      @pointerdown="onDecorDown($event, d)"
    >
      <slot name="decor" :item="d" :kind="kindOf(d)" :picked="isPicked('decor', d.id)" :scale="scale">
        <!-- A door: the jambs, the leaf standing open and its swing, as an architect draws it -->
        <svg
          v-if="kindOf(d).shape === 'door'"
          class="pointer-events-none absolute inset-0 size-full overflow-visible"
          :style="d.flip ? { transform: 'scaleX(-1)' } : undefined"
          aria-hidden="true"
        >
          <path :d="doorSwing(decorSize(d).w * scale)" class="m3-floor-door-swing" stroke-width="1" stroke-dasharray="3 3" />
          <line x1="0" y1="0" x2="0" :y2="-decorSize(d).w * scale" class="m3-floor-door" stroke-width="2" stroke-linecap="round" />
          <rect x="0" y="0" :width="Math.max(2, 3 * scale)" height="100%" class="m3-floor-door-jamb" />
          <rect :x="decorSize(d).w * scale - Math.max(2, 3 * scale)" y="0" :width="Math.max(2, 3 * scale)" height="100%" class="m3-floor-door-jamb" />
        </svg>
        <!-- A window: its frame and the pane down the middle -->
        <svg v-else-if="kindOf(d).shape === 'window'" class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <rect x="0.75" y="0.75" :width="Math.max(0, decorSize(d).w * scale - 1.5)" :height="Math.max(0, decorSize(d).h * scale - 1.5)" class="m3-floor-window" stroke-width="1.5" fill="none" />
          <line x1="0" :y1="(decorSize(d).h * scale) / 2" :x2="decorSize(d).w * scale" :y2="(decorSize(d).h * scale) / 2" class="m3-floor-window-pane" stroke-width="1.5" />
        </svg>
        <MIcon v-else-if="kindOf(d).icon && kindOf(d).shape !== 'bar'" :name="kindOf(d).icon!" :size="Math.max(12, Math.min(decorSize(d).w, decorSize(d).h) * 0.6 * scale)" />
        <span v-if="kindOf(d).shape === 'text'" class="truncate text-title-small text-on-surface-variant" :style="{ fontSize: `${Math.max(10, 16 * scale)}px` }">{{ d.label }}</span>
      </slot>
      <span v-if="isPicked('decor', d.id)" class="m3-floor-sel" aria-hidden="true" />
      <span v-if="editable && d.locked && isPicked('decor', d.id)" class="m3-floor-lock absolute -top-2.5 -left-2.5" role="img" :aria-label="locale.floorLocked"><MIcon name="lock" :size="14" /></span>
      <span
        v-if="editable && isPicked('decor', d.id) && !d.locked"
        class="m3-floor-handle absolute -right-1.5 -bottom-1.5 size-3 rounded-xs border-2 border-primary bg-surface"
        :style="{ cursor: resizeCursor(rotationOf('decor', d.id, d.rotation)) }"
        data-resize
        data-reach="se"
        @pointerdown="onDecorDown($event, d, true)"
      />
      <span
        v-if="editable && canRotate('decor') && isPicked('decor', d.id) && !d.locked"
        class="m3-floor-handle absolute -top-6 left-1/2 size-3.5 -translate-x-1/2 cursor-grab rounded-full border-2 border-primary bg-surface"
        :aria-label="locale.floorRotate"
        data-rotate
        @pointerdown="onRotateDown($event, 'decor', d.id, d.x, d.y)"
      />
    </div>

    <!-- Merged tables: one outline around the group -->
    <svg v-if="mergeShapes.some((ms) => ms!.links.length)" class="pointer-events-none absolute inset-0 size-full overflow-visible">
      <template v-for="ms in mergeShapes" :key="`ml${ms!.m.id}`">
        <line
          v-for="(l, i) in ms!.links"
          :key="i"
          class="m3-floor-merge-link"
          :x1="l[0] * scale"
          :y1="l[1] * scale"
          :x2="l[2] * scale"
          :y2="l[3] * scale"
          stroke-width="2"
          stroke-dasharray="6 5"
          stroke-linecap="round"
        />
      </template>
    </svg>
    <template v-for="ms in mergeShapes" :key="`m${ms!.m.id}`">
      <div
        v-for="(b, i) in ms!.clusters"
        :key="i"
        class="m3-floor-merge pointer-events-none absolute border-2 border-dashed"
        :style="{ left: `${b.x * scale}px`, top: `${b.y * scale}px`, width: `${b.w * scale}px`, height: `${b.h * scale}px`, '--m3-floor-s': scale }"
      />
    </template>

    <div
      v-for="p in placed"
      :key="p.t.id"
      class="absolute"
      :class="[!draft?.has(p.t.id) && !rescaling ? 'transition-[left,top,opacity] duration-200 ease-out' : 'transition-opacity duration-200', dimmed(p.t.id) && 'm3-floor-dimmed']"
      :style="{ left: `${p.x * scale}px`, top: `${p.y * scale}px`, transform: `rotate(${rotationOf('table', p.t.id, p.t.rotation)}deg)` }"
    >
      <!-- Rotation handle of the one table picked while editing -->
      <span
        v-if="editable && canRotate('table') && selection.length === 1 && selection[0] === p.t.id && tool === 'select' && !p.t.locked"
        class="m3-floor-handle absolute z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-primary bg-surface"
        :style="{ left: '0px', top: `${-(p.size.h / 2 + CHAIR + 18) * scale}px` }"
        :aria-label="locale.floorRotate"
        data-rotate
        @pointerdown="onRotateDown($event, 'table', p.t.id, p.x, p.y)"
      />
      <!-- Size handle of the one table picked while editing (at its corner, turning with it) -->
      <span
        v-if="editable && resizable && selection.length === 1 && selection[0] === p.t.id && tool === 'select' && !p.t.locked"
        class="m3-floor-handle absolute z-10 size-3 -translate-x-1/2 -translate-y-1/2 rounded-xs border-2 border-primary bg-surface"
        :style="{ left: `${(p.size.w / 2) * scale}px`, top: `${(p.size.h / 2) * scale}px`, cursor: resizeCursor(rotationOf('table', p.t.id, p.t.rotation)) }"
        data-table-resize
        data-reach="se"
        @pointerdown="onTableResize($event, p.t)"
      />
      <span
        v-for="(ch, i) in p.chairs"
        :key="i"
        class="m3-floor-chair absolute flex items-center justify-center"
        :class="[seatNumbers && !editable ? ['cursor-pointer', TOUCH_TARGET] : 'pointer-events-none', p.t.activeSeats?.includes(i + 1) && 'm3-floor-chair-taken']"
        :style="{
          width: `${CHAIR * scale}px`,
          height: `${CHAIR * 0.75 * scale}px`,
          '--m3-floor-s': scale,
          left: `${ch.x * scale}px`,
          top: `${ch.y * scale}px`,
          transform: `translate(-50%, -50%) rotate(${ch.r}deg)`,
          ...(p.t.activeSeats?.includes(i + 1) && seatTaken(p.status)),
        }"
        :data-seat="i + 1"
        :aria-label="seatNumbers ? formatMessage(locale.floorSeatN, { n: String(i + 1) }, locale.lang) : undefined"
        @click="seatNumbers && !editable && emit('seat-click', outerOf(p.t), i + 1, $event)"
      >
        <span
          v-if="seatNumbers && scale * CHAIR >= 10"
          class="pointer-events-none leading-none font-medium"
          :style="{ fontSize: `${Math.max(7, 9 * scale)}px`, transform: `rotate(${-ch.r - rotationOf('table', p.t.id, p.t.rotation)}deg)` }"
        >{{ i + 1 }}</span>
      </span>
      <div
        role="button"
        :tabindex="editable || p.t.id === tabStop ? 0 : -1"
        :data-floor-table="p.t.id"
        class="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 text-center shadow-elevation-1 outline-none transition-[box-shadow] duration-150 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:outline-offset-2"
        :class="[
          TOUCH_TARGET,
          (p.t.shape ?? 'square') === 'round' ? 'rounded-full' : 'm3-floor-table-corners',
          editable ? (p.t.locked ? 'cursor-default' : 'cursor-grab touch-none active:cursor-grabbing') : 'cursor-pointer hover:shadow-elevation-2',
          pulse === p.t.id && 'm3-floor-pulse',
          draft?.has(p.t.id) && 'shadow-elevation-3',
          transferDrag?.id === p.t.id && 'opacity-50',
          overlapping.has(p.t.id) && 'm3-floor-overlap',
        ]"
        :style="{ width: `${p.size.w * scale}px`, height: `${p.size.h * scale}px`, '--m3-floor-short': `${Math.min(p.size.w, p.size.h) * scale}px`, ...look(p.status), fontSize: `${Math.max(9, 14 * scale)}px` }"
        :aria-label="ariaOf(p)"
        :aria-pressed="editable ? selection.includes(p.t.id) : undefined"
        @pointerdown="onDown($event, p.t)"
        @contextmenu="onTableContextMenu($event, p.t)"
        @click="onClick($event, p.t)"
        @keydown="onKey($event, p.t)"
        @focus="activeId = p.t.id"
      >
        <span v-if="selection.includes(p.t.id) || transferDrag?.over === p.t.id" class="m3-floor-sel" :class="transferDrag?.over === p.t.id && (transferDrag.ok ? 'm3-floor-sel-drop' : 'm3-floor-sel-refused')" aria-hidden="true" />
        <span v-if="editable && p.t.locked" class="m3-floor-lock absolute -top-2.5 -left-2.5" role="img" :aria-label="locale.floorLocked" :style="{ rotate: `${-rotationOf('table', p.t.id, p.t.rotation)}deg` }"><MIcon name="lock" :size="14" /></span>
        <!-- The inside stays upright however the table turns -->
        <span class="flex flex-col items-center justify-center gap-0.5" :style="{ transform: `rotate(${-rotationOf('table', p.t.id, p.t.rotation)}deg)` }">
          <slot name="table" :table="outerOf(p.t)" :status="p.status" :selected="selection.includes(p.t.id)">
            <MIcon v-if="p.status?.icon && scale > 0.5" :name="p.status.icon" :size="Math.max(12, 18 * scale)" class="opacity-80" />
            <span class="max-w-full truncate px-1 leading-tight font-medium">{{ p.t.label }}</span>
          </slot>
        </span>
        <span
          v-if="p.t.badge !== undefined"
          class="m3-floor-badge absolute -top-2 -right-2 min-w-5 rounded-full bg-error px-1.5 text-center text-label-small leading-5 text-on-error"
          :style="{ transform: `rotate(${-rotationOf('table', p.t.id, p.t.rotation)}deg)` }"
        >{{ p.t.badge }}</span>
      </div>
    </div>
    <!-- Merges' labels, actions and your #merge content: over the tables (only the pill takes a pointer) -->
    <template v-for="ms in mergeShapes" :key="`mt${ms!.m.id}`">
      <div
        v-if="$slots.merge && ms!.clusters[0]"
        class="pointer-events-none absolute"
        :style="{ left: `${ms!.clusters[0].x * scale}px`, top: `${ms!.clusters[0].y * scale}px`, width: `${ms!.clusters[0].w * scale}px`, height: `${ms!.clusters[0].h * scale}px` }"
      >
        <slot name="merge" :merge="ms!.m" :tables="ms!.m.tables" />
      </div>
    </template>
    <template v-if="!$slots.merge">
      <template v-for="l in mergeLabels" :key="`mp${l.m.id}`">
        <component
          :is="$slots['merge-actions'] ? 'button' : 'span'"
          v-if="l.m.label || $slots['merge-label'] || $slots['merge-actions']"
          :ref="(e: any) => { if (e) pillEls.set(l.m.id, e as HTMLElement); else pillEls.delete(l.m.id) }"
          :type="$slots['merge-actions'] ? 'button' : undefined"
          :aria-haspopup="$slots['merge-actions'] ? 'true' : undefined"
          :aria-expanded="$slots['merge-actions'] ? openMerge === l.m.id : undefined"
          class="m3-floor-merge-label absolute z-10 flex max-w-60 items-center gap-1 rounded-full px-2 py-0.5 text-label-small whitespace-nowrap"
          :class="$slots['merge-actions'] ? 'pointer-events-auto cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary' : 'pointer-events-none'"
          :style="{ left: `${l.left}px`, top: `${l.top}px`, translate: `min(0px, calc(${l.maxRight - l.left}px - 100%)) ${l.shift}` }"
          @pointerdown.stop="onPillDown"
          @pointerenter="onPillEnter($event, l.m.id)"
          @pointerleave="hideActionsSoon"
          @focus="($event.target as Element).matches(':focus-visible') && showActions(l.m.id)"
          @blur="onPillBlur"
          @click.stop="onPillClick($event, l.m.id)"
        >
          <slot name="merge-label" :merge="l.m" :tables="l.m.tables">
            <template v-if="l.m.label">{{ l.m.label }}</template>
            <MIcon v-else name="link" :size="14" />
          </slot>
        </component>
      </template>
    </template>
    <!-- A table being carried to another one (its party moves there) -->
    <div
      v-if="transferDrag"
      class="m3-floor-carry pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full px-3 py-1.5 text-label-large shadow-elevation-3"
      :style="{ left: `${transferDrag.x * scale}px`, top: `${transferDrag.y * scale}px` }"
    ><MIcon name="move_down" :size="18" />{{ transferDrag.label }}</div>
    <!-- Lengths in your unit (measure) -->
    <span
      v-for="(m, i) in measureLabels"
      :key="`ms${i}`"
      class="m3-floor-measure pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full px-1.5 py-px text-label-small whitespace-nowrap"
      :style="{ left: `${m.x * scale}px`, top: `${m.y * scale}px` }"
    >{{ m.text }}</span>
    <!-- Where a dragged table lines up with the others (guides) -->
    <svg v-if="guideLines.length" class="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true">
      <line
        v-for="(g, i) in guideLines"
        :key="i"
        class="m3-floor-guide"
        :x1="g.x1 * scale"
        :y1="g.y1 * scale"
        :x2="g.x2 * scale"
        :y2="g.y2 * scale"
        stroke-width="1"
      />
    </svg>
    <!-- The rectangle a mouse drags out to select tables -->
    <div
      v-if="marquee"
      class="m3-floor-marquee pointer-events-none absolute rounded-xs border border-dashed"
      :style="{ left: `${marquee.x * scale}px`, top: `${marquee.y * scale}px`, width: `${marquee.w * scale}px`, height: `${marquee.h * scale}px` }"
    />
    <!-- Anything of yours over the plan, placed in plan units with toPx -->
    <slot name="overlay" :scale="scale" :to-px="(v: number) => v * scale" />
    </div>
    <!-- A merge's actions, in a floating toolbar by its label -->
    <MContextualToolbar
      v-if="$slots['merge-actions'] && !$slots.merge"
      ref="actionsBar"
      :open="!!openMergeData && !draft"
      :target="actionsTarget"
      :shortcut="false"
      @update:open="onActionsOpen"
      @pointerenter="keepActions"
      @pointerleave="hideActionsSoon"
      @focusin="keepActions"
    >
      <slot v-if="openMergeData" name="merge-actions" :merge="openMergeData" :tables="openMergeData.tables" :close="closeActions" />
    </MContextualToolbar>
    <!-- Zoom: in, out, the whole plan (they don't move with the pan) -->
    <!-- Above the measure labels and the carried table (z-20): the controls stay usable over whatever is under them -->
    <div v-if="(zoomable && zoomControls) || fullscreen !== undefined" class="m3-floor-zoom absolute right-3 bottom-3 z-30" @pointerdown.stop @dblclick.stop>
      <slot name="zoom-controls" v-bind="zoomScope">
        <!-- A compact pill, light over the plan: 40dp icon buttons (their 48dp touch margins pad it) on surface-container-high -->
        <div
          role="toolbar"
          aria-orientation="vertical"
          :aria-label="locale.floorZoomControls"
          class="flex flex-col items-center rounded-full bg-surface-container-high text-on-surface-variant shadow-elevation-1"
        >
          <template v-if="zoomable && zoomControls">
            <MIconButton v-tooltip="{ text: `${locale.floorZoomIn} (+)`, placement: 'left' }" icon="add" :label="locale.floorZoomIn" :disabled="!context.canZoomIn.value" @click="zoomBy(1.5)" />
            <MIconButton v-tooltip="{ text: `${locale.floorZoomOut} (−)`, placement: 'left' }" icon="remove" :label="locale.floorZoomOut" :disabled="!context.canZoomOut.value" @click="zoomBy(1 / 1.5)" />
            <MIconButton v-tooltip="{ text: `${locale.floorZoomFit} (0)`, placement: 'left' }" icon="fit_screen" :label="locale.floorZoomFit" :disabled="!context.canFit.value" @click="recenter()" />
          </template>
          <template v-if="fullscreen !== undefined">
            <span v-if="zoomable && zoomControls" class="my-1 h-px w-6 bg-outline-variant" aria-hidden="true" />
            <MIconButton
              v-tooltip="{ text: fullscreen ? locale.floorExitFullscreen : locale.floorFullscreen, placement: 'left' }"
              :icon="fullscreen ? 'fullscreen_exit' : 'fullscreen'"
              :label="fullscreen ? locale.floorExitFullscreen : locale.floorFullscreen"
              data-floor-fullscreen
              @click="toggleFullscreen()"
            />
          </template>
        </div>
      </slot>
    </div>
  </div>
</template>

<style>
/* Defaults a consumer's own utilities override: none on the root itself. The colors are custom properties to restyle:
   --m3-floor-wall (walls, doors, window frames), --m3-floor-wall-picked, --m3-floor-window (a window's pane),
   --m3-floor-chair, --m3-floor-merge, --m3-floor-merge-label */
@layer base {
  .m3-floor-plan {
    --m3-floor-wall: var(--color-on-surface-variant);
    --m3-floor-wall-picked: var(--color-primary);
    --m3-floor-chair: var(--color-outline-variant);
    --m3-floor-merge: var(--color-primary);
    --m3-floor-merge-label: var(--color-on-primary);
    position: relative;
    overflow: hidden;
    width: 100%;
    /* Its own stacking context: its layers (zoom controls, measure labels) never cover a sibling laid over it, such as
       MFloorPlanInspector's overlay card */
    isolation: isolate;
    border-radius: var(--radius-xl, 12px);
    background-color: var(--color-surface-container-low);
  }
  /* Focused only from code (tabindex -1), so keys reach the plan after a click: never a ring around the whole plan
     (the keyboard moves between the tables, which have their own) */
  .m3-floor-plan:focus {
    outline: none;
  }
  /* The plan's real edge, when there's floor around it (fit="contain", maxScale) */
  .m3-floor-bounds {
    /* A spread shadow rather than an outline: while an animated zoom scales the layer (--m3-floor-k: that scale) the
       line is drawn 1/k px thin to stay 1px on screen, and an outline is never thinner than 1px */
    outline: none;
    box-shadow: 0 0 0 calc(1px / var(--m3-floor-k, 1)) color-mix(in srgb, var(--color-outline-variant) 70%, transparent);
    border-radius: calc(4px / var(--m3-floor-k, 1));
  }
}
@layer base {
  /* Handles: never a scroll, and a finger-sized target around the small mark */
  .m3-floor-handle {
    touch-action: none;
  }
  .m3-floor-handle::after {
    content: '';
    position: absolute;
    inset: -6px;
  }
  @media (pointer: coarse) {
    /* At least 48px (M3's minimum touch target), centered on the mark */
    .m3-floor-handle::after {
      inset: min(-16px, calc((100% - 48px) / 2));
    }
    /* A corner handle reaches outward, away from what it resizes: centered, it would cover a small table whole */
    .m3-floor-handle[data-reach]::after {
      inset: auto;
      width: 48px;
      height: 48px;
    }
    .m3-floor-handle[data-reach='se']::after {
      left: -8px;
      top: -8px;
    }
    .m3-floor-handle[data-reach='sw']::after {
      right: -8px;
      top: -8px;
    }
    .m3-floor-handle[data-reach='ne']::after {
      left: -8px;
      bottom: -8px;
    }
    .m3-floor-handle[data-reach='nw']::after {
      right: -8px;
      bottom: -8px;
    }
  }
  .m3-floor-wall {
    stroke: var(--m3-floor-wall);
  }
  /* Shapes scale with the plan (zoom included), so a table looks the same at any zoom and an animated zoom never
     snaps its corners at the end. Restyle with --m3-floor-table-round (a share of the table's shorter side),
     --m3-floor-zone-radius and --m3-floor-merge-radius (plan units) */
  .m3-floor-table-corners {
    border-radius: calc(var(--m3-floor-short, 48px) * var(--m3-floor-table-round, 0.3));
  }
  .m3-floor-zone {
    border-radius: calc(var(--m3-floor-zone-radius, 20) * var(--m3-floor-s, 1) * 1px);
  }
  .m3-floor-merge {
    border-radius: calc(var(--m3-floor-merge-radius, 30) * var(--m3-floor-s, 1) * 1px);
  }
  .m3-floor-chair {
    border-radius: calc(var(--m3-floor-chair-radius, 6) * var(--m3-floor-s, 1) * 1px);
  }
  /* What's picked: a ring that stays 2dp on screen, also while an animated zoom scales the plan (--m3-floor-k) */
  .m3-floor-sel {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    box-shadow: 0 0 0 calc(var(--m3-floor-sel-width, 2px) / var(--m3-floor-k, 1)) var(--m3-floor-sel, var(--color-primary));
  }
  .m3-floor-sel-drop {
    --m3-floor-sel-width: 4px;
  }
  .m3-floor-sel-refused {
    --m3-floor-sel-width: 4px;
    --m3-floor-sel: var(--color-error);
  }
  /* Controls keep their size on screen while an animated zoom scales the plan under them */
  .m3-floor-handle,
  .m3-floor-lock,
  .m3-floor-badge,
  .m3-floor-merge-label,
  .m3-floor-measure {
    scale: calc(1 / var(--m3-floor-k, 1));
  }
  .m3-floor-guide {
    stroke: var(--m3-floor-guide, var(--color-primary));
  }
  .m3-floor-dimmed {
    opacity: 0.38;
  }
  /* A 20dp circle with the 14dp lock in its middle */
  .m3-floor-lock {
    display: flex;
    width: 20px;
    height: 20px;
    align-items: center;
    justify-content: center;
    border-radius: 9999px;
    line-height: 1;
    background-color: var(--color-surface-container-highest);
    color: var(--color-on-surface-variant);
    box-shadow: var(--shadow-elevation-1);
  }
  /* focusTable: two rings rippling out of the table (a steady one with reduced motion) */
  .m3-floor-pulse {
    animation: m3-floor-pulse 800ms cubic-bezier(0.2, 0, 0, 1) 2;
  }
  @media (prefers-reduced-motion: reduce) {
    .m3-floor-pulse {
      animation: none;
      box-shadow: 0 0 0 4px var(--color-primary);
    }
  }
  .m3-floor-wall-picked {
    stroke: var(--m3-floor-wall-picked);
  }
  .m3-floor-door {
    stroke: var(--m3-floor-wall);
  }
  .m3-floor-door-jamb {
    fill: var(--m3-floor-wall);
  }
  .m3-floor-door-swing {
    stroke: color-mix(in srgb, var(--m3-floor-wall) 55%, transparent);
    fill: color-mix(in srgb, var(--m3-floor-wall) 6%, transparent);
  }
  .m3-floor-window {
    stroke: var(--m3-floor-wall);
  }
  .m3-floor-window-pane {
    stroke: var(--m3-floor-window, var(--color-primary));
  }
  .m3-floor-view {
    /* Doors and windows take this color to cut the wall they sit on */
    background-color: inherit;
  }
  .m3-floor-carry {
    background: var(--color-inverse-surface);
    color: var(--color-inverse-on-surface);
  }
  .m3-floor-zone-picked {
    stroke: var(--color-primary);
    stroke-width: 2;
  }
  .m3-floor-zone-draft {
    fill: color-mix(in srgb, var(--color-primary) 8%, transparent);
  }
  /* On a pseudo-element: the table's own outline and shadow are utilities, which win over this layer (::before:
     ::after is the table's touch target) */
  .m3-floor-overlap::before {
    content: '';
    position: absolute;
    inset: -5px;
    border: 2px dashed var(--color-error);
    border-radius: inherit;
    pointer-events: none;
  }
  .m3-floor-measure {
    background: var(--color-inverse-surface);
    color: var(--color-inverse-on-surface);
  }
  .m3-floor-marquee {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  }
  .m3-floor-chair {
    background: var(--m3-floor-chair);
    color: var(--color-on-surface-variant);
  }
  .m3-floor-merge {
    border-color: color-mix(in srgb, var(--m3-floor-merge) 60%, transparent);
    background: color-mix(in srgb, var(--m3-floor-merge) 5%, transparent);
  }
  .m3-floor-merge-link {
    stroke: color-mix(in srgb, var(--m3-floor-merge) 60%, transparent);
  }
  .m3-floor-merge-label {
    background: var(--m3-floor-merge);
    color: var(--m3-floor-merge-label);
  }
}
@keyframes m3-floor-pulse {
  from {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary) 60%, transparent);
  }
  to {
    box-shadow: 0 0 0 18px transparent;
  }
}
</style>

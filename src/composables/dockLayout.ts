/**
 * The layout model of `MDockLayout` and the operations on it, as pure functions (each returns a new tree, the input is
 * never changed), so a layout can be built, saved as JSON and changed without mounting anything.
 *
 * A layout is a binary tree: a `split` divides its box in two (`horizontal`: side by side, `vertical`: one above the
 * other) at `ratio` percent, and each `group` is a set of tabbed panels (panel ids), one of them active.
 */

export interface DockGroup {
  type: 'group'
  id: string
  /** Panel ids, in tab order */
  panels: string[]
  /** The panel shown (default the first) */
  active?: string
}

export interface DockSplit {
  type: 'split'
  /** `horizontal`: children side by side; `vertical`: one above the other */
  direction: 'horizontal' | 'vertical'
  /** The first child's share, in percent (default 50) */
  ratio?: number
  children: [DockNode, DockNode]
}

export type DockNode = DockGroup | DockSplit

/** Where a panel is dropped on a group: beside it on a side, or into its tabs */
export type DockZone = 'left' | 'right' | 'top' | 'bottom' | 'center'

/** Every group, in reading order */
export function dockGroups(node: DockNode | null): DockGroup[] {
  if (!node) return []
  return node.type === 'group' ? [node] : [...dockGroups(node.children[0]), ...dockGroups(node.children[1])]
}

/** Every panel id in the layout */
export function dockPanelIds(node: DockNode | null): string[] {
  return dockGroups(node).flatMap((g) => g.panels)
}

/** The group holding a panel */
export function dockFindPanel(node: DockNode | null, panelId: string): DockGroup | null {
  return dockGroups(node).find((g) => g.panels.includes(panelId)) ?? null
}

function mapGroups(node: DockNode, fn: (g: DockGroup) => DockNode | null): DockNode | null {
  if (node.type === 'group') return fn(node)
  const a = mapGroups(node.children[0], fn)
  const b = mapGroups(node.children[1], fn)
  if (!a) return b
  if (!b) return a
  if (a === node.children[0] && b === node.children[1]) return node
  return { ...node, children: [a, b] }
}

/** Takes a panel out; a group left empty disappears and its sibling takes the split's place. `null` when nothing is left */
export function dockRemovePanel(node: DockNode | null, panelId: string): DockNode | null {
  if (!node) return null
  return mapGroups(node, (g) => {
    const i = g.panels.indexOf(panelId)
    if (i < 0) return g
    const panels = g.panels.filter((p) => p !== panelId)
    if (!panels.length) return null
    const active = g.active === panelId || !g.active ? panels[Math.min(i, panels.length - 1)] : g.active
    return { ...g, panels, active }
  })
}

/** Shows a panel of a group */
export function dockSetActive(node: DockNode, groupId: string, panelId: string): DockNode {
  return mapGroups(node, (g) => (g.id === groupId && g.panels.includes(panelId) ? { ...g, active: panelId } : g)) ?? node
}

/** Gives a group its tabs in a new order */
export function dockSetPanels(node: DockNode, groupId: string, panels: string[]): DockNode {
  return mapGroups(node, (g) => (g.id === groupId ? { ...g, panels } : g)) ?? node
}

/** Sets the ratio of the split at `path` (child indexes from the root) */
export function dockSetRatio(node: DockNode, path: readonly number[], ratio: number): DockNode {
  if (node.type === 'group') return node
  if (!path.length) return { ...node, ratio }
  const [head, ...rest] = path
  const children = [...node.children] as [DockNode, DockNode]
  children[head!] = dockSetRatio(children[head!]!, rest, ratio)
  return { ...node, children }
}

/** A group id not used in the layout yet, made from `base` */
export function dockGroupId(node: DockNode | null, base = 'group'): string {
  const used = new Set(dockGroups(node).map((g) => g.id))
  let n = used.size + 1
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

function wrap(target: DockNode, panelId: string, zone: Exclude<DockZone, 'center'>, id: string): DockSplit {
  const group: DockGroup = { type: 'group', id, panels: [panelId], active: panelId }
  const before = zone === 'left' || zone === 'top'
  return {
    type: 'split',
    direction: zone === 'left' || zone === 'right' ? 'horizontal' : 'vertical',
    ratio: 50,
    children: before ? [group, target] : [target, group],
  }
}

/**
 * Moves a panel next to a group (`left`/`right`/`top`/`bottom` splits the group's box in two) or into its tabs
 * (`center`). `targetGroupId` null docks it along an edge of the whole layout instead. Moving a group's only panel next
 * to that same group changes nothing.
 */
export function dockMovePanel(node: DockNode, panelId: string, targetGroupId: string | null, zone: DockZone): DockNode {
  const source = dockFindPanel(node, panelId)
  if (!source) return node
  if (targetGroupId === source.id) {
    if (zone === 'center') return dockSetActive(node, source.id, panelId)
    if (source.panels.length === 1) return node
  }
  if (targetGroupId !== null && !dockGroups(node).some((g) => g.id === targetGroupId)) return node
  const rest = dockRemovePanel(node, panelId)
  if (!rest) return node
  const id = dockGroupId(rest)
  if (targetGroupId === null) {
    return wrap(rest, panelId, zone === 'center' ? 'right' : zone, id)
  }
  return mapGroups(rest, (g) => {
    if (g.id !== targetGroupId) return g
    if (zone === 'center') return { ...g, panels: [...g.panels, panelId], active: panelId }
    return wrap(g, panelId, zone, id)
  }) ?? node
}

/** Adds a panel to a group (default the first), or as the only group of an empty layout */
export function dockAddPanel(node: DockNode | null, panelId: string, groupId?: string): DockNode {
  if (!node) return { type: 'group', id: 'group-1', panels: [panelId], active: panelId }
  if (dockFindPanel(node, panelId)) return node
  const target = groupId ?? dockGroups(node)[0]!.id
  return mapGroups(node, (g) => (g.id === target ? { ...g, panels: [...g.panels, panelId], active: panelId } : g)) ?? node
}

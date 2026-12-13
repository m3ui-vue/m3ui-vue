/*
 * Branching conversations as a flat list of messages, each pointing at the one it answers (`parentId`), as chat apps
 * store them: editing a message or regenerating a reply adds a sibling instead of replacing it, so every version
 * stays reachable. The thread on screen is the path from the root to one leaf (the "active" leaf). These helpers are
 * pure (no Vue), used by MConversationTree and MBranchNavigator and usable on their own.
 */

/** A message in a branching conversation */
export interface ConversationNode {
  id: string
  /** The message it follows; null for the first message (a root) */
  parentId: string | null
  /** Who wrote it */
  role?: 'user' | 'assistant' | 'system' | (string & {})
  /** Its text (MConversationTree shows the start of it on hover) */
  content?: string
}

/** Children by parent id (null for the roots), in list order, and nodes by id */
export function indexConversation<N extends ConversationNode>(nodes: readonly N[]) {
  const byId = new Map<string, N>()
  const children = new Map<string | null, N[]>()
  for (const n of nodes) {
    byId.set(n.id, n)
    const p = n.parentId ?? null
    if (!children.has(p)) children.set(p, [])
    children.get(p)!.push(n)
  }
  return { byId, children }
}

/** The messages from the root down to `leafId`, in order (empty when it doesn't exist) */
export function conversationPath<N extends ConversationNode>(nodes: readonly N[], leafId: string | null | undefined): N[] {
  const { byId } = indexConversation(nodes)
  const out: N[] = []
  const seen = new Set<string>()
  let cur = leafId ? byId.get(leafId) : undefined
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    out.push(cur)
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return out.reverse()
}

/** The versions of a message: the nodes sharing its parent, itself included, in list order */
export function conversationSiblings<N extends ConversationNode>(nodes: readonly N[], id: string): N[] {
  const node = nodes.find((n) => n.id === id)
  if (!node) return []
  return nodes.filter((n) => (n.parentId ?? null) === (node.parentId ?? null))
}

/** Which version of its message a node is: `{ index }` 1-based of `{ count }` */
export function branchPosition(nodes: readonly ConversationNode[], id: string): { index: number; count: number } {
  const sibs = conversationSiblings(nodes, id)
  return { index: sibs.findIndex((n) => n.id === id) + 1, count: sibs.length }
}

/**
 * The leaf reached from `fromId` going down, at each fork taking the child on `prefer`'s path when there is one (to
 * come back to where the user was), else the newest (last) child
 */
export function deepestLeaf(nodes: readonly ConversationNode[], fromId: string, prefer?: Iterable<string>): string {
  const { children } = indexConversation(nodes)
  const preferred = new Set(prefer ?? [])
  const seen = new Set<string>()
  let id = fromId
  for (;;) {
    seen.add(id)
    const kids = children.get(id)
    if (!kids?.length) return id
    const next = kids.find((k) => preferred.has(k.id)) ?? kids[kids.length - 1]!
    if (seen.has(next.id)) return id
    id = next.id
  }
}

/**
 * The active leaf after moving the message `nodeId` (on the active path) `delta` versions over (-1 previous, +1
 * next), clamped: the new version's thread followed down to its newest leaf
 */
export function switchBranch(nodes: readonly ConversationNode[], activeLeafId: string, nodeId: string, delta: number): string {
  const sibs = conversationSiblings(nodes, nodeId)
  const i = sibs.findIndex((n) => n.id === nodeId)
  if (i < 0) return activeLeafId
  const target = sibs[Math.max(0, Math.min(sibs.length - 1, i + delta))]!
  if (target.id === nodeId) return activeLeafId
  return deepestLeaf(nodes, target.id)
}

/**
 * Adds a new version of message `id` (an edit, or a regenerated reply): a sibling with the same parent and role.
 * Returns the new list and the new node, which is the new active leaf
 */
export function branchFrom<N extends ConversationNode>(
  nodes: readonly N[],
  id: string,
  node: Omit<N, 'parentId'> & Partial<Pick<N, 'parentId'>>,
): { nodes: N[]; node: N } {
  const base = nodes.find((n) => n.id === id)
  const created = { role: base?.role, ...node, parentId: base ? base.parentId : (node.parentId ?? null) } as N
  return { nodes: [...nodes, created], node: created }
}

/** Where each node sits in a tree drawing: `col` (its branch, from 0) and `row` (its depth, from 0) */
export interface ConversationLayout {
  positions: Map<string, { col: number; row: number }>
  cols: number
  rows: number
}

/**
 * Lays the tree out for a drawing: one row per turn, and each branch in a column of its own, a node sitting in its
 * first child's column so a thread reads as a straight line and versions step aside to the right
 */
export function layoutConversationTree(nodes: readonly ConversationNode[]): ConversationLayout {
  const { children } = indexConversation(nodes)
  const positions = new Map<string, { col: number; row: number }>()
  let nextCol = 0
  let rows = 0
  const place = (n: ConversationNode, row: number) => {
    if (positions.has(n.id)) return
    rows = Math.max(rows, row + 1)
    const kids = children.get(n.id) ?? []
    if (!kids.length) {
      positions.set(n.id, { col: nextCol++, row })
      return
    }
    positions.set(n.id, { col: -1, row })
    kids.forEach((k) => place(k, row + 1))
    positions.set(n.id, { col: positions.get(kids[0]!.id)!.col, row })
  }
  for (const root of children.get(null) ?? []) place(root, 0)
  return { positions, cols: nextCol, rows }
}

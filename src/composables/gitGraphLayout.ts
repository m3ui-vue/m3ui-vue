/**
 * The lane layout of a commit graph (`MGitGraph`), as a pure function testable without mounting.
 *
 * Commits come newest first in topological order (what `git log --topo-order` or `--date-order` prints: every commit
 * before its parents). Each commit gets a lane (a column) and the line segments to draw in its row:
 *
 * - `full`: a branch passing through the row untouched, straight from the row's top to its bottom;
 * - `top`: from a lane at the row's top into the commit's node (its own line, and the lines of children on other
 *   lanes that merge into it here);
 * - `bottom`: from the node down to a lane at the row's bottom, one per parent (a merge commit has two or more).
 *
 * A lane, once freed (its branch ended), is reused by the next branch that needs one, so the graph stays narrow.
 * Each new lane takes the next color index (`colors` of them, cycling), and a branch keeps its color down its lane.
 * A parent missing from the list (a truncated history) keeps its lane open to the end.
 */

export interface GitGraphInput {
  hash: string
  /** Parent hashes, first parent first; none for a root commit */
  parents?: readonly string[]
}

export interface GitGraphSegment {
  /** Lane at the segment's start (the row's top, or the node for `bottom`) */
  from: number
  /** Lane at its end (the node for `top`, the row's bottom for `bottom` and `full`) */
  to: number
  part: 'top' | 'bottom' | 'full'
  /** Color index, `0` … `colors - 1` */
  color: number
}

export interface GitGraphRow {
  /** The commit's lane */
  lane: number
  /** Its node's color index */
  color: number
  /** More than one parent */
  merge: boolean
  segments: GitGraphSegment[]
  /** Lanes this row touches (the rightmost one + 1) */
  width: number
}

export interface GitGraphLayout {
  rows: GitGraphRow[]
  /** The widest row's lane count */
  lanes: number
}

export function gitGraphLayout(commits: readonly GitGraphInput[], opts: { colors?: number } = {}): GitGraphLayout {
  const colorCount = Math.max(1, opts.colors ?? 8)
  // What each lane waits for next (a parent hash), null when free; and the color of the branch in it
  const lanes: (string | null)[] = []
  const laneColor: number[] = []
  let nextColor = 0
  const rows: GitGraphRow[] = []
  let maxLanes = 0

  const newColor = () => nextColor++ % colorCount

  for (const c of commits) {
    const segments: GitGraphSegment[] = []
    const hits: number[] = []
    for (let k = 0; k < lanes.length; k++) if (lanes[k] === c.hash) hits.push(k)

    // The first free lane, else a new one at the end
    const alloc = () => {
      for (let k = 0; k < lanes.length; k++) if (lanes[k] === null) return k
      lanes.push(null)
      laneColor.push(0)
      return lanes.length - 1
    }

    let lane: number
    let color: number
    if (hits.length) {
      lane = hits[0]!
      color = laneColor[lane]!
      for (const k of hits) segments.push({ from: k, to: lane, part: 'top', color: laneColor[k]! })
      for (const k of hits) lanes[k] = null
    } else {
      lane = alloc()
      color = newColor()
      laneColor[lane] = color
    }

    let widest = lane
    for (const k of hits) widest = Math.max(widest, k)

    // Branches passing through this row, before the parents claim lanes
    const passing: number[] = []
    for (let k = 0; k < lanes.length; k++) if (lanes[k] !== null) passing.push(k)

    const parents = c.parents ?? []
    parents.forEach((p, i) => {
      // The first parent always continues the commit's lane, even when another lane already waits for it (the two
      // lines meet at the parent's row, so the main line stays straight); a merged parent joins a lane that already
      // waits for it, else opens one of its own
      const existing = i === 0 ? -1 : lanes.indexOf(p)
      if (existing >= 0) {
        segments.push({ from: lane, to: existing, part: 'bottom', color: i === 0 ? color : laneColor[existing]! })
        widest = Math.max(widest, existing)
        return
      }
      let target: number
      if (i === 0) target = lane
      else {
        target = alloc()
        laneColor[target] = newColor()
      }
      lanes[target] = p
      segments.push({ from: lane, to: target, part: 'bottom', color: target === lane ? color : laneColor[target]! })
      widest = Math.max(widest, target)
    })

    for (const k of passing) {
      segments.push({ from: k, to: k, part: 'full', color: laneColor[k]! })
      widest = Math.max(widest, k)
    }

    while (lanes.length && lanes[lanes.length - 1] === null) {
      lanes.pop()
      laneColor.pop()
    }

    rows.push({ lane, color, merge: parents.length > 1, segments, width: widest + 1 })
    maxLanes = Math.max(maxLanes, widest + 1)
  }

  return { rows, lanes: maxLanes }
}

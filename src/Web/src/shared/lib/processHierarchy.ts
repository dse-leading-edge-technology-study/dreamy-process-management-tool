type TreeRow = {
  id: string
  parentId: string | null
  projectId: string
  order: number
}

// A process's order is only meaningful among its siblings. Traverse the full
// tree before filtering so excluded parents still determine subtree order.
export function walkProcessHierarchy<T extends TreeRow>(
  rows: readonly T[],
  visit: (row: T, depth: number) => void,
) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const roots: T[] = []
  const children = new Map<string, T[]>()
  const ordered = [...rows].sort(
    (a, b) =>
      a.projectId.localeCompare(b.projectId) ||
      a.order - b.order ||
      a.id.localeCompare(b.id),
  )
  for (const row of ordered) {
    if (!row.parentId || byId.get(row.parentId)?.projectId !== row.projectId) {
      roots.push(row)
      continue
    }
    const siblings = children.get(row.parentId)
    if (siblings) siblings.push(row)
    else children.set(row.parentId, [row])
  }
  const seen = new Set<string>()
  function walk(row: T, depth: number) {
    if (seen.has(row.id)) return
    seen.add(row.id)
    visit(row, depth)
    children.get(row.id)?.forEach((child) => walk(child, depth + 1))
  }
  for (const row of roots) walk(row, 0)
  // Keep malformed cycles visible once, without recursing indefinitely.
  if (seen.size !== rows.length) for (const row of ordered) walk(row, 0)
}

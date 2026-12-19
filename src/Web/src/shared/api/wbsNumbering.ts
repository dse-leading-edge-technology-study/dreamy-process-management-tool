import type { Wbs } from './types'

// Number one project's active hierarchy. A preserved number may belong to a
// different branch after a move, so reserve it before walking any siblings.
export function wbsNumberChanges(
  tasks: Wbs[],
  mode: 'save' | 'backfill',
): Map<string, string> {
  const reserved = new Set<string>()
  const keep = new Set<string>()
  const children = new Map<string | null, Wbs[]>()
  const ids = new Set(tasks.map((task) => task.id))
  for (const task of tasks.toSorted(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  )) {
    const parent =
      task.parentId && ids.has(task.parentId) ? task.parentId : null
    const siblings = children.get(parent) ?? []
    siblings.push(task)
    children.set(parent, siblings)
    if (
      (mode === 'backfill' || task.numberingPolicy !== 'renumber') &&
      task.code.trim() &&
      !reserved.has(task.code)
    ) {
      reserved.add(task.code)
      keep.add(task.id)
    }
  }
  const changes = new Map<string, string>()
  const visit = (parentId: string | null, prefix: string) => {
    let position = 0
    for (const task of children.get(parentId) ?? []) {
      position++
      let code = task.code
      if (!keep.has(task.id)) {
        while (reserved.has(prefix + position)) position++
        code = prefix + position
        reserved.add(code)
        if (task.code !== code) changes.set(task.id, code)
      }
      visit(task.id, code + '.')
    }
  }
  visit(null, '')
  return changes
}

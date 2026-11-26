import type { TimelineMilestone, TimelineRow } from '../../shared/ui'

interface ScheduledTask {
  id: string
  name: string
  startDate: string | null
  endDate: string | null
  kind: string
}

export function timelineForWbs(tasks: readonly ScheduledTask[]) {
  const milestones: TimelineMilestone[] = []
  const rows = tasks.map((task) => {
    const milestoneDate =
      task.kind === 'milestone' ? task.endDate || task.startDate : null
    if (milestoneDate)
      milestones.push({
        id: task.id,
        rowId: task.id,
        date: milestoneDate,
        label: task.name,
      })
    return {
      id: task.id,
      label: task.name,
      start: task.kind === 'milestone' ? null : task.startDate || null,
      end: task.kind === 'milestone' ? null : task.endDate || null,
    }
  })
  return { rows: rows satisfies TimelineRow[], milestones }
}

export function nullableNumber(value: string): number | null {
  return value.trim() === '' ? null : Number(value)
}

export function hierarchyRows<
  T extends { id: string; parentId: string | null; order: number },
>(tasks: readonly T[]): (T & { depth: number })[] {
  const visited = new Set<string>()
  const result: (T & { depth: number })[] = []
  const visit = (task: T, depth: number) => {
    if (visited.has(task.id)) return
    visited.add(task.id)
    result.push({ ...task, depth })
    tasks
      .filter((child) => child.parentId === task.id)
      .sort((a, b) => a.order - b.order)
      .forEach((child) => visit(child, depth + 1))
  }
  tasks
    .filter(
      (task) =>
        !task.parentId || !tasks.some((parent) => parent.id === task.parentId),
    )
    .sort((a, b) => a.order - b.order)
    .forEach((task) => visit(task, 0))
  tasks.forEach((task) => visit(task, 0))
  return result
}

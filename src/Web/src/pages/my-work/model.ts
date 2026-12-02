import type { Activity, DateOnly, Process } from '../../shared/api/types'

export type ProcessFilter = 'all' | 'today' | 'week' | 'overdue'
export type ProcessWarning = 'overdue' | 'blocked'

export function toDateOnly(date: Date): DateOnly {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function weekRange(today: DateOnly): [DateOnly, DateOnly] {
  const date = new Date(`${today}T00:00:00`)
  const offset = (date.getDay() + 6) % 7
  const start = new Date(date)
  start.setDate(date.getDate() - offset)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return [toDateOnly(start), toDateOnly(end)]
}

export function processWarnings(
  process: Process,
  today: DateOnly,
): ProcessWarning[] {
  if (process.status === 'completed') return []
  const warnings: ProcessWarning[] = []
  if (process.endDate < today) warnings.push('overdue')
  if (process.status === 'blocked') warnings.push('blocked')
  return warnings
}

export function filterMyProcesses(
  processes: readonly Process[],
  userId: string,
  projectIds: readonly string[],
  filter: ProcessFilter,
  today: DateOnly,
): Process[] {
  const authorized = new Set(projectIds)
  const [weekStart, weekEnd] = weekRange(today)
  return processes
    .filter(
      (process) =>
        !process.deletedAt &&
        process.status !== 'completed' &&
        process.assigneeIds.includes(userId) &&
        authorized.has(process.projectId),
    )
    .filter((process) => {
      switch (filter) {
        case 'all':
          return true
        case 'today':
          return process.startDate <= today && process.endDate >= today
        case 'week':
          return process.startDate <= weekEnd && process.endDate >= weekStart
        case 'overdue':
          return process.endDate < today
      }
    })
    .sort(
      (a, b) =>
        a.endDate.localeCompare(b.endDate) || a.code.localeCompare(b.code),
    )
}

export function filterActivities(
  activities: readonly Activity[],
  kind: Activity['kind'],
  userId: string,
  projectIds: readonly string[],
): Activity[] {
  const authorized = new Set(projectIds)
  return activities.filter(
    (activity) =>
      activity.kind === kind &&
      activity.userId === userId &&
      authorized.has(activity.projectId),
  )
}

export function activityDestination(activity: Activity): string {
  const project = `/projects/${encodeURIComponent(activity.projectId)}`
  const entity = encodeURIComponent(activity.entityId)
  switch (activity.resource) {
    case 'projects':
      return project
    case 'processes':
      return `${project}/processes/${entity}${activity.kind === 'draft' ? '?edit=1&draft=1' : ''}`
    case 'wbs':
      return `${project}/wbs?selected=${entity}${activity.kind === 'draft' ? '&edit=1&draft=1' : ''}`
    case 'versions':
      return `${project}/versions?selected=${entity}`
    case 'resources':
      return `${project}/capacity?selected=${entity}`
    case 'alerts':
      return `/alerts?projectId=${encodeURIComponent(activity.projectId)}&selected=${entity}`
    case 'changes':
      return `/approvals?selected=${entity}`
    case 'jobs':
      return `/jobs?selected=${entity}`
    case 'integrations':
      return `/admin/integrations?selected=${entity}`
    case 'masters':
      return `/admin?selected=${entity}`
    case 'activities':
      return `/my-work?selected=${entity}`
  }
}

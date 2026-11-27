import type { Activity } from '../../shared/api/types'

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

import type { RefObject } from 'react'
import type {
  ListFilters,
  Process,
  ProcessExportLayout,
  WorkspaceApi,
} from '../../shared/api'
import { getOptionalColumns } from '../processes/columns'
import { getVisibleTree, hasHierarchy } from '../processes/workspace'
import {
  groupProcessRows,
  processColumnText,
  type ProcessTableDisplay,
} from '../processes/tableValues'
import { collectAll } from './collectAll'

export type ProcessViewRef = RefObject<{
  filters: ListFilters
  layout: ProcessExportLayout
  source: string
} | null>

export class ViewChangedError extends Error {}

export function orderedViewRows(rows: Process[], view: ProcessExportLayout) {
  if (hasHierarchy(view))
    return getVisibleTree(rows, view.expandedIds, view.hierarchy)
  const groups = groupProcessRows(rows, view.groupBy)
  return groups ? [...groups.values()].flat() : rows
}

export async function displayRows(
  api: WorkspaceApi,
  projectId: string,
  processes: Process[],
  view: ProcessExportLayout,
  options: Pick<ProcessTableDisplay, 'display' | 'locale' | 't'>,
) {
  const keys = view.columns.map(({ key }) => key)
  const [metadata, resources, changes] = await Promise.all([
    api.getProcessMetadata(projectId),
    keys.includes('resource')
      ? collectAll(api, 'resources', { projectId })
      : undefined,
    keys.includes('status')
      ? collectAll(api, 'changes', { projectId, status: 'pending' })
      : undefined,
  ])
  const allowed = new Set([
    'code',
    'name',
    ...getOptionalColumns(metadata.attributes).map(({ id }) => id),
  ])
  if (!keys.length || keys.some((key) => !allowed.has(key)))
    throw new ViewChangedError()
  const context = {
    ...options,
    metadata,
    resources: resources?.items,
    pendingIds: new Set(
      changes?.items
        .filter((change) => change.status === 'pending')
        .flatMap((change) => change.diffs.map((diff) => diff.entityId)),
    ),
  }
  return orderedViewRows(processes, view).map((row) =>
    Object.fromEntries(
      keys.map((key) => [key, processColumnText(row, key, context)]),
    ),
  )
}

// A single equality joined with AND is equivalent to the status selector.
// Splitting an OR group into separate controls would change its meaning.
export function editableViewFilters(filters: ListFilters) {
  const conditions = filters.conditions ?? []
  if (filters.status || (filters.conjunction === 'or' && conditions.length > 1))
    return filters
  const statuses = conditions.filter(
    ({ field, operator, value }) =>
      field === 'status' &&
      operator === 'eq' &&
      typeof value === 'string' &&
      ['not-started', 'in-progress', 'blocked', 'completed'].includes(value),
  )
  if (statuses.length !== 1) return filters
  return {
    ...filters,
    status: String(statuses[0].value),
    conditions: conditions.filter((c) => c !== statuses[0]),
  }
}

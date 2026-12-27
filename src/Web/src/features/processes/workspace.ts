import type { ListFilters, Process, SearchCondition } from '../../shared/api'
import { addDays, dateOnly } from '../../shared/lib/dateOnly'

export function isBaselineCondition({ field }: SearchCondition) {
  return field === 'baselineStartDelta' || field === 'baselineEndDelta'
}

export type WorkspaceMode = 'horizontal' | 'vertical' | 'list' | 'gantt'
export type Pane = 'list' | 'gantt'
export interface WorkspaceState {
  mode: WorkspaceMode
  selectedIds: string[]
  filters: ListFilters
  startDate: string
  endDate: string
  drawerOpen: boolean
  expandedIds: string[]
  scroll: Record<Pane, { left: number; top: number; positioned?: boolean }>
}
export type WorkspaceAction =
  | { type: 'mode'; mode: WorkspaceMode }
  | { type: 'select'; ids: string[] }
  | { type: 'apply'; filters: ListFilters }
  | { type: 'period'; startDate: string; endDate: string }
  | { type: 'drawer'; open: boolean }
  | { type: 'expand'; ids: string[] }
  | { type: 'scroll'; pane: Pane; left: number; top: number }

export function initialWorkspace(
  mode: WorkspaceMode,
  startDate: string,
  endDate: string,
): WorkspaceState {
  return {
    mode,
    selectedIds: [],
    filters: {},
    startDate,
    endDate,
    drawerOpen: false,
    expandedIds: [],
    scroll: { list: { left: 0, top: 0 }, gantt: { left: 0, top: 0 } },
  }
}
export function workspaceReducer(
  state: WorkspaceState,
  action: WorkspaceAction,
): WorkspaceState {
  switch (action.type) {
    case 'mode':
      return { ...state, mode: action.mode }
    case 'select':
      return { ...state, selectedIds: action.ids }
    case 'apply':
      return { ...state, filters: action.filters, drawerOpen: false }
    case 'period':
      return { ...state, startDate: action.startDate, endDate: action.endDate }
    case 'drawer':
      return { ...state, drawerOpen: action.open }
    case 'expand':
      return { ...state, expandedIds: action.ids }
    case 'scroll':
      return {
        ...state,
        scroll: {
          ...state.scroll,
          [action.pane]: {
            left: action.left,
            top: action.top,
            ...(action.pane === 'gantt' ? { positioned: true } : {}),
          },
        },
      }
  }
}
export const shiftDate = addDays
export function resolveBarColor(colors: {
  warning?: string | null
  row?: string | null
  condition?: string | null
  type?: string | null
}): string | undefined {
  return (
    colors.warning || colors.row || colors.condition || colors.type || undefined
  )
}
export function readSearchFilters(params: URLSearchParams): ListFilters {
  let conditions: SearchCondition[] = []
  try {
    const parsed: unknown = JSON.parse(params.get('conditions') ?? '[]')
    if (Array.isArray(parsed))
      conditions = parsed.filter((value): value is SearchCondition => {
        if (
          !value ||
          typeof value !== 'object' ||
          !('field' in value) ||
          !('operator' in value) ||
          !('value' in value)
        )
          return false
        return (
          typeof value.field === 'string' &&
          typeof value.operator === 'string' &&
          [
            'eq',
            'contains',
            'startsWith',
            'empty',
            'notEmpty',
            'gte',
            'lte',
          ].includes(value.operator) &&
          (value.value == null ||
            typeof value.value === 'string' ||
            typeof value.value === 'number' ||
            typeof value.value === 'boolean')
        )
      })
  } catch {
    conditions = []
  }
  return {
    search: params.get('q') || undefined,
    status: params.get('status') || undefined,
    assigneeId: params.get('assigneeId') || undefined,
    conjunction: params.get('join') === 'or' ? 'or' : 'and',
    conditions,
  }
}
export function writeSearchFilters(
  search: URLSearchParams,
  filters: ListFilters,
) {
  const next = new URLSearchParams(search)
  const fields = {
    q: filters.search,
    status: filters.status,
    assigneeId: filters.assigneeId,
    conditions: filters.conditions?.length
      ? JSON.stringify(filters.conditions)
      : undefined,
  }
  for (const [key, value] of Object.entries(fields)) {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  next.set('join', filters.conjunction ?? 'and')
  return next
}

export function validateDates(start: string, end: string): boolean {
  try {
    if (start) dateOnly(start)
    if (end) dateOnly(end)
    return !start || !end || start <= end
  } catch {
    return false
  }
}
export function getVisibleTree<
  T extends {
    id: string
    parentId: string | null
    projectId: string
    order: number
  },
>(
  rows: readonly T[],
  expandedIds: readonly string[],
): (T & { depth: number })[] {
  const ids = new Set(rows.map((row) => row.id))
  const expanded = new Set(expandedIds)
  const visited = new Set<string>()
  const result: (T & { depth: number })[] = []
  const ordered = [...rows].sort(
    (a, b) =>
      a.projectId.localeCompare(b.projectId) ||
      a.order - b.order ||
      a.id.localeCompare(b.id),
  )
  function visit(row: T, depth: number) {
    if (visited.has(row.id)) return
    visited.add(row.id)
    result.push({ ...row, depth })
    if (expanded.has(row.id))
      ordered
        .filter((child) => child.parentId === row.id)
        .forEach((child) => visit(child, depth + 1))
  }
  ordered
    .filter((row) => !row.parentId || !ids.has(row.parentId))
    .forEach((row) => visit(row, 0))
  return result
}

// Depth within the loaded rows; a row whose parent is not loaded starts at 0.
export function getProcessDepths(
  rows: readonly { id: string; parentId: string | null }[],
): Map<string, number> {
  const parents = new Map(rows.map((row) => [row.id, row.parentId]))
  const depths = new Map<string, number>()
  for (const row of rows) {
    const chain: string[] = []
    let id: string | null = row.id
    while (
      id !== null &&
      parents.has(id) &&
      !depths.has(id) &&
      !chain.includes(id)
    ) {
      chain.push(id)
      id = parents.get(id) ?? null
    }
    let depth = id !== null && depths.has(id) ? depths.get(id)! + 1 : 0
    for (let index = chain.length - 1; index >= 0; index--)
      depths.set(chain[index], depth++)
  }
  return depths
}

/**
 * Summarizes a group heading from leaf processes only (FNC-002 BR-007).
 * Parents are excluded because their progress and effort are rolled up from
 * their children, so counting both would double count the same work.
 */
export function summarizeGroup(
  rows: readonly Pick<Process, 'progress' | 'effort' | 'unit' | 'aggregated'>[],
): { progress: number | null; effort: Map<string, number> } {
  const leaves = rows.filter((row) => !row.aggregated)
  const effort = new Map<string, number>()
  for (const row of leaves)
    effort.set(row.unit, (effort.get(row.unit) ?? 0) + (row.effort ?? 0))
  return {
    progress: leaves.length
      ? leaves.reduce((sum, row) => sum + row.progress, 0) / leaves.length
      : null,
    effort,
  }
}

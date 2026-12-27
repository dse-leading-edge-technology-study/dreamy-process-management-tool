import { addDays, dateOnly, toUTCDate } from '../../shared/lib/dateOnly'
import type { CapacityRow, WorkspaceApi } from '../../shared/api'

export function capacityStatus(
  capacity: number | null,
  demand: number | null,
  policy?: { warningThreshold: number; overloadThreshold: number },
): {
  status: 'unknown' | 'no-capacity' | 'normal' | 'warning' | 'overload'
  ratio: number | null
} {
  if (capacity === null || demand === null)
    return { status: 'unknown', ratio: null }
  if (capacity === 0)
    return { status: demand > 0 ? 'no-capacity' : 'normal', ratio: null }
  const ratio = (demand / capacity) * 100
  return {
    status: policy
      ? ratio > policy.overloadThreshold
        ? 'overload'
        : ratio >= policy.warningThreshold
          ? 'warning'
          : 'normal'
      : 'unknown',
    ratio,
  }
}

// Cells show a rounded integer without "%" and cap at 5 characters so every
// ratio fits a day column; the exact value stays in the label and tooltip.
export function capacityCellLabel(ratio: number) {
  const rounded = Math.round(ratio) || 0
  return rounded >= 10000 ? '9999+' : String(rounded)
}

type CapacityInput = Omit<CapacityRow, 'remaining'>
type Scale = 'day' | 'week' | 'month'

function addNullable(a: number | null, b: number | null) {
  return a === null || b === null ? null : a + b
}

// A legacy response with no breakdown cannot distinguish missing effort
// from an unknown total. Preserve its null instead of assuming zero.
function mergeDemand(a: CapacityInput, b: CapacityInput) {
  if (!a.contributions || !b.contributions)
    return { demand: addNullable(a.demand, b.demand), contributions: undefined }
  const byProcess = new Map(
    a.contributions.map((item) => [item.processId, item]),
  )
  for (const item of b.contributions) {
    const previous = byProcess.get(item.processId)
    byProcess.set(
      item.processId,
      previous
        ? {
            processId: item.processId,
            demand:
              previous.demand === null && item.demand === null
                ? null
                : (previous.demand ?? 0) + (item.demand ?? 0),
            incomplete: previous.incomplete || item.incomplete,
          }
        : item,
    )
  }
  const contributions = [...byProcess.values()]
  const strictDemand = a.strictDemand || b.strictDemand
  const demand =
    contributions.length &&
    (contributions.every((item) => item.demand === null) ||
      (strictDemand && contributions.some((item) => item.incomplete)))
      ? null
      : contributions.reduce((sum, item) => sum + (item.demand ?? 0), 0)
  return { demand, contributions, ...(strictDemand && { strictDemand: true }) }
}

export async function loadProjectCapacity(
  api: WorkspaceApi,
  projectIds: readonly string[],
  period: { startDate: string; endDate: string },
  signal?: AbortSignal,
) {
  if (projectIds.length && api.getProjectCapacity)
    return api.getProjectCapacity(projectIds, period, signal)
  // The existing HTTP API only exposes per-project results.
  const results = await Promise.all(
    projectIds.map((id) => api.getCapacity(id, period, signal)),
  )
  return {
    items: combineProjectCapacity(results.map((result) => result.items)),
    policy: results[0]?.policy,
    calculatedAt: results.map((result) => result.calculatedAt).sort()[0],
  }
}

export function combineProjectCapacity(
  projects: readonly (readonly CapacityRow[])[],
): CapacityRow[] {
  const rows = new Map<string, CapacityRow>()
  for (const project of projects) {
    for (const row of project) {
      const key = JSON.stringify([row.resourceId, row.date, row.unit])
      const previous = rows.get(key)
      if (!previous) {
        rows.set(key, { ...row, processIds: [...row.processIds] })
        continue
      }
      if (previous.capacity !== row.capacity)
        throw new Error('Inconsistent capacity for shared resource')
      const merged = mergeDemand(previous, row)
      const { demand } = merged
      rows.set(key, {
        ...previous,
        ...merged,
        remaining:
          previous.capacity === null || demand === null
            ? null
            : previous.capacity - demand,
        processIds: [...new Set([...previous.processIds, ...row.processIds])],
      })
    }
  }
  return [...rows.values()]
}

export function rollupResourceCapacity(
  rows: readonly CapacityRow[],
  resources: readonly { id: string; parentId: string | null }[],
): CapacityRow[] {
  const parents = new Map(
    resources.map((resource) => [resource.id, resource.parentId]),
  )
  const descendantKeys = new Set<string>()
  for (const row of rows) {
    const visited = new Set([row.resourceId])
    let id = parents.get(row.resourceId)
    while (id && !visited.has(id)) {
      visited.add(id)
      descendantKeys.add(JSON.stringify([id, row.date, row.unit]))
      id = parents.get(id)
    }
  }
  const result = new Map<string, CapacityRow>()
  for (const row of rows) {
    const capacity =
      row.capacity === null &&
      row.demand === 0 &&
      row.processIds.length === 0 &&
      descendantKeys.has(JSON.stringify([row.resourceId, row.date, row.unit]))
        ? 0
        : row.capacity
    const visited = new Set<string>()
    let id: string | null | undefined = row.resourceId
    while (id && !visited.has(id)) {
      visited.add(id)
      const key = JSON.stringify([id, row.date, row.unit])
      const prior = result.get(key)
      if (!prior) {
        result.set(key, {
          ...row,
          resourceId: id,
          capacity,
          remaining:
            capacity === null || row.demand === null
              ? null
              : capacity - row.demand,
          processIds: [...row.processIds],
        })
      } else {
        const totalCapacity = addNullable(prior.capacity, capacity)
        const merged = mergeDemand(prior, row)
        const { demand } = merged
        result.set(key, {
          ...prior,
          capacity: totalCapacity,
          ...merged,
          remaining:
            totalCapacity === null || demand === null
              ? null
              : totalCapacity - demand,
          processIds: [...new Set([...prior.processIds, ...row.processIds])],
        })
      }
      id = parents.get(id)
    }
  }
  return [...result.values()]
}

export function initialCapacityPeriod(
  project: { startDate: string; endDate: string },
  today: string,
) {
  try {
    const startDate = dateOnly(project.startDate)
    const endDate = dateOnly(project.endDate)
    if (startDate <= endDate) return { startDate, endDate }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
  return { startDate: today, endDate: addDays(today, 27) }
}

export function capacityPeriodStart(
  date: string,
  scale: Scale,
  weekStartsOn: 0 | 1,
) {
  if (scale === 'month') return `${date.slice(0, 7)}-01`
  if (scale === 'week') {
    return addDays(
      date,
      -((toUTCDate(date).getUTCDay() - weekStartsOn + 7) % 7),
    )
  }
  return date
}

export function nextCapacityPeriod(date: string, scale: Scale) {
  if (scale !== 'month') return addDays(date, scale === 'week' ? 7 : 1)
  const next = toUTCDate(date)
  next.setUTCMonth(next.getUTCMonth() + 1)
  return next.toISOString().slice(0, 10)
}

export function resourceScope(
  resources: readonly { id: string; parentId: string | null }[],
  id: string,
): Set<string> {
  const included = new Set<string>()
  const visit = (resourceId: string) => {
    if (included.has(resourceId)) return
    included.add(resourceId)
    resources
      .filter((resource) => resource.parentId === resourceId)
      .forEach((resource) => visit(resource.id))
  }
  visit(id)
  return included
}

export function groupCapacity(
  rows: readonly CapacityInput[],
  scale: Scale,
  filters: { resourceId?: string; startDate?: string; endDate?: string },
  weekStartsOn: 0 | 1 = 1,
): CapacityInput[] {
  const groups = new Map<string, CapacityInput>()
  for (const row of rows) {
    if (filters.resourceId && row.resourceId !== filters.resourceId) continue
    if (
      (filters.startDate && row.date < filters.startDate) ||
      (filters.endDate && row.date > filters.endDate)
    )
      continue
    const date = capacityPeriodStart(row.date, scale, weekStartsOn)
    const key = JSON.stringify([row.resourceId, row.unit, date])
    const prior = groups.get(key)
    if (!prior)
      groups.set(key, { ...row, date, processIds: [...row.processIds] })
    else
      groups.set(key, {
        ...prior,
        ...mergeDemand(prior, row),
        capacity:
          prior.capacity === null || row.capacity === null
            ? null
            : prior.capacity + row.capacity,
        processIds: [...new Set([...prior.processIds, ...row.processIds])],
      })
  }
  return [...groups.values()]
}

// Round the display only. Distribute leftover hundredths by largest
// remainder so the visible rows add up to the displayed bucket total.
export function displayedContributions(row: CapacityInput | undefined) {
  const known = (row?.contributions ?? []).flatMap((item) =>
    item.demand === null
      ? []
      : [{ id: item.processId, exact: item.demand * 100 }],
  )
  const remainder =
    Math.round(
      row?.demand == null
        ? known.reduce((sum, item) => sum + item.exact, 0)
        : row.demand * 100,
    ) - known.reduce((sum, item) => sum + Math.floor(item.exact), 0)
  const fraction = (value: number) => value - Math.floor(value)
  known.sort((a, b) => fraction(b.exact) - fraction(a.exact))
  return new Map(
    known.map(({ id, exact }, index) => [
      id,
      (Math.floor(exact) + (index < remainder ? 1 : 0)) / 100,
    ]),
  )
}

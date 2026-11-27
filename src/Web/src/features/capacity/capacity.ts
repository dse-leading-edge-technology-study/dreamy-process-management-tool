import { addDays, toUTCDate } from '../../shared/lib/dateOnly'
import type { CapacityRow } from '../../shared/api'

export function capacityStatus(
  capacity: number | null,
  demand: number | null,
  policy?: { warningThreshold: number; overloadThreshold: number },
): { status: string; ratio: number | null } {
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

type CapacityInput = Omit<CapacityRow, 'remaining'>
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
  scale: 'day' | 'week' | 'month',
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
    const date =
      scale === 'day'
        ? row.date
        : scale === 'month'
          ? `${row.date.slice(0, 7)}-01`
          : addDays(
              row.date,
              -((toUTCDate(row.date).getUTCDay() - weekStartsOn + 7) % 7),
            )
    const key = JSON.stringify([row.resourceId, row.unit, date])
    const prior = groups.get(key)
    if (!prior)
      groups.set(key, { ...row, date, processIds: [...row.processIds] })
    else
      groups.set(key, {
        ...prior,
        demand:
          prior.demand === null || row.demand === null
            ? null
            : prior.demand + row.demand,
        capacity:
          prior.capacity === null || row.capacity === null
            ? null
            : prior.capacity + row.capacity,
        processIds: [...new Set([...prior.processIds, ...row.processIds])],
      })
  }
  return [...groups.values()]
}

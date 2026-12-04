import { addDays, dateOnly, toUTCDate } from '../../shared/lib/dateOnly'
import type { CapacityRow } from '../../shared/api'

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

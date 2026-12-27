import { addDays } from '../../shared/lib/dateOnly'
import type { ViewReport } from '../documents/viewReport'
import {
  nextCapacityPeriod,
  type groupCapacity,
  type capacityStatus,
} from './capacity'

type Cell = ReturnType<typeof groupCapacity>[number] & {
  // Some capacity providers only supply totals.
  contributions?: readonly { incomplete: boolean }[]
}
type Period = { startDate: string; endDate: string }
type Input = {
  timelineRows: readonly { id: string; label: string }[]
  cellsByResource: ReadonlyMap<string, ReadonlyMap<string, readonly Cell[]>>
  period: Period
  scale: 'day' | 'week' | 'month'
  projectIds: readonly string[]
  calculatedAt?: string
  periodLabel: (period: Period) => string
  statusOf: (row: Cell) => ReturnType<typeof capacityStatus>
  t: (key: string) => string
}

// One record per visible resource, time bucket and unit. The table can be
// virtualized and some of the buckets therefore have no rendered cell.
export function capacityReport({
  timelineRows,
  cellsByResource,
  period,
  scale,
  projectIds,
  calculatedAt,
  periodLabel,
  statusOf,
  t,
}: Input): ViewReport {
  const rows: ViewReport['rows'] = []
  let hasBreakdown = false
  for (const resource of timelineRows) {
    const buckets = cellsByResource.get(resource.id)
    if (!buckets) continue
    for (const date of [...buckets.keys()].sort()) {
      const next = nextCapacityPeriod(date, scale)
      const label = periodLabel({
        startDate: date < period.startDate ? period.startDate : date,
        endDate: next > period.endDate ? period.endDate : addDays(next, -1),
      })
      for (const row of buckets.get(date) ?? []) {
        const { ratio, status } = statusOf(row)
        const { contributions } = row
        if (contributions) hasBreakdown = true
        rows.push({
          resource: resource.label,
          period: label,
          unit: row.unit,
          capacity: row.capacity,
          demand: row.demand,
          ratio: ratio === null ? null : Number(ratio.toFixed(2)),
          status: t(status),
          count: row.processIds.length,
          incompleteCount:
            contributions?.filter((item) => item.incomplete).length ?? null,
        })
      }
    }
  }
  const fields = [
    'resource',
    'period',
    'unit',
    'capacity',
    'demand',
    'ratio',
    'status',
    'count',
  ]
  if (hasBreakdown) fields.push('incompleteCount')
  return {
    rows,
    projectIds,
    calculatedAt,
    columns: fields.map((key) => ({
      key,
      label: key === 'ratio' ? t(key) + ' (%)' : t(key),
    })),
  }
}

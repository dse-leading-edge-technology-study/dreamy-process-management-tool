import type { CapacityRow, Resource } from '../../shared/api'
import {
  capacityStatus,
  rollupResourceCapacity,
} from '../../features/capacity/capacity'

function peakScore(row: CapacityRow) {
  const { ratio, status } = capacityStatus(row.capacity, row.demand)
  return status === 'no-capacity' ? Infinity : (ratio ?? -1)
}

export function resourceLoad(
  items: CapacityRow[],
  resources: Resource[],
  resourceId: string,
) {
  const ids = new Set(resources.map((row) => row.id))
  const rows = rollupResourceCapacity(
    items.filter((row) => ids.has(row.resourceId)),
    resources,
  ).filter(
    (row) =>
      ids.has(row.resourceId) && (!resourceId || row.resourceId === resourceId),
  )
  let peak: CapacityRow | undefined
  for (const row of rows) {
    if (!peak || peakScore(row) > peakScore(peak)) peak = row
  }
  return {
    peak,
    rows: rows.filter((row) => row.resourceId === peak?.resourceId),
  }
}

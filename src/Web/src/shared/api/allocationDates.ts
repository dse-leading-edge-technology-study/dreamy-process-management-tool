import { addDays, daysBetween } from '../lib/dateOnly'
import type { Master, Process } from './types'

type Period = Pick<Process, 'startDate' | 'endDate'>

export function keepsAllocationDates(masters: readonly Master[]) {
  return (
    masters.find(
      (master) =>
        master.kind === 'capacity-policy' &&
        master.status === 'published' &&
        !master.deletedAt,
    )?.values.allocationMove === 'keep'
  )
}

// Apply the displacement only once, after all dependency and parent changes.
// A bound that covered the whole task should still cover its new last day.
export function movedAllocations(
  before: Process,
  after: Period,
  keepDates = false,
) {
  if (keepDates) return before.resourceAllocations
  const offset = daysBetween(before.startDate, after.startDate)
  return before.resourceAllocations?.map((allocation) => {
    const { effectiveStartDate: start, effectiveEndDate: end } = allocation
    const shiftedStart = start && addDays(start, offset)
    const shiftedEnd = end && addDays(end, offset)
    return {
      ...allocation,
      effectiveStartDate: shiftedStart,
      effectiveEndDate:
        end === before.endDate &&
        (!shiftedStart || shiftedStart <= after.endDate)
          ? after.endDate
          : shiftedEnd,
    }
  })
}

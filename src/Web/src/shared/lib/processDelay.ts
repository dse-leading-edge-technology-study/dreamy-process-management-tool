import type { DateOnly } from './dateOnly'
import { daysBetween } from './dateOnly'

interface DelayTarget {
  status: string
  endDate: DateOnly
  actualEndDate: DateOnly | null
}

// An actual completion can be late without requiring any further work.
export function currentDelayDays(process: DelayTarget, today: DateOnly) {
  return process.status === 'completed'
    ? null
    : processDelayDays(process, today)
}

// Days past the planned end date: until today while open, or until the actual end once completed.
export function processDelayDays(
  process: DelayTarget,
  today: DateOnly,
): number | null {
  const end = process.status === 'completed' ? process.actualEndDate : today
  if (!end) return null
  const days = daysBetween(process.endDate, end)
  return days > 0 ? days : null
}

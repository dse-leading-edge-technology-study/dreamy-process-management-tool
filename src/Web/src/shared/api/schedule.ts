import { addDays, toUTCDate } from '../lib/dateOnly'
import { problem } from './errors'
import type { Master, Process } from './types'

type Period = Pick<Process, 'startDate' | 'endDate'>
type Calendar = Pick<Master, 'workingWeekdays' | 'holidays' | 'calendarDetails'>

export function workingDayPredicate(calendar: Calendar | undefined) {
  const weekdays = new Set(calendar?.workingWeekdays ?? [1, 2, 3, 4, 5])
  const holidays = new Set(calendar?.holidays)
  const workingDates = new Set(calendar?.calendarDetails?.workingDates)
  return (date: string) =>
    !holidays.has(date) &&
    (workingDates.has(date) || weekdays.has(toUTCDate(date).getUTCDay()))
}

export function scheduleCalendar(calendar: Calendar | undefined) {
  // Finite exceptions alone cannot guarantee a next (or previous) workday.
  if (
    !calendar?.workingWeekdays.some(
      (day) => Number.isInteger(day) && day >= 0 && day < 7,
    )
  )
    throw problem(422, 'calendar-no-working-days')
  const working = workingDayPredicate(calendar)
  function step(date: string, direction: number) {
    const next = addDays(date, direction)
    if (!/^\d{4}-/.test(next)) throw problem(422, 'invalid-date')
    return next
  }
  function adjust(date: string) {
    while (!working(date)) date = step(date, 1)
    return date
  }
  function move(date: string, offset: number) {
    if (!Number.isSafeInteger(offset)) throw problem(422, 'invalid-date')
    const direction = Math.sign(offset)
    while (offset !== 0) {
      date = step(date, direction)
      if (working(date)) offset -= direction
    }
    return adjust(date)
  }
  function duration(period: Period) {
    if (period.startDate > period.endDate) throw problem(422, 'invalid-date')
    let days = 0
    for (let date = period.startDate; ; date = step(date, 1)) {
      if (working(date)) days++
      if (date === period.endDate) break
    }
    return Math.max(1, days)
  }
  function relocate(period: Period, target: string) {
    const startDate = adjust(target)
    return { startDate, endDate: move(startDate, duration(period) - 1) }
  }
  return { adjust, move, relocate }
}

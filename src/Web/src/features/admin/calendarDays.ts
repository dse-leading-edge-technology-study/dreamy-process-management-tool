import type { CalendarDetails, LocalizedName, Master } from '../../shared/api'
import { addDays, daysBetween } from '../../shared/lib/dateOnly'

export type CalendarDays = Pick<Master, 'holidays' | 'workingWeekdays'> & {
  calendarDetails: CalendarDetails
}

export function calendarDays(master: Master | null): CalendarDays {
  return {
    holidays: [...new Set(master?.holidays)],
    workingWeekdays: master?.workingWeekdays ?? [],
    calendarDetails: master?.calendarDetails ?? {
      importHolidays: true,
      holidayNames: {},
      workingDates: [],
      overtime: {},
      leave: [],
    },
  }
}

export type DayChange =
  | { kind: 'holiday'; names?: LocalizedName }
  | { kind: 'working' | 'reset' }
  | { kind: 'overtime'; hours: number }
  | { kind: 'leave' | 'cancelLeave'; resourceId: string; name: string }

export function setCalendarRange(
  calendar: CalendarDays,
  start: string,
  end: string,
  change: DayChange,
): CalendarDays {
  const dates = Array.from(
    { length: daysBetween(start, end) + 1 },
    (_, index) => addDays(start, index),
  )
  const details = calendar.calendarDetails
  if (change.kind === 'leave' || change.kind === 'cancelLeave') {
    const { resourceId, name } = change
    const leave = details.leave.filter(
      (row) =>
        row.resourceId !== resourceId || row.date < start || row.date > end,
    )
    if (change.kind === 'leave') {
      for (const date of dates) leave.push({ resourceId, date, name })
    }
    return { ...calendar, calendarDetails: { ...details, leave } }
  }

  const holidays = new Set(calendar.holidays)
  const workingDates = new Set(details.workingDates)
  const holidayNames = { ...details.holidayNames }
  const overtime = { ...details.overtime }
  for (const date of dates) {
    holidays.delete(date)
    workingDates.delete(date)
    delete holidayNames[date]
    delete overtime[date]
    if (change.kind === 'holiday') {
      holidays.add(date)
      if (change.names) holidayNames[date] = change.names
    } else if (change.kind === 'working' || change.kind === 'overtime') {
      workingDates.add(date)
      if (change.kind === 'overtime') overtime[date] = change.hours
    }
  }
  return {
    ...calendar,
    holidays: [...holidays].sort(),
    calendarDetails: {
      ...details,
      holidayNames,
      workingDates: [...workingDates].sort(),
      overtime,
    },
  }
}

import {
  addDays,
  daysBetween,
  formatDateOnly,
  formatPreferenceDate,
  toUTCDate,
  type DateOnly,
  type DateFormat,
} from '../lib/dateOnly'

export type WeekLabelMode = 'start' | 'iso' | 'month'
export interface AxisPeriod {
  date: DateOnly
  startIndex: number
  endIndex: number
}

export function timelineHeaderHeight(
  scale: 'day' | 'week' | 'month',
  tierHeight = 28,
) {
  return scale === 'month' ? tierHeight * 2 : tierHeight * 3
}

// Approximates the rendered width of a 0.78rem label with 4px padding on each side.
const labelWidth = (label: string) =>
  [...label].reduce(
    (sum, character) => sum + (character.charCodeAt(0) > 0xff ? 13 : 8),
    8,
  )

export function fittingLabel(
  labels: readonly string[],
  width: number,
): string | undefined {
  return labels.find((label) => labelWidth(label) <= width)
}

export function axisPeriods(
  dates: readonly DateOnly[],
  unit: 'year' | 'month' | 'week',
  weekStartsOn: 0 | 1,
): AxisPeriod[] {
  const periods: AxisPeriod[] = []
  let previousKey = ''
  dates.forEach((date, index) => {
    const key =
      unit === 'week'
        ? addDays(date, -((toUTCDate(date).getUTCDay() - weekStartsOn + 7) % 7))
        : date.slice(0, unit === 'year' ? 4 : 7)
    if (key !== previousKey) {
      periods.push({
        date: unit === 'week' ? key : date,
        startIndex: index,
        endIndex: index + 1,
      })
      previousKey = key
    } else periods[periods.length - 1].endIndex = index + 1
  })
  return periods
}

export function weekLabel(
  date: DateOnly,
  mode: WeekLabelMode,
  locale: string,
  dateFormat: DateFormat | undefined,
  weekStartsOn: 0 | 1,
): { label: string; number?: number; month?: string } {
  if (mode === 'start')
    return {
      label: dateFormat
        ? formatPreferenceDate(date, dateFormat, { includeYear: false })
        : formatDateOnly(date, locale, { month: 'numeric', day: 'numeric' }),
    }
  if (mode === 'iso') {
    // ISO weeks always start on Monday, independently of the display week start.
    const monday = addDays(date, -((toUTCDate(date).getUTCDay() + 6) % 7))
    const thursday = addDays(monday, 3)
    const january4 = `${thursday.slice(0, 4)}-01-04`
    const firstMonday = addDays(
      january4,
      -((toUTCDate(january4).getUTCDay() + 6) % 7),
    )
    return { label: '', number: daysBetween(firstMonday, monday) / 7 + 1 }
  }
  const first = `${date.slice(0, 7)}-01`
  const offset = (toUTCDate(first).getUTCDay() - weekStartsOn + 7) % 7
  return {
    label: '',
    number: Math.floor((Number(date.slice(8)) - 1 + offset) / 7) + 1,
    month: formatDateOnly(date, locale, { month: 'short' }),
  }
}

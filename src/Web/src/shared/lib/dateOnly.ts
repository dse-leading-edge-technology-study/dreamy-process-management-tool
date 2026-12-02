export type DateOnly = string
const DAY = 86_400_000

export function toDateOnly(date: Date, timeZone: string): DateOnly {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type: string) => parts.find((p) => p.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function dateOnly(value: string): DateOnly {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new RangeError('Invalid date-only value')
  const date = new Date(`${value}T00:00:00.000Z`)
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new RangeError('Invalid calendar date')
  return value
}
export function toUTCDate(value: DateOnly): Date {
  return new Date(`${dateOnly(value)}T00:00:00.000Z`)
}
export function addDays(value: DateOnly, days: number): DateOnly {
  if (!Number.isInteger(days)) throw new RangeError('Days must be an integer')
  return new Date(toUTCDate(value).getTime() + days * DAY)
    .toISOString()
    .slice(0, 10)
}
export function daysBetween(start: DateOnly, end: DateOnly): number {
  return (toUTCDate(end).getTime() - toUTCDate(start).getTime()) / DAY
}
export function formatDateOnly(
  value: DateOnly,
  locale = 'ja-JP',
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  },
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: 'UTC',
  }).format(toUTCDate(value))
}
export function formatDateTime(
  value: string,
  locale = 'ja-JP',
  timeZone = 'Asia/Tokyo',
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(value))
}
export type DateFormat = 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy'
export function formatPreferenceDate(
  value: DateOnly,
  format: DateFormat = 'yyyy-MM-dd',
  options: { includeYear?: boolean } = {},
): string {
  const [year, month, day] = dateOnly(value).split('-')
  if (options.includeYear === false)
    return format === 'yyyy-MM-dd'
      ? `${month}-${day}`
      : format === 'dd/MM/yyyy'
        ? `${day}/${month}`
        : `${month}/${day}`
  return format === 'dd/MM/yyyy'
    ? `${day}/${month}/${year}`
    : format === 'MM/dd/yyyy'
      ? `${month}/${day}/${year}`
      : value
}
export function parsePreferenceDate(
  text: string,
  format: DateFormat = 'yyyy-MM-dd',
): DateOnly | null {
  const pattern =
    format === 'yyyy-MM-dd'
      ? /^(\d{4})-(\d{1,2})-(\d{1,2})$/
      : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
  const match = pattern.exec(text.trim())
  if (!match) return null
  const [first, second, third] = [match[1], match[2], match[3]]
  const [year, month, day] =
    format === 'yyyy-MM-dd'
      ? [first, second, third]
      : format === 'dd/MM/yyyy'
        ? [third, second, first]
        : [third, first, second]
  try {
    return dateOnly(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`)
  } catch {
    return null
  }
}
export type TimeFormat = 'HH:mm' | 'h:mm a'
export interface DateTimeDisplayPreferences {
  locale: string
  dateFormat: DateFormat
  timeFormat: TimeFormat
  timeZone: string
}
export function formatPreferenceDateTime(
  value: string,
  preferences: DateTimeDisplayPreferences,
): string {
  const locale =
    preferences.locale === 'en'
      ? 'en-US'
      : preferences.locale === 'ja'
        ? 'ja-JP'
        : preferences.locale
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: preferences.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: preferences.timeFormat === 'HH:mm' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hourCycle: preferences.timeFormat === 'HH:mm' ? 'h23' : 'h12',
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? ''
  const date = formatPreferenceDate(
    `${part('year')}-${part('month')}-${part('day')}`,
    preferences.dateFormat,
  )
  const period = part('dayPeriod')
  return `${date} ${part('hour')}:${part('minute')}${period ? ` ${period}` : ''}`
}
export function formatPreferenceNumber(
  value: number,
  preferences: { numberFormat: 'ja' | 'en' },
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(
    preferences.numberFormat === 'en' ? 'en-US' : 'ja-JP',
    options,
  ).format(value)
}

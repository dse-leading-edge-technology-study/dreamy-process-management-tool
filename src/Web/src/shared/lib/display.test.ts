import { describe, expect, it } from 'vitest'
import { formatPreferenceDateTime, formatPreferenceNumber } from './dateOnly'

describe('saved display preferences', () => {
  it('applies timestamp timezone, date pattern and independently selected clock format', () => {
    const preferences = {
      locale: 'en' as const,
      dateFormat: 'yyyy-MM-dd' as const,
      timeFormat: 'HH:mm' as const,
      timeZone: 'Asia/Tokyo',
    }
    expect(formatPreferenceDateTime('2026-11-02T23:30:00Z', preferences)).toBe(
      '2026-11-03 08:30',
    )
    expect(
      formatPreferenceDateTime('2026-11-02T23:30:00Z', {
        ...preferences,
        dateFormat: 'dd/MM/yyyy',
        timeFormat: 'h:mm a',
        timeZone: 'America/New_York',
      }),
    ).toBe('02/11/2026 6:30 PM')
    expect(
      formatPreferenceDateTime('2026-11-02T00:05:00Z', {
        ...preferences,
        timeZone: 'UTC',
      }),
    ).toBe('2026-11-02 00:05')
  })
  it('formats numbers using the separate saved number locale', () => {
    const options = {
      style: 'unit' as const,
      unit: 'kilometer',
      unitDisplay: 'long' as const,
    }
    expect(
      formatPreferenceNumber(1234.5, { numberFormat: 'ja' }, options),
    ).toContain('キロメートル')
    expect(
      formatPreferenceNumber(1234.5, { numberFormat: 'en' }, options),
    ).toContain('kilometers')
  })
})

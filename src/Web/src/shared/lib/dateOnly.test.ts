import { describe, expect, it } from 'vitest'
import {
  addDays,
  dateOnly,
  daysBetween,
  formatDateOnly,
  formatPreferenceDate,
  formatDateTime,
} from './dateOnly'

describe('date-only values', () => {
  it('preserves the calendar day across locales and DST boundaries', () => {
    expect(formatDateOnly('2026-03-08', 'en-US', { dateStyle: 'medium' })).toBe(
      'Mar 8, 2026',
    )
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01')
    expect(daysBetween('2026-03-08', '2026-03-09')).toBe(1)
  })
  it('rejects impossible or non date-only values', () => {
    expect(() => dateOnly('2026-02-30')).toThrow()
    expect(() => dateOnly('2026-01-01T12:00:00Z')).toThrow()
    expect(() => addDays('2026-01-01', 0.5)).toThrow()
  })
  it('converts actual UTC timestamps but never converts calendar-only values', () => {
    expect(
      formatDateTime('2026-03-08T23:00:00Z', 'en-US', 'Asia/Tokyo'),
    ).toContain('Mar 9, 2026')
    expect(formatDateOnly('2026-03-08')).toContain('2026')
  })
  it('formats configured date patterns without timezone conversion', () => {
    expect(formatPreferenceDate('2026-03-08', 'yyyy-MM-dd')).toBe('2026-03-08')
    expect(formatPreferenceDate('2026-03-08', 'dd/MM/yyyy')).toBe('08/03/2026')
    expect(formatPreferenceDate('2026-03-08', 'MM/dd/yyyy')).toBe('03/08/2026')
  })
})

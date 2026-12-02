import { describe, expect, it } from 'vitest'
import {
  axisPeriods,
  fittingLabel,
  timelineHeaderHeight,
  weekLabel,
} from './timelineAxis'

describe('calendar axis periods', () => {
  it('keeps partial months and leap days in contiguous calendar periods', () => {
    const dates = ['2028-02-28', '2028-02-29', '2028-03-01']
    expect(axisPeriods(dates, 'month', 1)).toEqual([
      { date: '2028-02-28', startIndex: 0, endIndex: 2 },
      { date: '2028-03-01', startIndex: 2, endIndex: 3 },
    ])
    expect(axisPeriods([], 'year', 1)).toEqual([])
  })
  it('anchors a partial first week to the configured start date', () => {
    expect(
      axisPeriods(['2027-01-01', '2027-01-02', '2027-01-03'], 'week', 0),
    ).toEqual([
      { date: '2026-12-27', startIndex: 0, endIndex: 2 },
      { date: '2027-01-03', startIndex: 2, endIndex: 3 },
    ])
  })
  it('uses ISO week years around New Year without local timezone shifts', () => {
    expect(weekLabel('2027-01-01', 'iso', 'en-US', undefined, 0).number).toBe(
      53,
    )
    expect(weekLabel('2027-01-04', 'iso', 'en-US', undefined, 1).number).toBe(1)
    expect(weekLabel('2025-12-29', 'iso', 'en-US', undefined, 1).number).toBe(1)
  })
  it('counts a partial month-opening week and honors Sunday versus Monday starts', () => {
    expect(weekLabel('2026-11-02', 'month', 'en-US', undefined, 1)).toEqual({
      label: '',
      month: 'Nov',
      number: 2,
    })
    expect(weekLabel('2026-11-01', 'month', 'en-US', undefined, 0).number).toBe(
      1,
    )
    expect(weekLabel('2026-11-08', 'month', 'en-US', undefined, 0).number).toBe(
      2,
    )
  })
  it('chooses the first label that fits a period and sizes the header per scale', () => {
    expect(fittingLabel(['2028年', '28'], 60)).toBe('2028年')
    expect(fittingLabel(['2028年', '28'], 36)).toBe('28')
    expect(fittingLabel(['2028年', '28'], 18)).toBeUndefined()
    expect(timelineHeaderHeight('month')).toBe(56)
    expect(timelineHeaderHeight('week')).toBe(84)
    expect(timelineHeaderHeight('day')).toBe(84)
    expect(timelineHeaderHeight('week', 20)).toBe(60)
    expect(timelineHeaderHeight('month', 20)).toBe(40)
  })
})

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingPosition, useTimelineNavigation } from './useTimelineNavigation'

const project = { startDate: '2026-10-01', endDate: '2027-03-31' }
const today = '2026-12-25'
const afterEnd = '2027-04-01'
const done = {
  id: '1',
  status: 'completed',
  startDate: '2026-10-01',
  endDate: '2026-10-02',
}
const partial = { ...done, id: '2', status: 'open', endDate: null }
const open = {
  ...done,
  id: '3',
  status: 'in-progress',
  startDate: '2026-11-01',
  endDate: '2026-11-09',
}
const rows = [done, partial, open]
describe('timeline opening', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
  })
  it('includes both project boundaries and opens on the actual project start when requested', () => {
    for (const date of [today, project.startDate, project.endDate])
      expect(openingPosition(project, rows, date, undefined)).toEqual({
        date,
        align: 'center',
      })
    expect(openingPosition(project, rows, afterEnd, 'start')).toEqual({
      date: project.startDate,
      align: 'start',
    })
  })
  it('keeps the first visible unfinished bar in display order, skipping completed and partial rows', () => {
    const another = { ...open, id: '4', startDate: '2026-10-07' }
    for (const date of ['2026-09-30', afterEnd]) {
      expect(
        openingPosition(project, [...rows, another], date, 'today'),
      ).toEqual({ date: open.startDate, rowId: '3', align: 'center' })
    }
    expect(
      openingPosition(project, [partial, done], afterEnd, 'today'),
    ).toMatchObject({ rowId: '1' })
    expect(openingPosition(project, [partial], afterEnd, 'today')).toEqual({
      date: project.startDate,
      align: 'start',
    })
  })
  it('only requests more rows when no unfinished bar has been found outside project dates', () => {
    expect(
      openingPosition(
        project,
        [done],
        afterEnd,
        'today',
        undefined,
        project,
        true,
      ),
    ).toBeNull()
    expect(
      openingPosition(
        project,
        [done],
        afterEnd,
        'today',
        undefined,
        project,
        false,
      ),
    ).toMatchObject({ rowId: done.id })
    expect(
      openingPosition(
        project,
        [done],
        today,
        'today',
        undefined,
        project,
        true,
      ),
    ).toEqual({ date: today, align: 'center' })
    expect(
      openingPosition(
        project,
        [done, open],
        afterEnd,
        'today',
        undefined,
        project,
        true,
      ),
    ).toMatchObject({ rowId: open.id })
  })
  it('locates a milestone with only an end date and clips bars crossing the display boundary', () => {
    const milestone = {
      ...partial,
      kind: 'milestone',
      startDate: null,
      endDate: '2026-11-21',
    }
    expect(
      openingPosition(project, [milestone, open], afterEnd, 'today'),
    ).toEqual({ date: milestone.endDate, rowId: '2', align: 'center' })
    const earlier = {
      ...open,
      id: 'earlier',
      startDate: '2026-08-01',
      endDate: '2026-09-30',
    }
    const overlap = { ...earlier, id: 'overlap', endDate: '2026-10-04' }
    expect(
      openingPosition(project, [earlier, overlap, open], afterEnd, 'today'),
    ).toEqual({ date: project.startDate, rowId: 'overlap', align: 'center' })
  })
  it('restores a day in the displayed period only if requested and still reachable', () => {
    const previous = '2026-09-25'
    expect(openingPosition(project, rows, today, 'previous', previous)).toEqual(
      { date: today, align: 'center' },
    )
    expect(
      openingPosition(project, rows, today, 'previous', previous, {
        ...project,
        startDate: '2026-09-24',
      }),
    ).toEqual({ date: previous, align: 'start' })
    expect(
      openingPosition(project, rows, today, 'today', open.startDate),
    ).toEqual({ date: today, align: 'center' })
  })
  const options = {
    screen: 'wbs' as 'wbs' | 'processes',
    userId: 'reader',
    projectId: 'project',
    project,
    rows,
    today,
    preference: 'previous' as const,
    ready: true,
  }
  it('stores the leftmost day per account, project and screen, and honours manual requests after restoration', () => {
    const { result, rerender } = renderHook(useTimelineNavigation, {
      initialProps: options,
    })
    act(() => result.current.navigation.remember?.(open.startDate))
    for (const scope of [
      { userId: 'other' },
      { projectId: 'other' },
      { screen: 'processes' as const },
    ]) {
      rerender({ ...options, ...scope })
      expect(result.current.navigation.target?.date).toBe(today)
    }
    rerender(options)
    expect(result.current.navigation.target?.date).toBe(open.startDate)
    act(() => result.current.navigation.onPositioned())
    expect(result.current.navigation.target).toBeUndefined()
    act(() => result.current.showToday())
    expect(result.current.navigation.target).toEqual({
      date: today,
      align: 'center',
    })
    act(() => result.current.navigation.onPositioned())
    expect(result.current.navigation.target).toBeUndefined()
  })
  it('does not override a deep link, scroll during loading or fail if storage is blocked', () => {
    const { result, rerender } = renderHook(useTimelineNavigation, {
      initialProps: { ...options, ready: false, skipOpening: false },
    })
    expect(result.current.navigation.target).toBeUndefined()
    rerender({ ...options, skipOpening: true })
    expect(result.current.navigation.target).toBeUndefined()
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('2026-99-00')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('disabled')
    })
    rerender({ ...options, skipOpening: false })
    expect(result.current.navigation.target?.date).toBe(today)
    expect(() => result.current.navigation.remember?.(today)).not.toThrow()
  })
})

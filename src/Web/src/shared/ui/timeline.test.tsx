import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Timeline } from './Timeline'

describe('Timeline', () => {
  it('retains unscheduled rows and represents milestones without inventing dates', () => {
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[{ id: '1', label: 'Unscheduled', start: null, end: null }]}
        milestones={[
          { id: 'm', rowId: '1', date: '2026-11-02', label: 'Review' },
        ]}
      />,
    )
    expect(screen.getByText('Unscheduled')).toBeVisible()
    expect(screen.getByRole('img', { name: /Review/ })).toBeVisible()
  })
  it('selects and proposes keyboard moves and endpoint edits without mutating rows', async () => {
    const row = {
      id: '1',
      label: 'Task',
      start: '2026-11-03',
      end: '2026-11-05',
    }
    const onMove = vi.fn(),
      onResize = vi.fn(),
      onSelectionChange = vi.fn(),
      onRowClick = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[row]}
        onMove={onMove}
        onResize={onResize}
        onSelectionChange={onSelectionChange}
        onRowClick={onRowClick}
      />,
    )
    await userEvent.click(screen.getByRole('checkbox'))
    expect(onSelectionChange).toHaveBeenCalledWith(['1'])
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.keyDown(bar, { key: 'ArrowRight' })
    expect(onMove).toHaveBeenCalledWith('1', '2026-11-04', '2026-11-06')
    fireEvent.keyDown(screen.getAllByRole('button', { name: /期間変更/ })[0], {
      key: 'ArrowRight',
    })
    expect(onResize).toHaveBeenCalledWith('1', '2026-11-04', '2026-11-05')
    expect(row.start).toBe('2026-11-03')
  })
  it('reports visible ranges and scroll state for server acquisition', () => {
    const onVisibleRangeChange = vi.fn(),
      onScrollChange = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[{ id: '1', label: 'Task', start: null, end: null }]}
        onVisibleRangeChange={onVisibleRangeChange}
        onScrollChange={onScrollChange}
      />,
    )
    expect(onVisibleRangeChange).toHaveBeenCalledWith(0, 0)
    fireEvent.scroll(screen.getByRole('region'), {
      target: { scrollTop: 20, scrollLeft: 100 },
    })
    expect(onScrollChange).toHaveBeenCalledWith({
      scrollLeft: 100,
      scrollTop: 20,
    })
  })
  it('proposes pointer movement and endpoint changes without firing the row action after dragging', () => {
    const onMove = vi.fn(),
      onResize = vi.fn(),
      onRowClick = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
        ]}
        onMove={onMove}
        onResize={onResize}
        onRowClick={onRowClick}
      />,
    )
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 172 })
    expect(onMove).toHaveBeenCalledWith('1', '2026-11-05', '2026-11-07')
    fireEvent.click(bar)
    expect(onRowClick).not.toHaveBeenCalled()
    const [left, right] = screen.getAllByRole('button', { name: /期間変更/ })
    fireEvent.pointerDown(left, { pointerId: 2, clientX: 100 })
    fireEvent.pointerUp(left, { pointerId: 2, clientX: 280 })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-05', '2026-11-05')
    fireEvent.pointerDown(right, { pointerId: 3, clientX: 100 })
    fireEvent.pointerUp(right, { pointerId: 3, clientX: -100 })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-03', '2026-11-03')
  })
  it('ignores stationary or cancelled gestures and keeps protected bars selectable', () => {
    const onMove = vi.fn(),
      onRowClick = vi.fn(),
      onSelectionChange = vi.fn()
    const row = {
      id: '1',
      label: 'Task',
      start: '2026-11-03',
      end: '2026-11-05',
    }
    const { rerender } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[row]}
        onMove={onMove}
      />,
    )
    let bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerDown(bar, { pointerId: 2, clientX: 100 })
    fireEvent.pointerCancel(bar, { pointerId: 2 })
    fireEvent.pointerUp(bar, { pointerId: 2, clientX: 200 })
    expect(onMove).not.toHaveBeenCalled()
    rerender(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[{ ...row, disabled: true }]}
        selectedIds={['1']}
        onSelectionChange={onSelectionChange}
        onMove={onMove}
        onRowClick={onRowClick}
      />,
    )
    bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.keyDown(bar, { key: 'ArrowRight' })
    fireEvent.pointerDown(bar, { pointerId: 3, clientX: 100 })
    fireEvent.pointerUp(bar, { pointerId: 3, clientX: 200 })
    fireEvent.click(bar)
    expect(onMove).not.toHaveBeenCalled()
    expect(onSelectionChange).toHaveBeenCalledWith([])
    expect(onRowClick).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onSelectionChange).toHaveBeenLastCalledWith([])
  })
  it('preserves controlled scrolling and composes overlays with compressed nonworking dates', () => {
    const overlay = vi.fn(({ position }) => (
      <span>
        {position('2026-10-31')}/{position('2026-12-02')}
      </span>
    ))
    const { rerender } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        scale="month"
        rows={[
          {
            id: '1',
            label: 'Wide task',
            start: '2026-10-28',
            end: '2026-12-03',
          },
        ]}
        holidays={['2026-11-03']}
        compressHolidays
        scrollLeft={120}
        scrollTop={25}
        renderOverlay={overlay}
      />,
    )
    expect(screen.getByRole('region').scrollLeft).toBe(120)
    expect(screen.getByRole('region').scrollTop).toBe(25)
    expect(overlay).toHaveBeenCalled()
    rerender(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        scale="week"
        rows={[
          {
            id: '1',
            label: 'Wide task',
            start: '2026-10-28',
            end: '2026-12-03',
          },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: /Wide task:/ })).toBeVisible()
  })
  it('keeps compressed holiday dates available without overlapping day labels', () => {
    const props = {
      start: '2026-11-06',
      end: '2026-11-11',
      rows: [],
      dateFormat: 'yyyy-MM-dd' as const,
      holidays: ['2026-11-10'],
    }
    const { rerender } = render(<Timeline {...props} compressHolidays />)

    expect(screen.getByTitle('2026-11-06')).not.toHaveStyle({ fontSize: '0px' })
    for (const date of ['2026-11-07', '2026-11-08', '2026-11-10']) {
      const holiday = screen.getByTitle(date)
      expect(holiday).toHaveTextContent(date.slice(5))
      expect(holiday).toHaveStyle({ fontSize: '0px' })
    }
    expect(screen.getByTitle('2026-11-09')).not.toHaveStyle({ fontSize: '0px' })

    rerender(<Timeline {...props} />)
    expect(screen.getByTitle('2026-11-07')).not.toHaveStyle({ fontSize: '0px' })

    rerender(
      <Timeline {...props} scale="week" weekStartsOn={0} compressHolidays />,
    )
    expect(screen.getByTitle('2026-11-08')).not.toHaveStyle({ fontSize: '0px' })
  })
  it('clamps keyboard endpoint proposals and handles empty ranges', () => {
    const onResize = vi.fn(),
      onMove = vi.fn()
    const { rerender } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-03' },
        ]}
        onResize={onResize}
        onMove={onMove}
      />,
    )
    const [left, right] = screen.getAllByRole('button', { name: /期間変更/ })
    fireEvent.keyDown(left, { key: 'ArrowLeft' })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-02', '2026-11-03')
    fireEvent.keyDown(right, { key: 'ArrowLeft' })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-03', '2026-11-03')
    fireEvent.keyDown(right, { key: 'ArrowRight' })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-03', '2026-11-04')
    fireEvent.keyDown(right, { key: 'Tab' })
    fireEvent.keyDown(screen.getByRole('button', { name: /Task:/ }), {
      key: 'ArrowLeft',
    })
    expect(onMove).toHaveBeenLastCalledWith('1', '2026-11-02', '2026-11-02')
    rerender(<Timeline start="2026-11-30" end="2026-11-01" rows={[]} />)
    expect(screen.getByRole('status')).toBeVisible()
  })
  it('preserves project grouping rows without treating them as selectable work', () => {
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[
          {
            id: 'project',
            label: 'Project',
            start: null,
            end: null,
            group: true,
          },
          {
            id: 'task',
            label: 'Task',
            start: '2026-11-03',
            end: '2026-11-05',
            progress: 50,
          },
        ]}
        onSelectionChange={() => {}}
      />,
    )
    expect(screen.getByText('Project').tagName).toBe('STRONG')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Task:/ })).toBeVisible()
  })
})

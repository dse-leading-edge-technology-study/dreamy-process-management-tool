import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Timeline } from './Timeline'

describe('Timeline', () => {
  it.each(['day', 'week', 'month'] as const)(
    'shows only the complete task name on the bar at %s scale',
    (scale) => {
      render(
        <Timeline
          start="2026-11-01"
          end="2026-11-30"
          scale={scale}
          rows={[
            {
              id: '1',
              label: 'PJ-2026-001-2 Procurement · 25%',
              barLabel: 'Procurement',
              start: '2026-11-03',
              end: '2026-11-03',
            },
          ]}
        />,
      )
      const bar = screen.getByRole('button', { name: /PJ-2026-001-2.*:/ })
      expect(bar).toHaveTextContent(/^Procurement$/)
      expect(bar).toHaveAttribute('title', expect.stringContaining('25%'))
    },
  )
  it('resizes the label pane with the keyboard and pointer without changing dates', () => {
    const onLabelWidthChange = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        labelWidth={320}
        onLabelWidthChange={onLabelWidthChange}
        rows={[{ id: '1', label: 'Task', start: null, end: null }]}
      />,
    )
    const separator = screen.getByRole('separator')
    expect(separator).toHaveAttribute('aria-valuenow', '320')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    expect(onLabelWidthChange).toHaveBeenLastCalledWith(340)
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 180 })
    fireEvent.pointerUp(separator, { pointerId: 1, clientX: 180 })
    expect(onLabelWidthChange).toHaveBeenLastCalledWith(400)
  })
  it('clamps pane resizing and cancels a drag without saving it', () => {
    const onLabelWidthChange = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        labelWidth={320}
        onLabelWidthChange={onLabelWidthChange}
        rows={[{ id: '1', label: 'Task', start: null, end: null }]}
      />,
    )
    const separator = screen.getByRole('separator')
    fireEvent.keyDown(separator, { key: 'Home' })
    expect(onLabelWidthChange).toHaveBeenLastCalledWith(160)
    fireEvent.keyDown(separator, { key: 'End' })
    expect(onLabelWidthChange).toHaveBeenLastCalledWith(960)
    onLabelWidthChange.mockClear()
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 5000 })
    expect(separator).toHaveAttribute('aria-valuenow', '960')
    fireEvent.pointerCancel(separator, { pointerId: 1 })
    expect(separator).toHaveAttribute('aria-valuenow', '320')
    expect(onLabelWidthChange).not.toHaveBeenCalled()
  })
  it('keeps the resize separator mounted while a width is being saved', () => {
    const onLabelWidthChange = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        labelResizeDisabled
        onLabelWidthChange={onLabelWidthChange}
        rows={[{ id: '1', label: 'Task', start: null, end: null }]}
      />,
    )
    const separator = screen.getByRole('separator')
    expect(separator).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    fireEvent.pointerDown(separator, { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(separator, { pointerId: 1, clientX: 180 })
    expect(onLabelWidthChange).not.toHaveBeenCalled()
  })
  it('explains unavailable resize actions without presenting inert row links', async () => {
    const user = userEvent.setup()
    const onResize = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[
          {
            id: 'locked',
            label: 'Approved task',
            start: '2026-11-03',
            end: '2026-11-05',
            disabled: true,
            disabledReason: 'Approved schedules cannot be changed.',
          },
        ]}
        onResize={onResize}
      />,
    )
    expect(
      screen.queryByRole('button', { name: 'Approved task' }),
    ).not.toBeInTheDocument()
    const actions = screen.getAllByRole('group', { name: /Approved task/ })
    expect(actions).toHaveLength(2)
    await user.tab()
    await user.tab()
    expect(actions[0]).toHaveFocus()
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Approved schedules cannot be changed.',
    )
    await user.keyboard('{ArrowRight}{Enter}')
    expect(onResize).not.toHaveBeenCalled()
  })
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
  it('shows the proposed position and dates while a bar is being moved', () => {
    const onMove = vi.fn()
    const row = {
      id: '1',
      label: 'Task',
      start: '2026-11-03',
      end: '2026-11-05',
    }
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        dateFormat="yyyy-MM-dd"
        rows={[row]}
        onMove={onMove}
      />,
    )
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 172 })

    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-05 – 2026-11-07',
    )
    expect(container.querySelector('[data-gesture-preview]')).toHaveStyle({
      left: '144px',
      width: '108px',
    })
    expect(bar.parentElement).toHaveStyle({ left: '72px', width: '108px' })
    expect(onMove).not.toHaveBeenCalled()
    expect(row.start).toBe('2026-11-03')

    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 172 })
    expect(onMove).toHaveBeenCalledExactlyOnceWith(
      '1',
      '2026-11-05',
      '2026-11-07',
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(container.querySelector('[data-gesture-preview]')).toBeNull()
  })
  it.each([
    {
      handle: 0,
      delta: 36,
      start: '2026-11-04',
      end: '2026-11-05',
      left: '108px',
      width: '72px',
    },
    {
      handle: 1,
      delta: 72,
      start: '2026-11-03',
      end: '2026-11-07',
      left: '72px',
      width: '180px',
    },
    {
      handle: 0,
      delta: 180,
      start: '2026-11-05',
      end: '2026-11-05',
      left: '144px',
      width: '36px',
    },
  ])(
    'shows the clamped proposed period while resizing handle $handle',
    ({ handle, delta, start, end, left, width }) => {
      const onResize = vi.fn()
      const { container } = render(
        <Timeline
          start="2026-11-01"
          end="2026-11-30"
          dateFormat="yyyy-MM-dd"
          rows={[
            { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
          ]}
          onResize={onResize}
        />,
      )
      const endpoint = screen.getAllByRole('button', { name: /期間変更/ })[
        handle
      ]
      fireEvent.pointerDown(endpoint, { pointerId: 1, clientX: 100 })
      fireEvent.pointerMove(endpoint, { pointerId: 1, clientX: 100 + delta })

      expect(screen.getByRole('status')).toHaveTextContent(`${start} – ${end}`)
      expect(container.querySelector('[data-gesture-preview]')).toHaveStyle({
        left,
        width,
      })
      expect(onResize).not.toHaveBeenCalled()

      fireEvent.pointerUp(endpoint, { pointerId: 1, clientX: 100 + delta })
      expect(onResize).toHaveBeenCalledExactlyOnceWith('1', start, end)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    },
  )
  it('uses the compressed calendar for the preview and the released dates', () => {
    const onMove = vi.fn()
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        dateFormat="yyyy-MM-dd"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-06', end: '2026-11-09' },
        ]}
        compressHolidays
        onMove={onMove}
      />,
    )
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 142 })
    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-08 – 2026-11-11',
    )
    expect(container.querySelector('[data-gesture-preview]')).toHaveStyle({
      left: '192px',
      width: '114px',
    })
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 142 })
    expect(onMove).toHaveBeenCalledExactlyOnceWith(
      '1',
      '2026-11-08',
      '2026-11-11',
    )
  })
  it('keeps the active gesture when another pointer moves or is released', () => {
    const onMove = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        dateFormat="yyyy-MM-dd"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
        ]}
        onMove={onMove}
      />,
    )
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(bar, { pointerId: 2, clientX: 172 })
    fireEvent.pointerUp(bar, { pointerId: 2, clientX: 172 })
    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-03 – 2026-11-05',
    )
    expect(onMove).not.toHaveBeenCalled()

    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 136 })
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 136 })
    expect(onMove).toHaveBeenCalledExactlyOnceWith(
      '1',
      '2026-11-04',
      '2026-11-06',
    )
  })
  it('keeps tracking a dragged bar outside the displayed date range', () => {
    const onMove = vi.fn()
    render(
      <Timeline
        start="2026-11-01"
        end="2026-11-10"
        dateFormat="yyyy-MM-dd"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
        ]}
        onMove={onMove}
      />,
    )
    const bar = screen.getByRole('button', { name: /Task:/ })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 500 })
    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-14 – 2026-11-16',
    )
    expect(bar).toBeInTheDocument()
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 500 })
    expect(onMove).toHaveBeenCalledExactlyOnceWith(
      '1',
      '2026-11-14',
      '2026-11-16',
    )
  })
  it('accepts a new gesture when a removed bar loses pointer capture', () => {
    const onMove = vi.fn()
    const rows = [
      { id: '1', label: 'First', start: '2026-11-03', end: '2026-11-05' },
      { id: '2', label: 'Second', start: '2026-11-06', end: '2026-11-08' },
    ]
    const { rerender } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        dateFormat="yyyy-MM-dd"
        rows={rows}
        onMove={onMove}
      />,
    )
    const first = screen.getByRole('button', { name: /First:/ })
    fireEvent.pointerDown(first, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(first, { pointerId: 1, clientX: 136 })
    rerender(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        dateFormat="yyyy-MM-dd"
        rows={[rows[1]]}
        onMove={onMove}
      />,
    )
    fireEvent.lostPointerCapture(document, { pointerId: 1 })

    const second = screen.getByRole('button', { name: /Second:/ })
    fireEvent.pointerDown(second, { pointerId: 2, clientX: 100 })
    fireEvent.pointerMove(second, { pointerId: 2, clientX: 136 })
    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-07 – 2026-11-09',
    )
    fireEvent.pointerUp(second, { pointerId: 2, clientX: 136 })
    expect(onMove).toHaveBeenCalledExactlyOnceWith(
      '2',
      '2026-11-07',
      '2026-11-09',
    )
  })
  it.each(['pointerCancel', 'lostPointerCapture'] as const)(
    'discards the live preview without changing dates on %s',
    (event) => {
      const onMove = vi.fn()
      const { container } = render(
        <Timeline
          start="2026-11-01"
          end="2026-11-30"
          rows={[
            { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
          ]}
          onMove={onMove}
        />,
      )
      const bar = screen.getByRole('button', { name: /Task:/ })
      fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
      fireEvent.pointerMove(bar, { pointerId: 1, clientX: 136 })
      expect(screen.getByRole('status')).toBeVisible()

      fireEvent[event](bar, { pointerId: 1 })
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(container.querySelector('[data-gesture-preview]')).toBeNull()
      fireEvent.pointerUp(bar, { pointerId: 1, clientX: 136 })
      expect(onMove).not.toHaveBeenCalled()
    },
  )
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

import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Timeline, type TimelineProps } from './Timeline'
import styles from './timeline.module.css'

function stubResizeObserver() {
  const observers: { target?: Element; resize: () => void }[] = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private entry: { target?: Element; resize: () => void }
      constructor(callback: ResizeObserverCallback) {
        this.entry = { resize: () => callback([], this) }
        observers.push(this.entry)
      }
      observe(target: Element) {
        this.entry.target = target
      }
      unobserve() {}
      disconnect() {}
    },
  )
  return observers
}

describe('Timeline', () => {
  it('clips feature overlays to the gantt track instead of the fixed label pane', () => {
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[
          { id: '1', label: 'Task', start: '2026-11-03', end: '2026-11-05' },
        ]}
        scrollLeft={100}
        renderOverlay={() => <svg />}
      />,
    )
    const overlay = container.querySelector(`.${styles.featureOverlay}`)
    expect(overlay).not.toBeNull()
    expect((overlay as HTMLElement).style.overflow).toBe('hidden')
    expect((overlay as HTMLElement).style.zIndex).toBe('2')
  })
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
  it('keeps the hierarchy control separate from the name and respects its column minimum', () => {
    const open = vi.fn()
    const toggle = vi.fn()
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        labelColumns={[{ id: 'name', label: 'Name', minWidth: 184 }]}
        onRowClick={open}
        rows={[
          {
            id: '1',
            label: 'Design',
            labelValues: { name: 'Design' },
            labelPrefix: <button onClick={toggle}>Collapse</button>,
            parent: true,
            start: '2026-11-03',
            end: '2026-11-05',
          },
        ]}
      />,
    )
    expect(screen.getByRole('separator')).toHaveAttribute(
      'aria-valuemin',
      '184',
    )
    expect(container.querySelector('[data-parent="true"]')).toHaveClass(
      styles.bar,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    expect(toggle).toHaveBeenCalledOnce()
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Design' }))
    expect(open).toHaveBeenCalledOnce()
  })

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
  it('groups the axis by year and month across a year boundary', () => {
    render(
      <Timeline start="2026-12-28" end="2027-01-05" rows={[]} locale="ja-JP" />,
    )
    expect(screen.getByText('2026年')).toBeVisible()
    expect(screen.getByText('2027年')).toBeVisible()
    expect(screen.getByText('12月')).toBeVisible()
    expect(screen.getByText('1月')).toBeVisible()
    expect(screen.getByTitle('2026/12/28')).toHaveTextContent('月')
  })
  it('offers start-date, ISO and month-relative week labels', async () => {
    render(
      <Timeline
        start="2026-12-28"
        end="2027-01-10"
        scale="week"
        rows={[]}
        locale="ja-JP"
      />,
    )
    expect(screen.getByTitle('2026/12/28')).toHaveTextContent('12/28')
    const setting = screen.getByRole('combobox', { name: '週の表示' })
    await userEvent.selectOptions(setting, 'iso')
    expect(screen.getByTitle('2026/12/28')).toHaveTextContent('第53週')
    expect(screen.getByTitle('2027/01/04')).toHaveTextContent('第1週')
    await userEvent.selectOptions(setting, 'month')
    expect(screen.getByTitle('2026/12/28')).toHaveTextContent('12月 第5週')
    expect(screen.getByTitle('2027/01/04')).toHaveTextContent('1月 第2週')
  })
  it('shows only the bars when row labels are shown elsewhere', () => {
    const onWeekLabelModeChange = vi.fn()
    const row = {
      id: '1',
      label: 'PJ-1 Task',
      start: '2026-11-03',
      end: '2026-11-05',
    }
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        scale="week"
        dateFormat="yyyy-MM-dd"
        rows={[row]}
        showLabels={false}
        weekLabelMode="iso"
        onWeekLabelModeChange={onWeekLabelModeChange}
        labelColumns={[{ id: 'name', label: 'Name' }]}
        onSelectionChange={() => {}}
        onLabelWidthChange={() => {}}
        onMove={() => {}}
      />,
    )
    expect(container.querySelector(`.${styles.corner}`)).toBeNull()
    expect(container.querySelector(`.${styles.label}`)).toBeNull()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByTitle('2026-11-02')).toHaveTextContent('第45週')
    const bar = screen.getByRole('button', { name: /PJ-1 Task:/ })
    expect(bar.parentElement).toHaveStyle({ left: '36px' })
    fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 136 })
    expect(screen.getByRole('status')).toHaveTextContent(
      '2026-11-05 – 2026-11-07',
    )
    fireEvent.pointerUp(bar, { pointerId: 1, clientX: 136 })
  })
  it('groups ISO weeks from Monday even when the display week starts on Sunday', async () => {
    render(
      <Timeline
        start="2027-01-03"
        end="2027-01-16"
        scale="week"
        weekStartsOn={0}
        rows={[]}
        locale="ja-JP"
      />,
    )
    expect(screen.getByTitle('2027/01/10')).toHaveTextContent('1/10')
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '週の表示' }),
      'iso',
    )
    expect(screen.getByTitle('2026/12/28')).toHaveTextContent('第53週')
    expect(screen.getByTitle('2027/01/04')).toHaveTextContent('第1週')
    expect(screen.getByTitle('2027/01/11')).toHaveTextContent('第2週')
    expect(screen.queryByTitle('2027/01/10')).not.toBeInTheDocument()
  })
  it('renders month labels over the entire month rather than one day', () => {
    render(
      <Timeline
        start="2026-11-01"
        end="2026-12-31"
        scale="month"
        rows={[]}
        locale="ja-JP"
      />,
    )
    const november = screen.getByText('11月').parentElement!
    expect(parseFloat(november.style.width)).toBeGreaterThanOrEqual(240)
    expect(screen.queryByTitle('2026/11/02')).not.toBeInTheDocument()
  })
  it('fills and resizes the monthly viewport while keeping compressed body positions aligned', () => {
    let resize: (() => void) | undefined
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          resize = () => callback([], this)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    const overlay = vi.fn<NonNullable<TimelineProps['renderOverlay']>>(
      () => null,
    )
    const { unmount } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        scale="month"
        rows={[]}
        compressHolidays
        renderOverlay={overlay}
      />,
    )
    const viewport = screen.getByRole('region')
    expect(overlay.mock.lastCall?.[0].width).toBeCloseTo(760)
    Object.defineProperty(viewport, 'clientWidth', {
      configurable: true,
      value: 1440,
    })
    act(() => resize?.())
    const context = overlay.mock.lastCall![0]
    expect(context.width).toBeCloseTo(1200)
    expect(context.position('2026-12-01')).toBeCloseTo(context.width)
    expect(
      context.position('2026-11-02') - context.position('2026-11-01'),
    ).toBeLessThan(
      context.position('2026-11-03') - context.position('2026-11-02'),
    )
    unmount()
    vi.unstubAllGlobals()
  })
  it('keeps the fitted monthly scale when gestures cross the displayed range', () => {
    const observers = stubResizeObserver()
    const onResize = vi.fn()
    const props: TimelineProps = {
      start: '2026-11-01',
      end: '2026-11-30',
      scale: 'month',
      rows: [
        { id: '1', label: 'Task', start: '2026-11-01', end: '2026-11-30' },
      ],
      onResize,
    }
    const { rerender, unmount } = render(
      <Timeline {...props} start="2026-11-30" end="2026-11-01" />,
    )
    rerender(<Timeline {...props} />)
    const viewport = screen.getByRole('region')
    const viewportObserver = observers.findLast(
      (observer) => observer.target === viewport,
    )
    expect(viewportObserver).toBeDefined()
    Object.defineProperty(viewport, 'clientWidth', {
      configurable: true,
      value: 1440,
    })
    act(() => viewportObserver?.resize())
    const [left, right] = screen.getAllByRole('button', { name: /期間変更/ })
    fireEvent.pointerDown(right, { pointerId: 1, clientX: 100 })
    fireEvent.pointerUp(right, { pointerId: 1, clientX: 180 })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-11-01', '2026-12-02')
    fireEvent.pointerDown(left, { pointerId: 2, clientX: 100 })
    fireEvent.pointerUp(left, { pointerId: 2, clientX: 20 })
    expect(onResize).toHaveBeenLastCalledWith('1', '2026-10-30', '2026-11-30')
    unmount()
    vi.unstubAllGlobals()
  })
  it('keeps dates unchanged when gestures on fractional monthly widths do not move', () => {
    const observers = stubResizeObserver()
    const onMove = vi.fn()
    const onResize = vi.fn()
    const rows = [
      ...Array.from({ length: 8 }, (_, index) => {
        const date = `2026-11-${String(index * 4 + 2).padStart(2, '0')}`
        return { id: date, label: date, start: date, end: date }
      }),
      {
        id: 'clipped',
        label: 'clipped',
        start: '2026-10-29',
        end: '2026-12-03',
      },
    ]
    const { unmount } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        scale="month"
        rows={rows}
        height={2000}
        onMove={onMove}
        onResize={onResize}
      />,
    )
    const viewport = screen.getByRole('region')
    Object.defineProperty(viewport, 'clientWidth', {
      configurable: true,
      value: 1000,
    })
    act(() =>
      observers.findLast((observer) => observer.target === viewport)?.resize(),
    )
    let pointerId = 0
    for (const target of [
      ...screen.getAllByRole('button', { name: /期間変更/ }),
      ...rows.map((row) =>
        screen.getByRole('button', { name: new RegExp(`^${row.label}:`) }),
      ),
    ]) {
      for (const clientX of [37, 100]) {
        pointerId++
        fireEvent.pointerDown(target, { pointerId, clientX })
        fireEvent.pointerUp(target, { pointerId, clientX })
      }
    }
    expect(onMove).not.toHaveBeenCalled()
    expect(onResize).not.toHaveBeenCalled()
    unmount()
    vi.unstubAllGlobals()
  })
  it('abbreviates or hides labels of narrow partial periods without losing their names', () => {
    const { rerender } = render(
      <Timeline start="2028-12-31" end="2029-01-10" rows={[]} locale="ja-JP" />,
    )
    const year = screen.getByTitle('2028年')
    expect(year.querySelector('[aria-hidden="true"]')).toHaveTextContent('28')
    expect(year).toHaveTextContent('2028年')
    rerender(
      <Timeline
        start="2028-12-31"
        end="2029-01-08"
        scale="week"
        rows={[]}
        locale="ja-JP"
      />,
    )
    expect(
      screen.getByTitle('2028年').querySelector('[aria-hidden="true"]'),
    ).toBeNull()
    expect(screen.getByTitle('2028年')).toHaveTextContent('2028年')
    expect(
      screen.getByTitle('2029/01/08').querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent('8')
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
  it('activates the blank track without treating its checkbox as an edit target', async () => {
    const row = { id: '1', label: 'Task', start: null, end: null }
    const activate = vi.fn()
    const edit = vi.fn()
    const { container } = render(
      <Timeline
        start="2026-11-01"
        end="2026-11-30"
        rows={[row]}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
        onRowActivate={activate}
        onRowDoubleClick={edit}
      />,
    )
    await userEvent.dblClick(screen.getByRole('checkbox'))
    expect(activate).not.toHaveBeenCalled()
    expect(edit).not.toHaveBeenCalled()
    const track = container.querySelector(`.${styles.track}`)
    expect(track).not.toBeNull()
    if (track) fireEvent.click(track, { clientX: 120, clientY: 80, detail: 1 })
    expect(activate).toHaveBeenCalledExactlyOnceWith(
      row,
      expect.objectContaining({ clientX: 120, clientY: 80, detail: 1 }),
    )
  })
  it('allows bar clicks to extend and clear selection when row clicks also select a label', async () => {
    function SelectableTimeline() {
      const [selected, setSelected] = useState(['1'])
      return (
        <Timeline
          start="2026-11-01"
          end="2026-11-30"
          rows={[
            { id: '1', label: 'First task', start: null, end: null },
            {
              id: '2',
              label: 'Second task',
              start: '2026-11-03',
              end: '2026-11-05',
            },
          ]}
          selectedIds={selected}
          onSelectionChange={setSelected}
          onRowClick={(row) => setSelected([row.id])}
        />
      )
    }

    render(<SelectableTimeline />)
    const first = screen.getByRole('checkbox', { name: /First task/ })
    const second = screen.getByRole('checkbox', { name: /Second task/ })
    const bar = screen.getByRole('button', { name: /Second task:/ })
    await userEvent.click(bar)
    expect(first).toBeChecked()
    expect(second).toBeChecked()
    await userEvent.click(bar)
    expect(first).toBeChecked()
    expect(second).not.toBeChecked()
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
      expect(holiday).toHaveTextContent(String(Number(date.slice(8))))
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
  it('recomputes compressed dates when the calendar opens Saturday and closes Friday', () => {
    const props = {
      start: '2026-11-06',
      end: '2026-11-08',
      rows: [],
      dateFormat: 'yyyy-MM-dd' as const,
      compressHolidays: true,
    }
    const { rerender } = render(<Timeline {...props} />)
    expect(screen.getByTitle('2026-11-07')).toHaveStyle({ width: '6px' })
    rerender(
      <Timeline {...props} isWorkingDay={(date) => date === '2026-11-07'} />,
    )
    expect(screen.getByTitle('2026-11-06')).toHaveStyle({ width: '6px' })
    expect(screen.getByTitle('2026-11-07')).toHaveStyle({ width: '36px' })
    expect(screen.getByTitle('2026-11-07')).toHaveAttribute(
      'data-holiday',
      'false',
    )
    expect(screen.getByTitle('2026-11-08')).toHaveStyle({ width: '6px' })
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

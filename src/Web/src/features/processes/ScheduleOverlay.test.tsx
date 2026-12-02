import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Change, Process, Version } from '../../shared/api'
import { seedData } from '../../shared/api/seed'
import { addDays, daysBetween } from '../../shared/lib/dateOnly'
import { Timeline } from '../../shared/ui'
import { ScheduleOverlay } from './ScheduleOverlay'

type Point = { x: number; y: number }
type Box = { left: number; right: number; top: number; bottom: number }
type DependencyType = NonNullable<Process['dependencyLinks']>[number]['type']

function pathPoints(path: string): Point[] {
  const tokens = path.match(/[MHV]|-?\d+(?:\.\d+)?/g) ?? []
  const points: Point[] = []
  let x = 0
  let y = 0
  for (let i = 0; i < tokens.length;) {
    const command = tokens[i++]
    if (command === 'M') {
      x = Number(tokens[i++])
      y = Number(tokens[i++])
    } else if (command === 'H') {
      x = Number(tokens[i++])
    } else if (command === 'V') {
      y = Number(tokens[i++])
    } else {
      throw new Error(`Unexpected dependency path command: ${command}`)
    }
    points.push({ x, y })
  }
  return points
}

function crossesInterior(from: Point, to: Point, box: Box): boolean {
  if (from.x === to.x)
    return (
      from.x > box.left &&
      from.x < box.right &&
      Math.max(Math.min(from.y, to.y), box.top) <
        Math.min(Math.max(from.y, to.y), box.bottom)
    )
  if (from.y === to.y)
    return (
      from.y > box.top &&
      from.y < box.bottom &&
      Math.max(Math.min(from.x, to.x), box.left) <
        Math.min(Math.max(from.x, to.x), box.right)
    )
  throw new Error('Dependency lines must be orthogonal')
}

function interactiveTimeline(type: DependencyType, compressHolidays = false) {
  const [first, second, third] = seedData().processes.slice(1, 4)
  const processes: Process[] = [
    {
      ...first,
      name: 'Predecessor',
      startDate: '2026-11-03',
      endDate: '2026-11-05',
      dependencies: [],
      actualStartDate: null,
      actualEndDate: null,
    },
    {
      ...second,
      name: 'Moving',
      startDate: '2026-11-06',
      endDate: '2026-11-09',
      dependencies: [first.id],
      dependencyLinks: [{ processId: first.id, type, lag: 0 }],
      actualStartDate: null,
      actualEndDate: null,
    },
    {
      ...third,
      name: 'Successor',
      startDate: '2026-11-10',
      endDate: '2026-11-12',
      dependencies: [second.id],
      dependencyLinks: [{ processId: second.id, type, lag: 0 }],
      actualStartDate: null,
      actualEndDate: null,
    },
  ]
  const rows = processes.map((process) => ({
    id: process.id,
    label: process.name,
    start: process.startDate,
    end: process.endDate,
  }))
  const onMove = vi.fn()
  const onResize = vi.fn()
  const { container } = render(
    <Timeline
      rows={rows}
      start="2026-11-01"
      end="2026-11-30"
      compressHolidays={compressHolidays}
      onMove={onMove}
      onResize={onResize}
      renderOverlay={(context) => (
        <ScheduleOverlay
          {...context}
          processes={processes}
          drafts={[]}
          today="2026-11-30"
          showDependencies
        />
      )}
    />,
  )
  const paths = () =>
    Array.from(container.querySelectorAll('path[marker-end]'), (path) =>
      pathPoints(path.getAttribute('d') ?? ''),
    )
  const previewEdges = () => {
    const preview = container.querySelector<HTMLElement>(
      '[data-gesture-preview]',
    )
    expect(preview).not.toBeNull()
    const left = Number.parseFloat(preview!.style.left)
    return { left, right: left + Number.parseFloat(preview!.style.width) }
  }
  return { container, onMove, onResize, paths, previewEdges, processes }
}

function expectConnection(
  offset: number,
  dayWidth: number,
  type: DependencyType,
  reverseRows: boolean,
  includeIntermediate = false,
) {
  const [first, second, third] = seedData().processes.slice(1, 4)
  const predecessor: Process = {
    ...first,
    startDate: '2026-11-08',
    endDate: '2026-11-10',
    actualStartDate: null,
    actualEndDate: null,
  }
  const start = addDays(predecessor.endDate, offset)
  const successor: Process = {
    ...second,
    startDate: start,
    endDate: addDays(start, 2),
    dependencies: [predecessor.id],
    dependencyLinks:
      type === 'FS' ? undefined : [{ processId: predecessor.id, type, lag: 0 }],
  }
  const intermediate: Process = {
    ...third,
    startDate: '2026-11-09',
    endDate: '2026-11-10',
    dependencies: [],
    dependencyLinks: [],
  }
  const between = includeIntermediate ? [intermediate] : []
  const processes = reverseRows
    ? [successor, ...between, predecessor]
    : [predecessor, ...between, successor]
  const rows = processes.map((process) => ({
    id: process.id,
    label: process.name,
    start: process.startDate,
    end: process.endDate,
  }))
  const position = (date: string) => daysBetween('2026-11-01', date) * dayWidth
  const { container, unmount } = render(
    <ScheduleOverlay
      rows={rows}
      processes={processes}
      position={position}
      rowHeight={40}
      width={1000}
      drafts={[]}
      today="2026-11-30"
      showDependencies
    />,
  )
  const path = container.querySelector('path[marker-end]')
  expect(path).not.toBeNull()
  const points = pathPoints(path!.getAttribute('d')!)
  const sourceIndex = processes.indexOf(predecessor)
  const targetIndex = processes.indexOf(successor)
  const sourceStart = type === 'SS' || type === 'SF'
  const targetFinish = type === 'FF' || type === 'SF'
  const sourceX = position(
    sourceStart ? predecessor.startDate : addDays(predecessor.endDate, 1),
  )
  const targetX = position(
    targetFinish ? addDays(successor.endDate, 1) : successor.startDate,
  )
  expect(points[0]).toEqual({ x: sourceX, y: sourceIndex * 40 + 20 })
  expect(points.at(-1)).toEqual({ x: targetX, y: targetIndex * 40 + 20 })
  expect((points[1].x - points[0].x) * (sourceStart ? -1 : 1)).toBeGreaterThan(
    0,
  )
  expect(
    (points.at(-1)!.x - points.at(-2)!.x) * (targetFinish ? -1 : 1),
  ).toBeGreaterThan(0)
  const boxes = processes.map((process, index) => ({
    left: position(process.startDate),
    right: position(addDays(process.endDate, 1)),
    top: index * 40 + 8,
    bottom: index * 40 + 32,
  }))
  for (let i = 1; i < points.length; i++)
    for (const box of boxes)
      expect(crossesInterior(points[i - 1], points[i], box)).toBe(false)
  unmount()
}

describe('schedule dependency arrows', () => {
  it.each([
    { offset: -1, description: 'the day before' },
    { offset: 0, description: 'the same day' },
    { offset: 1, description: 'the next day' },
    { offset: 4, description: 'several days later' },
  ] as const)(
    'enters the successor from the left when it starts $description',
    ({ offset }) => {
      for (const dayWidth of [36, 18, 8, 6])
        for (const reverseRows of [false, true])
          expectConnection(offset, dayWidth, 'FS', reverseRows)
    },
  )

  it.each(['SS', 'FF', 'SF'] as const)(
    'connects the correct bar edges for %s dependencies',
    (type) => {
      for (const reverseRows of [false, true])
        expectConnection(0, 36, type, reverseRows)
    },
  )

  it.each([false, true])(
    'avoids an intervening task when the row order is reversed: %s',
    (reverseRows) => expectConnection(0, 36, 'FS', reverseRows, true),
  )

  it.each([
    { type: 'FS', compressed: false },
    { type: 'SS', compressed: true },
    { type: 'FF', compressed: false },
    { type: 'SF', compressed: true },
  ] as const)(
    'follows a moving bar at both $type dependency endpoints',
    ({ type, compressed }) => {
      const { onMove, paths, previewEdges, processes } = interactiveTimeline(
        type,
        compressed,
      )
      const originalPaths = paths()
      expect(originalPaths).toHaveLength(2)
      const bar = screen.getByRole('button', { name: /Moving:/ })
      fireEvent.pointerDown(bar, { pointerId: 1, clientX: 100 })

      for (const clientX of [142, 214]) {
        fireEvent.pointerMove(bar, { pointerId: 1, clientX })
        const { left, right } = previewEdges()
        const [incoming, outgoing] = paths()
        expect(incoming.at(-1)).toEqual({
          x: type === 'FF' || type === 'SF' ? right : left,
          y: 60,
        })
        expect(outgoing[0]).toEqual({
          x: type === 'SS' || type === 'SF' ? left : right,
          y: 60,
        })
        expect(incoming[0]).toEqual(originalPaths[0][0])
        expect(outgoing.at(-1)).toEqual(originalPaths[1].at(-1))
      }
      expect(processes[1].startDate).toBe('2026-11-06')
      expect(onMove).not.toHaveBeenCalled()

      if (type === 'FS') {
        fireEvent.pointerUp(bar, { pointerId: 1, clientX: 214 })
        expect(onMove).toHaveBeenCalledExactlyOnceWith(
          processes[1].id,
          '2026-11-09',
          '2026-11-12',
        )
      } else {
        fireEvent.pointerCancel(bar, { pointerId: 1 })
        expect(onMove).not.toHaveBeenCalled()
      }
      expect(paths()).toEqual(originalPaths)
    },
  )

  it.each([0, 1])(
    'follows a resized bar and restores committed arrows on release: handle %s',
    (handle) => {
      const { onResize, paths, previewEdges, processes } =
        interactiveTimeline('FS')
      const originalPaths = paths()
      const endpoint = screen.getAllByRole('button', {
        name: /期間変更: Moving/,
      })[handle]
      fireEvent.pointerDown(endpoint, { pointerId: 1, clientX: 100 })
      fireEvent.pointerMove(endpoint, { pointerId: 1, clientX: 172 })

      const { left, right } = previewEdges()
      const [incoming, outgoing] = paths()
      expect(incoming.at(-1)).toEqual({ x: left, y: 60 })
      expect(outgoing[0]).toEqual({ x: right, y: 60 })
      expect(onResize).not.toHaveBeenCalled()

      fireEvent.pointerUp(endpoint, { pointerId: 1, clientX: 172 })
      expect(onResize).toHaveBeenCalledOnce()
      expect(processes[1].startDate).toBe('2026-11-06')
      expect(paths()).toEqual(originalPaths)
    },
  )
})

describe('schedule overlay lanes', () => {
  it.each([
    { density: 'standard' as const, rowHeight: 40 },
    { density: 'compact' as const, rowHeight: 36 },
  ])(
    'keeps comparison lanes and milestones inside non-overlapping $density rows',
    ({ density, rowHeight }) => {
      const [first, second] = seedData().processes.slice(1, 3)
      const processes: Process[] = [first, second].map((process) => ({
        ...process,
        startDate: '2026-11-03',
        endDate: '2026-11-08',
        actualStartDate: '2026-11-03',
        actualEndDate: '2026-11-06',
        dependencies: [],
        keyPlans: [
          {
            id: `key-${process.id}`,
            names: { ja: '主な日程', en: 'Key' },
            source: 'generated',
            processId: process.id,
            versionId: null,
            startDate: '2026-11-03',
            endDate: '2026-11-05',
          },
        ],
      }))
      const baseline = { snapshot: { processes } } as unknown as Version
      const draft = {
        id: 'draft',
        diffs: [
          {
            entityId: second.id,
            after: {
              startDate: '2026-11-04',
              endDate: '2026-11-09',
            },
          },
        ],
      } as Change
      const { container } = render(
        <Timeline
          rows={processes.map((process) => ({
            id: process.id,
            label: process.name,
            start: process.startDate,
            end: process.endDate,
          }))}
          start="2026-11-01"
          end="2026-11-30"
          rowHeight={rowHeight}
          density={density}
          milestones={[
            {
              id: 'milestone',
              rowId: first.id,
              date: '2026-11-05',
              label: 'Review',
            },
          ]}
          renderOverlay={(context) => (
            <ScheduleOverlay
              {...context}
              processes={processes}
              baseline={baseline}
              drafts={[draft]}
              today="2026-11-30"
              showDependencies={false}
              showKeyPlans
            />
          )}
        />,
      )

      const rowLanes = (rowIndex: number) =>
        Array.from(container.querySelectorAll('svg rect'), (rect) => {
          const top = Number(rect.getAttribute('y')) - rowIndex * rowHeight
          return {
            top,
            bottom: top + Number(rect.getAttribute('height')),
          }
        }).filter((lane) => lane.top >= 0 && lane.top < rowHeight)

      for (const rowIndex of [0, 1]) {
        const lanes = rowLanes(rowIndex)
        expect(lanes.length).toBeGreaterThanOrEqual(3)
        for (const lane of lanes) {
          expect(lane.top).toBeGreaterThanOrEqual(0)
          expect(lane.bottom).toBeLessThanOrEqual(rowHeight + 1e-6)
        }
        for (let i = 0; i < lanes.length; i++)
          for (let j = i + 1; j < lanes.length; j++)
            expect(Math.max(lanes[i].top, lanes[j].top)).toBeGreaterThanOrEqual(
              Math.min(lanes[i].bottom, lanes[j].bottom) - 1e-6,
            )
      }

      const milestone =
        container.querySelector<HTMLElement>('[title="Review"]')!
      const milestoneTop = Number.parseFloat(milestone.style.top)
      expect(milestoneTop).toBeGreaterThanOrEqual(rowLanes(0)[0].bottom)
      expect(milestoneTop + 11).toBeLessThanOrEqual(rowHeight + 1e-6)
      for (const lane of rowLanes(0).filter((lane) => lane.top >= 20))
        expect(lane.bottom).toBeLessThanOrEqual(milestoneTop)
    },
  )

  it('keeps comparison and key plan strips clear of bars and milestones in milestone rows', () => {
    const [first, second] = seedData().processes.slice(1, 3)
    const keyPlan = (processId: string) => ({
      id: `key-${processId}`,
      names: { ja: '主要', en: 'Key' },
      source: 'generated' as const,
      processId,
      versionId: null,
      startDate: '2026-11-03',
      endDate: '2026-11-05',
    })
    const processes: Process[] = [first, second].map((process) => ({
      ...process,
      startDate: '2026-11-03',
      endDate: '2026-11-08',
      actualStartDate: '2026-11-03',
      actualEndDate: '2026-11-06',
      dependencies: [],
      keyPlans: [keyPlan(process.id)],
    }))
    const baseline = { snapshot: { processes } } as unknown as Version
    const { container } = render(
      <Timeline
        rows={processes.map((process) => ({
          id: process.id,
          label: process.name,
          start: process.startDate,
          end: process.endDate,
        }))}
        start="2026-11-01"
        end="2026-11-30"
        milestones={[
          {
            id: 'milestone',
            rowId: first.id,
            date: '2026-11-05',
            label: 'Review',
          },
        ]}
        renderOverlay={(context) => (
          <ScheduleOverlay
            {...context}
            processes={processes}
            baseline={baseline}
            drafts={[]}
            today="2026-11-30"
            showDependencies={false}
            showKeyPlans
          />
        )}
      />,
    )
    const lanes = (row: number) =>
      Array.from(container.querySelectorAll('svg rect'), (rect) => {
        const top = Number(rect.getAttribute('y')) - row * 40
        return { top, bottom: top + Number(rect.getAttribute('height')) }
      })
        .filter((lane) => lane.top >= 0 && lane.top < 40)
        .sort((a, b) => a.top - b.top)
    const [milestoneKeyPlan, ...milestoneStrips] = lanes(0)
    // Milestone rows draw the bar at 3–21px and milestones from 29px.
    expect(milestoneKeyPlan.bottom).toBeLessThanOrEqual(3)
    expect(milestoneStrips).toHaveLength(2)
    for (const strip of milestoneStrips) {
      expect(strip.top).toBeGreaterThanOrEqual(21)
      expect(strip.bottom).toBeLessThanOrEqual(29)
    }
    expect(lanes(1)).toEqual([
      { top: 4, bottom: 9 },
      { top: 29, bottom: 32 },
      { top: 32, bottom: 37 },
    ])
  })

  it('moves key plan strips above the bar when a row only has key plan markers', () => {
    const process: Process = {
      ...seedData().processes[1],
      startDate: '2026-11-03',
      endDate: '2026-11-08',
      actualStartDate: null,
      actualEndDate: null,
      dependencies: [],
      keyPlans: [
        {
          id: 'key-only',
          names: { ja: '主要', en: 'Key' },
          source: 'manual',
          processId: seedData().processes[1].id,
          versionId: null,
          startDate: '2026-11-03',
          endDate: '2026-11-05',
        },
      ],
    }
    const { container } = render(
      <Timeline
        rows={[
          {
            id: process.id,
            label: process.name,
            start: process.startDate,
            end: process.endDate,
          },
        ]}
        start="2026-11-01"
        end="2026-11-30"
        milestones={[
          {
            id: 'key-only-start',
            rowId: process.id,
            date: '2026-11-03',
            label: 'Key',
          },
          {
            id: 'key-only-end',
            rowId: process.id,
            date: '2026-11-05',
            label: 'Key',
          },
        ]}
        renderOverlay={(context) => (
          <ScheduleOverlay
            {...context}
            processes={[process]}
            baseline={undefined}
            drafts={[]}
            today="2026-11-30"
            showDependencies={false}
            showKeyPlans
          />
        )}
      />,
    )
    expect(
      container.querySelector('[data-has-milestones="true"]'),
    ).not.toBeNull()
    const keyPlan = container.querySelector('svg rect')!
    // Milestone rows draw the bar from 3px.
    expect(
      Number(keyPlan.getAttribute('y')) +
        Number(keyPlan.getAttribute('height')),
    ).toBeLessThanOrEqual(3)
  })
})

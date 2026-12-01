import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Process } from '../../shared/api'
import { seedData } from '../../shared/api/seed'
import { addDays, daysBetween } from '../../shared/lib/dateOnly'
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
})

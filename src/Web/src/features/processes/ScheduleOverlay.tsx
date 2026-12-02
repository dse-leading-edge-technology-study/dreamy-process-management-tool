import { useId } from 'react'
import type { Process, Version, Change, PlanDraft } from '../../shared/api'
import type { TimelineGesturePreview, TimelineRow } from '../../shared/ui'
import { addDays } from '../../shared/lib/dateOnly'
import styles from './processes.module.css'

const DEFAULT_LANES = {
  keyPlan: { y: 4, height: 5 },
  actual: { y: 29, height: 3 },
  baseline: { y: 32, height: 5 },
  draft: { y: 37, height: 3 },
}
const MILESTONE_ROW_LANES = {
  keyPlan: { y: 0, height: 3 },
  actual: { y: 21, height: 2 },
  baseline: { y: 23, height: 3 },
  draft: { y: 26, height: 3 },
}

function getLanes(rowHeight: number, hasMilestones: boolean) {
  const lanes = hasMilestones ? MILESTONE_ROW_LANES : DEFAULT_LANES
  const stackStart = hasMilestones ? 21 : 29
  const stackHeight = hasMilestones ? 8 : 11
  const availableHeight = hasMilestones
    ? Math.max(0, rowHeight - 11 - stackStart)
    : Math.max(0, rowHeight - stackStart)
  const scale = Math.min(1, availableHeight / stackHeight)
  const scaleLane = (lane: { y: number; height: number }) => ({
    y: stackStart + (lane.y - stackStart) * scale,
    height: lane.height * scale,
  })

  return {
    keyPlan: lanes.keyPlan,
    actual: scaleLane(lanes.actual),
    baseline: scaleLane(lanes.baseline),
    draft: scaleLane(lanes.draft),
  }
}

export function ScheduleOverlay({
  rows,
  processes,
  position,
  rowHeight,
  width,
  baseline,
  drafts,
  today,
  showDependencies,
  gesturePreview,
  milestoneRowIds,
  plans = [],
  showKeyPlans = false,
}: {
  rows: readonly TimelineRow[]
  processes: Process[]
  position: (date: string) => number
  rowHeight: number
  width: number
  baseline?: Version
  drafts: Change[]
  today: string
  showDependencies: boolean
  gesturePreview?: TimelineGesturePreview | null
  milestoneRowIds?: ReadonlySet<string>
  plans?: PlanDraft[]
  showKeyPlans?: boolean
}) {
  const markerId = useId().replaceAll(':', '')
  const index = new Map(rows.map((row, index) => [row.id, index]))
  return (
    <svg
      className={styles.overlay}
      width={width}
      height={rows.length * rowHeight}
      aria-hidden="true"
    >
      <defs>
        <marker
          id={markerId}
          markerWidth="7"
          markerHeight="7"
          refX="6"
          refY="3.5"
          orient="auto"
        >
          <path
            d="M0 0 L7 3.5 L0 7 Z"
            style={{
              fill: 'var(--color-text-muted, var(--muted))',
              stroke: 'none',
            }}
          />
        </marker>
      </defs>
      <line
        x1={position(today)}
        x2={position(today)}
        y1={0}
        y2={rows.length * rowHeight}
      />
      {processes.flatMap((process) => {
        const rowIndex = index.get(process.id)
        if (rowIndex == null) return []
        const y = rowIndex * rowHeight
        // Milestone rows move the bar up and reserve the bottom for labels.
        const lanes = milestoneRowIds?.has(process.id)
          ? getLanes(rowHeight, true)
          : getLanes(rowHeight, false)
        const baselineRow = baseline?.snapshot.processes.find(
          (row) => row.id === process.id,
        )
        const result = []
        if (baselineRow?.startDate && baselineRow.endDate)
          result.push(
            <rect
              key={`baseline-${process.id}`}
              x={position(baselineRow.startDate)}
              y={y + lanes.baseline.y}
              width={Math.max(
                2,
                position(addDays(baselineRow.endDate, 1)) -
                  position(baselineRow.startDate),
              )}
              height={lanes.baseline.height}
            />,
          )
        if (process.actualStartDate)
          result.push(
            <rect
              key={`actual-${process.id}`}
              x={position(process.actualStartDate)}
              y={y + lanes.actual.y}
              width={Math.max(
                3,
                position(addDays(process.actualEndDate ?? process.endDate, 1)) -
                  position(process.actualStartDate),
              )}
              height={lanes.actual.height}
            />,
          )
        for (const draft of drafts) {
          const diff = draft.diffs.find(
            (diff) => diff.entityId === process.id,
          )?.after
          if (
            diff &&
            'startDate' in diff &&
            'endDate' in diff &&
            typeof diff.startDate === 'string' &&
            typeof diff.endDate === 'string'
          )
            result.push(
              <rect
                key={`${draft.id}-${process.id}`}
                x={position(diff.startDate)}
                y={y + lanes.draft.y}
                width={Math.max(
                  2,
                  position(addDays(diff.endDate, 1)) - position(diff.startDate),
                )}
                height={lanes.draft.height}
                style={{
                  fill: 'var(--color-warning-text, var(--warning))',
                  opacity: 0.8,
                }}
              />,
            )
        }
        for (const plan of plans) {
          const planned = plan.processes.find((row) => row.id === process.id)
          if (planned?.startDate && planned.endDate)
            result.push(
              <rect
                key={`plan-${plan.id}-${process.id}`}
                x={position(planned.startDate)}
                y={y + lanes.draft.y}
                width={Math.max(
                  2,
                  position(addDays(planned.endDate, 1)) -
                    position(planned.startDate),
                )}
                height={lanes.draft.height}
                style={{
                  fill: 'var(--color-warning-text, var(--warning))',
                  opacity: 0.8,
                }}
              />,
            )
        }
        if (showKeyPlans)
          for (const plan of process.keyPlans ?? [])
            result.push(
              <rect
                key={`key-plan-${plan.id}-${process.id}`}
                x={position(plan.startDate)}
                y={y + lanes.keyPlan.y}
                width={Math.max(
                  2,
                  position(addDays(plan.endDate, 1)) - position(plan.startDate),
                )}
                height={lanes.keyPlan.height}
                style={{
                  fill:
                    plan.source === 'generated'
                      ? 'var(--color-info-text, var(--info))'
                      : 'var(--color-warning-text, var(--warning))',
                  strokeDasharray:
                    plan.source === 'generated' ? undefined : '3 2',
                  opacity: 0.85,
                }}
              />,
            )
        if (showDependencies)
          for (const predecessorId of process.dependencies) {
            const predecessor = processes.find(
              (row) => row.id === predecessorId,
            )
            const predecessorIndex = index.get(predecessorId)
            if (
              !predecessor?.endDate ||
              !process.startDate ||
              predecessorIndex == null
            )
              continue
            const type =
              process.dependencyLinks?.find(
                (link) => link.processId === predecessorId,
              )?.type ?? 'FS'
            const sourceStart = type === 'SS' || type === 'SF'
            const targetFinish = type === 'FF' || type === 'SF'
            const sourcePreview =
              gesturePreview?.id === predecessorId ? gesturePreview : null
            const targetPreview =
              gesturePreview?.id === process.id ? gesturePreview : null
            const x1 = position(
              sourceStart
                ? (sourcePreview?.start ?? predecessor.startDate)
                : addDays(sourcePreview?.end ?? predecessor.endDate, 1),
            )
            const x2 = position(
              targetFinish
                ? addDays(targetPreview?.end ?? process.endDate, 1)
                : (targetPreview?.start ?? process.startDate),
            )
            const y1 = predecessorIndex * rowHeight + rowHeight / 2,
              y2 = y + rowHeight / 2
            const sourceDirection = sourceStart ? -1 : 1
            const targetSide = targetFinish ? 1 : -1
            const exitX = x1 + sourceDirection * 10
            const entryX = x2 + targetSide * 10
            const direct =
              sourceDirection !== targetSide &&
              (entryX - exitX) * sourceDirection >= 0
            // Route overlapping endpoints through the gap between rows.
            const gapY = y2 - (y2 > y1 ? rowHeight / 2 : -rowHeight / 2)
            const path = direct
              ? `M${x1},${y1} H${exitX} V${y2} H${x2}`
              : `M${x1},${y1} H${exitX} V${gapY} H${entryX} V${y2} H${x2}`
            result.push(
              <path
                key={`${predecessorId}-${process.id}`}
                d={path}
                markerEnd={`url(#${markerId})`}
              />,
            )
          }
        return result
      })}
    </svg>
  )
}

import { useId } from 'react'
import type { Process, Version, Change, PlanDraft } from '../../shared/api'
import type { TimelineRow } from '../../shared/ui'
import { addDays } from '../../shared/lib/dateOnly'
import styles from './processes.module.css'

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
        const baselineRow = baseline?.snapshot.processes.find(
          (row) => row.id === process.id,
        )
        const result = []
        if (baselineRow?.startDate && baselineRow.endDate)
          result.push(
            <rect
              key={`baseline-${process.id}`}
              x={position(baselineRow.startDate)}
              y={y + 32}
              width={Math.max(
                2,
                position(addDays(baselineRow.endDate, 1)) -
                  position(baselineRow.startDate),
              )}
              height={5}
            />,
          )
        if (process.actualStartDate)
          result.push(
            <rect
              key={`actual-${process.id}`}
              x={position(process.actualStartDate)}
              y={y + 29}
              width={Math.max(
                3,
                position(addDays(process.actualEndDate ?? process.endDate, 1)) -
                  position(process.actualStartDate),
              )}
              height={3}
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
                y={y + 34}
                width={Math.max(
                  2,
                  position(addDays(diff.endDate, 1)) - position(diff.startDate),
                )}
                height={4}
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
                y={y + 34}
                width={Math.max(
                  2,
                  position(addDays(planned.endDate, 1)) -
                    position(planned.startDate),
                )}
                height={4}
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
                y={y + 4}
                width={Math.max(
                  2,
                  position(addDays(plan.endDate, 1)) - position(plan.startDate),
                )}
                height={5}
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
            const x1 = position(
              type === 'SS' || type === 'SF'
                ? predecessor.startDate
                : addDays(predecessor.endDate, 1),
            )
            const x2 = position(
              type === 'FF' || type === 'SF'
                ? addDays(process.endDate, 1)
                : process.startDate,
            )
            const y1 = predecessorIndex * rowHeight + rowHeight / 2,
              y2 = y + rowHeight / 2
            result.push(
              <path
                key={`${predecessorId}-${process.id}`}
                d={`M${x1},${y1} H${x1 + 10} V${y2} H${x2}`}
                markerEnd={`url(#${markerId})`}
              />,
            )
          }
        return result
      })}
    </svg>
  )
}

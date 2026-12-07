import type { CapacityRow } from '../../shared/api'
import { nextCapacityPeriod } from '../../features/capacity/capacity'
import { addDays } from '../../shared/lib/dateOnly'
import styles from './capacity.module.css'

type ChartRow = Omit<CapacityRow, 'remaining'>

export function CapacityChart({
  rows,
  type,
  scale,
  period,
  label,
  resourceLabel,
  demandLabel,
  capacityLabel,
  noCapacityLabel,
  formatDate,
}: {
  rows: ChartRow[]
  type: 'effort' | 'ratio'
  scale: 'day' | 'week' | 'month'
  period: { startDate: string; endDate: string }
  label: string
  resourceLabel: string
  demandLabel: string
  capacityLabel: string
  noCapacityLabel: string
  formatDate: (date: string) => string
}) {
  const units = [...new Set(rows.map((row) => row.unit))]
  return (
    <div
      className={styles.charts}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {units.map((unit) => {
        const chartUnit =
          type === 'ratio' ? (units.length > 1 ? `${unit}, %` : '%') : unit
        const chartLabel = `${resourceLabel} · ${label} (${chartUnit})`
        const points = rows
          .filter((row) => row.unit === unit)
          .sort((a, b) => a.date.localeCompare(b.date))
        const ratio = (row: ChartRow) =>
          row.capacity === null || row.demand === null || row.capacity <= 0
            ? null
            : (row.demand / row.capacity) * 100
        const values = points
          .flatMap((row) =>
            type === 'ratio' ? [ratio(row)] : [row.capacity, row.demand],
          )
          .filter((value): value is number => value !== null)
        const max = Math.max(type === 'ratio' ? 100 : 1, ...values)
        const step = 520 / Math.max(points.length, 1)
        const y = (value: number) => 150 - (value / max) * 120
        const x = (index: number) => 50 + step * (index + 0.5)
        const bounds = (date: string) => ({
          start: date < period.startDate ? period.startDate : date,
          end: [
            addDays(nextCapacityPeriod(date, scale), -1),
            period.endDate,
          ].sort()[0],
        })
        const range = (start: string, end: string) =>
          start === end
            ? formatDate(start)
            : `${formatDate(start)} – ${formatDate(end)}`
        const pointLabel = (date: string) => {
          const { start, end } = bounds(date)
          return range(start, end)
        }
        return (
          <figure key={unit} className={styles.chart}>
            <figcaption>{chartLabel}</figcaption>
            <svg viewBox="0 0 600 180" role="img" aria-label={chartLabel}>
              <line x1="50" y1="150" x2="570" y2="150" stroke="currentColor" />
              <text x="4" y="34" fill="currentColor">
                {Math.round(max * 100) / 100}
              </text>
              <text x="25" y="150" fill="currentColor">
                0
              </text>
              {type === 'ratio' && (
                <g>
                  <line
                    x1="50"
                    y1={y(100)}
                    x2="570"
                    y2={y(100)}
                    stroke="var(--danger)"
                    strokeDasharray="4 4"
                  />
                  {y(100) >= 50 && y(100) <= 134 && (
                    <text x="4" y={y(100)} fill="currentColor">
                      100%
                    </text>
                  )}
                </g>
              )}
              {points.map((row, index) => {
                const current = type === 'ratio' ? ratio(row) : row.capacity
                const next = points[index + 1]
                const nextValue = next
                  ? type === 'ratio'
                    ? ratio(next)
                    : next.capacity
                  : null
                return (
                  <g key={row.date}>
                    <title>{`${pointLabel(row.date)}: ${demandLabel} ${row.demand ?? '—'}, ${capacityLabel} ${row.capacity ?? '—'}`}</title>
                    {type === 'ratio' &&
                      row.capacity === 0 &&
                      row.demand !== null &&
                      row.demand > 0 && (
                        <line
                          x1={x(index)}
                          x2={x(index)}
                          y1="18"
                          y2="24"
                          stroke="var(--danger)"
                          strokeWidth="2"
                        />
                      )}
                    {type === 'effort' && row.demand !== null && (
                      <rect
                        x={x(index) - Math.min(step * 0.3, 10)}
                        y={y(row.demand)}
                        width={Math.min(step * 0.6, 20)}
                        height={150 - y(row.demand)}
                        fill="var(--primary)"
                      />
                    )}
                    {current !== null && (
                      <circle
                        cx={x(index)}
                        cy={y(current)}
                        r="3"
                        fill="var(--danger)"
                      />
                    )}
                    {current !== null && nextValue !== null && (
                      <line
                        x1={x(index)}
                        y1={y(current)}
                        x2={x(index + 1)}
                        y2={y(nextValue)}
                        stroke="var(--danger)"
                      />
                    )}
                  </g>
                )
              })}
            </svg>
            <div>
              {range(
                bounds(points[0].date).start,
                bounds(points[points.length - 1].date).end,
              )}{' '}
              ·{' '}
              {type === 'effort'
                ? `■ ${demandLabel} / — ${capacityLabel}`
                : '— 100%'}
            </div>
            {type === 'ratio' &&
              points
                .filter(
                  (row) =>
                    row.capacity === 0 && row.demand !== null && row.demand > 0,
                )
                .map((row) => (
                  <div key={row.date}>
                    {pointLabel(row.date)}: {noCapacityLabel}
                  </div>
                ))}
          </figure>
        )
      })}
    </div>
  )
}

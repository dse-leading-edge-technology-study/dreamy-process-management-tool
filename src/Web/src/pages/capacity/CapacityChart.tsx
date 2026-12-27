import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import Chart from 'chart.js/auto'
import type { ChartData, ChartOptions } from 'chart.js'
import type { CapacityRow, Preferences } from '../../shared/api'
import { nextCapacityPeriod } from '../../features/capacity/capacity'
import { addDays } from '../../shared/lib/dateOnly'
import styles from './capacity.module.css'

type ChartRow = Omit<CapacityRow, 'remaining'>

type CapacityChartProps = {
  onSelect?: (row: ChartRow) => void
  rows: ChartRow[]
  type: 'effort' | 'ratio'
  axis?: Preferences['capacityAxis']
  scale: 'day' | 'week' | 'month'
  period: { startDate: string; endDate: string }
  label: string
  getResourceLabel: (resourceId: string) => string
  demandLabel: string
  capacityLabel: string
  noCapacityLabel: string
  formatDate: (date: string) => string
}

function getBounds(
  date: string,
  scale: CapacityChartProps['scale'],
  period: CapacityChartProps['period'],
) {
  const end = addDays(nextCapacityPeriod(date, scale), -1)
  return {
    start: date < period.startDate ? period.startDate : date,
    end: end > period.endDate ? period.endDate : end,
  }
}

function formatRange(
  start: string,
  end: string,
  formatDate: CapacityChartProps['formatDate'],
) {
  return start === end
    ? formatDate(start)
    : `${formatDate(start)} – ${formatDate(end)}`
}

function formatValue(value: number | null) {
  return value === null ? '—' : String(Number(value.toFixed(2)))
}

function CapacityPlot({
  rows,
  type,
  scale,
  period,
  label,
  resourceLabel,
  unit,
  chartUnit,
  scaleMax,
  demandLabel,
  capacityLabel,
  noCapacityLabel,
  formatDate,
  onSelect,
}: {
  onSelect?: CapacityChartProps['onSelect']
  rows: ChartRow[]
  type: CapacityChartProps['type']
  scale: CapacityChartProps['scale']
  period: CapacityChartProps['period']
  label: string
  resourceLabel: string
  unit: string
  chartUnit: string
  scaleMax: number
  demandLabel: string
  capacityLabel: string
  noCapacityLabel: string
  formatDate: CapacityChartProps['formatDate']
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const points = useMemo(
    () => [...rows].sort((a, b) => a.date.localeCompare(b.date)),
    [rows],
  )
  const chartLabel = `${resourceLabel} · ${label} (${chartUnit})`
  const legendId = useId()
  const descriptionId = useId()
  const chartData = useMemo<
    ChartData<'line' | 'bar', (number | null)[], string>
  >(() => {
    const dates = points.map((row) =>
      formatRange(
        getBounds(row.date, scale, period).start,
        getBounds(row.date, scale, period).end,
        formatDate,
      ),
    )
    if (type === 'ratio') {
      return {
        labels: dates,
        datasets: [
          {
            type: 'line',
            label,
            data: points.map((row) =>
              row.capacity === null || row.demand === null || row.capacity <= 0
                ? null
                : (row.demand / row.capacity) * 100,
            ),
            borderColor: 'var(--primary)',
            backgroundColor: 'var(--primary)',
            pointRadius: 2,
            pointHoverRadius: 5,
            borderWidth: 2,
            tension: 0,
            spanGaps: false,
          },
          {
            type: 'line',
            label: '100%',
            data: points.map(() => 100),
            borderColor: 'var(--danger)',
            backgroundColor: 'var(--danger)',
            borderDash: [5, 5],
            pointRadius: 0,
            pointHoverRadius: 0,
            borderWidth: 1.5,
          },
        ],
      }
    }
    return {
      labels: dates,
      datasets: [
        {
          type: 'bar',
          order: 1,
          label: demandLabel,
          data: points.map((row) => row.demand),
          backgroundColor: 'var(--primary)',
        },
        {
          type: 'line',
          label: capacityLabel,
          data: points.map((row) => row.capacity),
          borderColor: 'var(--success)',
          backgroundColor: 'var(--success)',
          pointRadius: 2,
          pointHoverRadius: 5,
          borderWidth: 2,
          tension: 0,
          spanGaps: false,
        },
      ],
    }
  }, [
    capacityLabel,
    demandLabel,
    formatDate,
    label,
    period,
    points,
    scale,
    type,
  ])
  const chartOptions = useCallback(
    (text: string, border: string): ChartOptions<'line' | 'bar'> => {
      return {
        color: text,
        borderColor: border,
        responsive: true,
        animation: false,
        onClick: (_event, elements) => {
          const row = points[elements[0]?.index ?? -1]
          if (row) onSelect?.(row)
        },
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            callbacks: {
              title: (items) => {
                const row = points[items[0]?.dataIndex ?? -1]
                if (!row) return ''
                const bounds = getBounds(row.date, scale, period)
                return formatRange(bounds.start, bounds.end, formatDate)
              },
              label: (context) =>
                `${context.dataset.label}: ${formatValue(context.parsed.y)}${type === 'ratio' ? '%' : ` ${unit}`}`,
            },
          },
        },
        scales: {
          x: {
            offset: type === 'effort',
            grid: { display: false },
            border: { color: border },
            ticks: {
              color: text,
              autoSkip: true,
              maxTicksLimit: 4,
              maxRotation: 0,
              minRotation: 0,
              callback: (_value, index) => {
                const row = points[index]
                return row
                  ? formatDate(getBounds(row.date, scale, period).start)
                  : ''
              },
            },
          },
          y: {
            beginAtZero: true,
            border: { color: border },
            grid: { color: border },
            suggestedMax: type === 'ratio' ? Math.max(100, scaleMax) : scaleMax,
            title: {
              color: text,
              display: true,
              text: type === 'ratio' ? '%' : unit,
            },
            ticks: {
              color: text,
              maxTicksLimit: 5,
              callback: (value) =>
                type === 'ratio' ? `${value}%` : String(value),
            },
          },
        },
      }
    },
    [formatDate, period, points, scale, scaleMax, type, unit, onSelect],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const css = getComputedStyle(canvas)
    const colorVariables = [
      ['--primary', '#1d4ed8'],
      ['--success', '#146c43'],
      ['--danger', '#b42335'],
    ] as const
    const colors = new Map(
      colorVariables.map(([name, fallback]) => [
        `var(${name})`,
        css.getPropertyValue(name).trim() || fallback,
      ]),
    )
    const data: ChartData<'line' | 'bar', (number | null)[], string> = {
      ...chartData,
      datasets: chartData.datasets.map((dataset) => {
        const copy = { ...dataset }
        for (const key of ['borderColor', 'backgroundColor'] as const) {
          const color = dataset[key]
          if (typeof color === 'string') copy[key] = colors.get(color) ?? color
        }
        return copy
      }),
    }

    const chart = new Chart(canvas, {
      type: type === 'effort' ? 'bar' : 'line',
      data,
      // Chart.js uses fallback canvas colours for ticks unless each axis
      // receives the theme's foreground and grid colour explicitly.
      options: chartOptions(
        css.getPropertyValue('--muted').trim(),
        css.getPropertyValue('--border').trim(),
      ),
    })
    return () => chart.destroy()
  }, [chartData, chartOptions, type])

  const range =
    points.length === 0
      ? ''
      : formatRange(
          getBounds(points[0].date, scale, period).start,
          getBounds(points[points.length - 1].date, scale, period).end,
          formatDate,
        )
  const warnings = points.filter(
    (row) => row.capacity === 0 && row.demand !== null && row.demand > 0,
  )
  const description = points
    .map((row) => {
      const bounds = getBounds(row.date, scale, period)
      const date = formatRange(bounds.start, bounds.end, formatDate)
      if (type === 'ratio') {
        const ratio =
          row.capacity === null || row.demand === null || row.capacity <= 0
            ? '—'
            : `${formatValue((row.demand / row.capacity) * 100)}%`
        return `${date}: ${label} ${ratio}`
      }
      return `${date}: ${demandLabel} ${formatValue(row.demand)} ${unit}, ${capacityLabel} ${formatValue(row.capacity)} ${unit}`
    })
    .join('、')

  return (
    <figure className={styles.chart}>
      <figcaption>
        {resourceLabel}
        <span className={styles.chartTitle}> · {label}</span> ({chartUnit})
      </figcaption>
      <div className={styles.chartCanvas}>
        <canvas
          ref={canvasRef}
          role="img"
          style={onSelect ? { cursor: 'pointer' } : undefined}
          aria-label={chartLabel}
          aria-describedby={`${legendId} ${descriptionId}`}
        />
      </div>
      <ul id={legendId} className={styles.chartLegend} aria-label={chartLabel}>
        {type === 'ratio' ? (
          <>
            <li data-series="ratio">{label}</li>
            <li data-series="threshold">100%</li>
          </>
        ) : (
          <>
            <li data-series="demand">{demandLabel}</li>
            <li data-series="capacity">{capacityLabel}</li>
          </>
        )}
      </ul>
      <p id={descriptionId} className={styles.chartDescription}>
        {description}
      </p>
      <p className={styles.chartFooter}>
        {type === 'ratio'
          ? `${range} · — 100%`
          : `${range} · ${demandLabel} / ${capacityLabel}`}
      </p>
      {warnings.map((row) => {
        const bounds = getBounds(row.date, scale, period)
        return (
          <p key={row.date} className={styles.chartWarning}>
            {formatRange(bounds.start, bounds.end, formatDate)}:{' '}
            {noCapacityLabel}
          </p>
        )
      })}
    </figure>
  )
}

// Virtualize full rows rather than individual plots so that a warning or a
// long caption can increase the measured height of its whole row.
function ChartGrid({
  count,
  label,
  render,
}: {
  count: number
  label: string
  render: (index: number) => ReactNode
}) {
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  useEffect(() => {
    const element = container.current!
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const columns = Math.max(
    1,
    Math.min(count, Math.floor((width + 12) / (360 + 12))),
  )
  const virtualizer = useVirtualizer({
    count: Math.ceil(count / columns),
    getScrollElement: () => container.current,
    estimateSize: () => (window.innerHeight <= 800 ? 140 : 280),
    overscan: 0,
    initialRect: { width, height: 320 },
  })
  return (
    <div
      className={styles.charts}
      ref={container}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <div
        className={styles.chartGrid}
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map(({ key, index, start }) => (
          <div
            className={styles.chartRow}
            key={key}
            data-index={index}
            ref={virtualizer.measureElement}
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              transform: `translateY(${start}px)`,
            }}
          >
            {Array.from(
              { length: Math.min(columns, count - index * columns) },
              (_, i) => render(index * columns + i),
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function CapacityChart({
  rows,
  type,
  axis = 'resource',
  scale,
  period,
  label,
  getResourceLabel,
  demandLabel,
  capacityLabel,
  noCapacityLabel,
  formatDate,
  onSelect,
}: CapacityChartProps) {
  const { groups, unitsByResource, maxima } = useMemo(() => {
    const grouped = new Map<string, ChartRow[]>()
    const unitsByResource = new Map<string, Set<string>>()
    // Compute limits from the filtered, expanded rows before virtualization.
    // Scrolling the chart grid should not change the scale of a visible plot.
    const maxima = new Map<string, number>()
    for (const row of rows) {
      const key = `${row.resourceId}\u0000${row.unit}`
      const group = grouped.get(key)
      if (group) group.push(row)
      else grouped.set(key, [row])
      let units = unitsByResource.get(row.resourceId)
      if (!units) {
        units = new Set()
        unitsByResource.set(row.resourceId, units)
      }
      units.add(row.unit)
      const value =
        type === 'ratio'
          ? row.capacity !== null && row.capacity > 0 && row.demand !== null
            ? (row.demand / row.capacity) * 100
            : 0
          : Math.max(row.capacity ?? 0, row.demand ?? 0)
      const scope = axis === 'shared' ? row.unit : key
      maxima.set(scope, Math.max(maxima.get(scope) ?? 0, value))
    }

    return { groups: [...grouped], unitsByResource, maxima }
  }, [rows, type, axis])
  return (
    <ChartGrid
      count={groups.length}
      label={label}
      render={(index) => {
        const [key, points] = groups[index]
        const [resourceId, unit] = key.split('\u0000')
        return (
          <CapacityPlot
            key={key}
            rows={points}
            onSelect={onSelect}
            type={type}
            scale={scale}
            period={period}
            label={label}
            resourceLabel={getResourceLabel(resourceId)}
            unit={unit}
            chartUnit={
              type === 'ratio'
                ? (unitsByResource.get(resourceId)?.size ?? 0) > 1
                  ? `${unit}, %`
                  : '%'
                : unit
            }
            scaleMax={maxima.get(axis === 'shared' ? unit : key) ?? 0}
            demandLabel={demandLabel}
            capacityLabel={capacityLabel}
            noCapacityLabel={noCapacityLabel}
            formatDate={formatDate}
          />
        )
      }}
    />
  )
}

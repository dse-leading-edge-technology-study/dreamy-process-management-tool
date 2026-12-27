import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { CapacityChart } from './CapacityChart'

const chartMock = vi.hoisted(() => ({ configs: [] as unknown[] }))

vi.mock('chart.js/auto', () => ({
  default: class {
    constructor(_canvas: HTMLCanvasElement, config: unknown) {
      chartMock.configs.push(config)
    }

    destroy() {}
  },
}))

type CapturedChart = {
  data: {
    datasets: {
      type: string
      tension?: number
      label: string
      data: (number | null)[]
    }[]
  }
  options: {
    onClick: (event: unknown, elements: { index: number }[]) => void
    plugins: {
      tooltip: {
        callbacks: {
          title: (items: { dataIndex: number }[]) => string
          label: (context: {
            dataset: { label: string }
            parsed: { y: number }
          }) => string
        }
      }
    }
    scales: {
      x: { ticks: { callback: (_value: unknown, index: number) => string } }
      y: {
        suggestedMax?: number
        ticks: { callback: (value: number) => string }
      }
    }
  }
}

function lastChart() {
  return chartMock.configs[chartMock.configs.length - 1] as CapturedChart
}

beforeEach(() => chartMock.configs.splice(0))

it('reports positive demand when capacity is zero without a ratio value', () => {
  render(
    <CapacityChart
      rows={[
        {
          resourceId: 'r',
          date: '2026-11-26',
          capacity: 0,
          demand: 6,
          unit: 'h',
          processIds: [],
        },
      ]}
      type="ratio"
      scale="day"
      period={{ startDate: '2026-11-26', endDate: '2026-11-26' }}
      label="負荷率"
      getResourceLabel={() => '資源'}
      demandLabel="計画工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  expect(screen.getByText(/2026-11-26.*能力なし/)).toBeVisible()
  expect(screen.getByRole('img', { name: '資源 · 負荷率 (%)' })).toBeVisible()
  expect(screen.getByText(/— 100%/)).toBeVisible()
  expect(screen.getByRole('region', { name: '負荷率' })).toHaveAttribute(
    'tabindex',
    '0',
  )
  const { data, options } = lastChart()
  expect(data.datasets[0]).toMatchObject({ type: 'line', tension: 0 })
  expect(data.datasets[0].data[0]).toBeNull()
  expect(data.datasets[1].data[0]).toBe(100)
  expect(options.plugins.tooltip.callbacks.title([{ dataIndex: 0 }])).toBe(
    '2026-11-26',
  )
  expect(options.plugins.tooltip.callbacks.title([{ dataIndex: 1 }])).toBe('')
  expect(
    options.plugins.tooltip.callbacks.label({
      dataset: { label: '負荷率' },
      parsed: { y: 12.345 },
    }),
  ).toBe('負荷率: 12.35%')
  expect(options.scales.x.ticks.callback(0, 0)).toBe('2026-11-26')
  expect(options.scales.x.ticks.callback(0, 1)).toBe('')
  expect(options.scales.y.ticks.callback(100)).toBe('100%')
})

it('uses a shared effort scale and adds units to tooltip values', () => {
  render(
    <CapacityChart
      rows={[
        {
          resourceId: 'r1',
          date: '2026-11-26',
          capacity: 10,
          demand: 2.6666,
          unit: 'h',
          processIds: [],
        },
        {
          resourceId: 'r2',
          date: '2026-11-26',
          capacity: 20,
          demand: null,
          unit: 'h',
          processIds: [],
        },
      ]}
      axis="shared"
      type="effort"
      scale="day"
      period={{ startDate: '2026-11-26', endDate: '2026-11-26' }}
      label="計画工数と有効工数"
      getResourceLabel={(resourceId) => resourceId}
      demandLabel="計画工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  expect(screen.getByRole('img', { name: /r1/ })).toBeVisible()
  expect(screen.getByRole('img', { name: /r2/ })).toBeVisible()
  const charts = chartMock.configs as CapturedChart[]
  expect(charts).toHaveLength(2)
  expect(charts.map((chart) => chart.options.scales.y.suggestedMax)).toEqual([
    20, 20,
  ])
  expect(charts[0].data.datasets[0].type).toBe('bar')
  expect(charts[0].data.datasets[1]).toMatchObject({ type: 'line', tension: 0 })
  expect(
    charts[0].options.plugins.tooltip.callbacks.label({
      dataset: { label: '計画工数' },
      parsed: { y: 2.6666 },
    }),
  ).toBe('計画工数: 2.67 h')
  expect(charts[0].options.scales.y.ticks.callback(10)).toBe('10')
})

it('distinguishes source units in multiple ratio chart captions and image names', () => {
  render(
    <CapacityChart
      rows={['h', 'machine'].map((unit) => ({
        resourceId: 'group',
        date: '2026-11-26',
        capacity: 8,
        demand: 12,
        unit,
        processIds: [],
      }))}
      type="ratio"
      scale="day"
      period={{ startDate: '2026-11-26', endDate: '2026-11-26' }}
      label="負荷率"
      getResourceLabel={() => '資源'}
      demandLabel="計画工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  for (const unit of ['h', 'machine']) {
    const name = `資源 · 負荷率 (${unit}, %)`
    const image = screen.getByRole('img', { name })
    const figure = image.closest('figure')
    expect(figure).not.toBeNull()
    expect(figure?.querySelector('figcaption')).toHaveTextContent(name)
  }
})

it.each([
  {
    scale: 'week' as const,
    date: '2026-11-23',
    period: { startDate: '2026-11-25', endDate: '2026-11-27' },
    label: '2026-11-25 – 2026-11-27',
  },
  {
    scale: 'month' as const,
    date: '2026-11-01',
    period: { startDate: '2026-11-15', endDate: '2026-12-10' },
    label: '2026-11-15 – 2026-11-30',
  },
])(
  'shows the actual clipped $scale period for warnings and data',
  ({ scale, date, period, label }) => {
    render(
      <CapacityChart
        rows={[
          {
            resourceId: 'r',
            date,
            capacity: 0,
            demand: 6,
            unit: 'h',
            processIds: [],
          },
        ]}
        type="ratio"
        scale={scale}
        period={period}
        label="負荷率"
        getResourceLabel={() => '資源'}
        demandLabel="計画工数"
        capacityLabel="有効工数"
        noCapacityLabel="能力なし"
        formatDate={(date) => date}
      />,
    )
    expect(screen.getByText(`${label}: 能力なし`)).toBeVisible()
    expect(screen.getByText(`${label} · — 100%`)).toBeVisible()
    expect(screen.getByRole('img', { name: '資源 · 負荷率 (%)' })).toBeVisible()
  },
)

it('shows a separate 100% threshold series', () => {
  render(
    <CapacityChart
      rows={[
        {
          resourceId: 'r',
          date: '2026-11-26',
          capacity: 8,
          demand: 8,
          unit: 'h',
          processIds: [],
        },
      ]}
      type="ratio"
      scale="day"
      period={{ startDate: '2026-11-26', endDate: '2026-11-26' }}
      label="負荷率"
      getResourceLabel={() => '資源'}
      demandLabel="計画工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  expect(screen.getByRole('img', { name: '資源 · 負荷率 (%)' })).toBeVisible()
  expect(screen.getByText(/— 100%/)).toBeVisible()
})

it('keeps consecutive 200% periods straight and identifies the selected week', () => {
  const onSelect = vi.fn()
  render(
    <CapacityChart
      onSelect={onSelect}
      rows={['2026-11-23', '2026-11-30'].map((date) => ({
        resourceId: 'r',
        date,
        capacity: 8,
        demand: 16,
        unit: 'h',
        processIds: [],
      }))}
      type="ratio"
      scale="week"
      period={{ startDate: '2026-11-25', endDate: '2026-12-02' }}
      label="負荷率"
      getResourceLabel={() => '資源'}
      demandLabel="計画工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  const { data, options } = lastChart()
  expect(data.datasets[0]).toMatchObject({ tension: 0, data: [200, 200] })
  options.onClick(null, [])
  expect(onSelect).not.toHaveBeenCalled()
  options.onClick(null, [{ index: 1 }])
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({ resourceId: 'r', date: '2026-11-30' }),
  )
  expect(screen.getByText('2026-11-25 – 2026-12-02 · — 100%')).toBeVisible()
  expect(
    within(screen.getByRole('region')).getByText('100%'),
  ).toBeInTheDocument()
})

const resources = [
  {
    resourceId: 'worker',
    date: '2026-11-26',
    capacity: 8,
    demand: 2,
    unit: 'h',
    processIds: [],
  },
  {
    resourceId: 'machine',
    date: '2026-11-26',
    capacity: 8,
    demand: 48,
    unit: 'h',
    processIds: [],
  },
]
const common = {
  scale: 'day' as const,
  period: { startDate: '2026-11-26', endDate: '2026-11-27' },
  label: 'Load',
  getResourceLabel: (id: string) => id,
  demandLabel: 'Planned',
  capacityLabel: 'Available',
  noCapacityLabel: 'No capacity',
  formatDate: (date: string) => date,
}

function limits() {
  return (chartMock.configs as CapturedChart[]).map(
    (chart) => chart.options.scales.y.suggestedMax,
  )
}

it('sizes effort per resource by default for a hundred resources and includes every plotted day', () => {
  const rows = [
    ...resources,
    { ...resources[0], date: '2026-11-27', demand: null, capacity: 6 },
    ...Array.from({ length: 98 }, (_, i) => ({
      ...resources[1],
      resourceId: 'line-' + i,
      demand: 1000,
    })),
  ]
  render(<CapacityChart {...common} rows={rows} type="effort" />)
  expect(limits().slice(0, 2)).toEqual([8, 48])
})

it('keeps the 100% guide in each ratio plot without copying a 600% peak onto a different resource', () => {
  render(<CapacityChart {...common} rows={resources} type="ratio" />)
  expect(limits()).toEqual([100, 600])
})

it('recomputes the shared maximum after filtering and keeps dissimilar units separate', () => {
  const days = {
    ...resources[0],
    resourceId: 'special',
    unit: 'day',
    capacity: 1,
    demand: 1,
  }
  const { rerender } = render(
    <CapacityChart
      {...common}
      rows={[...resources, days]}
      type="effort"
      axis="shared"
    />,
  )
  expect(limits()).toEqual([48, 48, 1])
  chartMock.configs.length = 0
  rerender(
    <CapacityChart
      {...common}
      rows={[resources[0], days]}
      type="effort"
      axis="shared"
    />,
  )
  expect(limits()).toEqual([8, 1])
})

it('shares percentages on request and ignores missing or zero capacity', () => {
  render(
    <CapacityChart
      {...common}
      type="ratio"
      axis="shared"
      rows={[
        ...resources,
        { ...resources[0], date: '2026-11-27', capacity: 0, demand: 800 },
      ]}
    />,
  )
  expect(limits()).toEqual([600, 600])
})

import { render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { CapacityChart } from './CapacityChart'

vi.mock('chart.js/auto', () => ({
  default: class {
    destroy() {}
  },
}))

it('marks zero capacity with demand on the ratio chart instead of hiding it', () => {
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
      resourceLabel="資源"
      demandLabel="需要工数"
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
      resourceLabel="資源"
      demandLabel="需要工数"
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
    expect(within(figure!).getByText(name)).toBeVisible()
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
        resourceLabel="資源"
        demandLabel="需要工数"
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

it('does not overlap the 100% threshold label with the maximum axis label', () => {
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
      resourceLabel="資源"
      demandLabel="需要工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  expect(screen.getByRole('img', { name: '資源 · 負荷率 (%)' })).toBeVisible()
  expect(screen.getByText(/— 100%/)).toBeVisible()
})

it('shows the full clipped range and a separate threshold for multiple weeks', () => {
  render(
    <CapacityChart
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
      resourceLabel="資源"
      demandLabel="需要工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
      formatDate={(date) => date}
    />,
  )
  expect(screen.getByText('2026-11-25 – 2026-12-02 · — 100%')).toBeVisible()
  expect(within(screen.getByRole('region')).getByText('100%')).toBeInTheDocument()
})

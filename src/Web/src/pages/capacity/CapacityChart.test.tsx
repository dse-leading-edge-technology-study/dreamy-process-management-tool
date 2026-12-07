import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { CapacityChart } from './CapacityChart'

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
      label="負荷率"
      resourceLabel="資源"
      demandLabel="需要工数"
      capacityLabel="有効工数"
      noCapacityLabel="能力なし"
    />,
  )
  expect(screen.getByText(/2026-11-26.*能力なし/)).toBeVisible()
  expect(screen.getByRole('img', { name: '資源 · 負荷率 (%)' })).toBeVisible()
  expect(screen.getByRole('region', { name: '負荷率' })).toHaveAttribute(
    'tabindex',
    '0',
  )
})

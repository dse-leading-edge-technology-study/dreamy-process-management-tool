import { describe, expect, it } from 'vitest'
import { processDelayDays } from './processDelay'

describe('processDelayDays', () => {
  const base = { endDate: '2026-11-20', actualEndDate: null }
  it('counts days until today for unfinished processes', () => {
    expect(
      processDelayDays({ ...base, status: 'in-progress' }, '2026-11-25'),
    ).toBe(5)
  })
  it('returns null when not past the planned end date', () => {
    expect(
      processDelayDays({ ...base, status: 'not-started' }, '2026-11-20'),
    ).toBeNull()
  })
  it('uses the actual end date for completed processes', () => {
    expect(
      processDelayDays(
        { ...base, status: 'completed', actualEndDate: '2026-11-22' },
        '2026-12-01',
      ),
    ).toBe(2)
    expect(
      processDelayDays({ ...base, status: 'completed' }, '2026-12-01'),
    ).toBeNull()
  })
})

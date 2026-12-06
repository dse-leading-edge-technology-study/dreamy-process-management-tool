import { describe, expect, it } from 'vitest'
import { processProgressText } from './progressText'

const display = {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat('ja-JP', options).format(value),
}

describe('processProgressText', () => {
  it('rounds aggregated progress to a whole percent', () => {
    expect(
      processProgressText({ progress: 46.667, progressUnset: false }, display),
    ).toBe('47%')
    expect(
      processProgressText({ progress: 18.167, progressUnset: false }, display),
    ).toBe('18%')
  })

  it('shows unset progress as a dash', () => {
    expect(
      processProgressText({ progress: 0, progressUnset: true }, display),
    ).toBe('—')
  })
})

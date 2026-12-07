import { describe, expect, it } from 'vitest'
import { processProgressText } from './progressText'

const display = {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat('ja-JP', options).format(value),
}

describe('processProgressText', () => {
  it('defaults to one decimal place with half-up rounding', () => {
    expect(
      processProgressText({ progress: 46.667, progressUnset: false }, display),
    ).toBe('46.7%')
    expect(
      processProgressText({ progress: 18.167, progressUnset: false }, display),
    ).toBe('18.2%')
    expect(
      processProgressText({ progress: 100, progressUnset: false }, display),
    ).toBe('100.0%')
  })

  it('uses the selected precision and rounding mode', () => {
    const process = { progress: 99.99, progressUnset: false }
    expect(
      processProgressText(process, {
        ...display,
        preferences: {
          progressFractionDigits: 1,
          progressRounding: 'truncate',
        },
      }),
    ).toBe('99.9%')
    expect(
      processProgressText(process, {
        ...display,
        preferences: { progressFractionDigits: 0, progressRounding: 'round' },
      }),
    ).toBe('100%')
    expect(
      processProgressText(
        { progress: 46.667, progressUnset: false },
        {
          ...display,
          preferences: {
            progressFractionDigits: 2,
            progressRounding: 'truncate',
          },
        },
      ),
    ).toBe('46.66%')
  })

  it('shows unset progress as a dash', () => {
    expect(
      processProgressText({ progress: 0, progressUnset: true }, display),
    ).toBe('—')
  })
})

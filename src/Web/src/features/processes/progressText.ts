import type { Process } from '../../shared/api'

/**
 * Formats process progress for display. Progress that the progress policy
 * leaves unset is shown as "—" so it is never confused with 0%. Aggregated
 * progress without a rounding setting can have many decimals, so it is shown
 * rounded to a whole percent (#94).
 */
export function processProgressText(
  process: Pick<Process, 'progress' | 'progressUnset'>,
  display: {
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  },
): string {
  return process.progressUnset
    ? '—'
    : `${display.formatNumber(process.progress, { maximumFractionDigits: 0 })}%`
}

import type { Preferences, Process } from '../../shared/api'

type ProgressDisplay = {
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  preferences?: Pick<Preferences, 'progressFractionDigits' | 'progressRounding'>
}

export function formatProgressNumber(
  value: number,
  display: ProgressDisplay,
): string {
  const digits = display.preferences?.progressFractionDigits ?? 1
  const truncate = display.preferences?.progressRounding === 'truncate'
  // Remove floating-point calculation noise before truncating, without changing aggregation.
  const displayValue = truncate ? Number(value.toPrecision(15)) : value
  return display.formatNumber(displayValue, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    roundingMode: truncate ? 'trunc' : 'halfExpand',
  })
}

export function processProgressText(
  process: Pick<Process, 'progress' | 'progressUnset'>,
  display: ProgressDisplay,
): string {
  return process.progressUnset
    ? '—'
    : `${formatProgressNumber(process.progress, display)}%`
}

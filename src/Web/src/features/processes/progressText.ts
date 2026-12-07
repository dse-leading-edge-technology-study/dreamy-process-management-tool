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
  // Keep eight guard digits beyond the displayed precision to absorb calculation noise.
  const displayValue = truncate ? Number(value.toFixed(digits + 8)) : value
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

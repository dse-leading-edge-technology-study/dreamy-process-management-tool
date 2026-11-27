import type { Preferences } from '../../shared/api'
import {
  formatPreferenceNumber,
  formatPreferenceDate,
} from '../../shared/lib/dateOnly'

export function formatValue(
  value: unknown,
  unset: string,
  locale: string,
  preferences?: Preferences,
): string {
  if (value === undefined || value === null) return unset
  if (typeof value === 'number')
    return formatPreferenceNumber(
      value,
      {
        numberFormat:
          preferences?.numberFormat ?? (locale === 'en' ? 'en' : 'ja'),
      },
      { maximumFractionDigits: 20 },
    )
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return formatPreferenceDate(value, preferences?.dateFormat)
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

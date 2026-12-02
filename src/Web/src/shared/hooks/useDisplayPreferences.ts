import { usePreferences } from '../api'
import { useTranslation } from '../i18n'
import {
  formatPreferenceDate,
  formatPreferenceDateTime,
  formatPreferenceNumber,
  type DateOnly,
  type DateTimeDisplayPreferences,
} from '../lib/dateOnly'

export function useDisplayPreferences() {
  const query = usePreferences()
  const { i18n } = useTranslation('common')
  const preferences = query.data
  const language =
    preferences?.locale ?? (i18n.resolvedLanguage === 'en' ? 'en' : 'ja')
  const values: DateTimeDisplayPreferences = {
    locale: language,
    dateFormat: preferences?.dateFormat ?? 'yyyy-MM-dd',
    timeFormat: preferences?.timeFormat ?? 'HH:mm',
    timeZone: preferences?.timeZone ?? 'Asia/Tokyo',
  }
  const numberFormat = preferences?.numberFormat ?? language
  const density = preferences?.density ?? 'compact'
  return {
    preferences,
    isPending: query.isPending,
    error: query.error,
    locale: language === 'en' ? 'en-US' : 'ja-JP',
    language,
    dateFormat: values.dateFormat,
    timeFormat: values.timeFormat,
    timeZone: values.timeZone,
    numberFormat,
    density,
    rowHeight: density === 'compact' ? 36 : 40,
    weekStartsOn: preferences?.weekStartsOn ?? 1,
    formatDate: (value: DateOnly) =>
      formatPreferenceDate(value, values.dateFormat),
    formatDateTime: (value: string) => formatPreferenceDateTime(value, values),
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
      formatPreferenceNumber(value, { numberFormat }, options),
  }
}

import type { TFunction } from 'i18next'

// Approvals compare collections, while history records each scalar separately.
export function calendarFieldLabel(
  field: string,
  t: TFunction,
  formatDate: (date: string) => string,
) {
  const [, setting, dateOrIndex, property] = field.split('.')
  const position =
    dateOrIndex === undefined ? '' : ' ' + (Number(dateOrIndex) + 1)
  switch (setting) {
    case 'importHolidays':
      return t('admin:days.policy')
    case 'holidayNames':
      return [
        formatDate(dateOrIndex),
        t('admin:days.holiday'),
        t('approvals:fields.names.' + property),
      ].join(' · ')
    case 'workingDates':
      return t('admin:days.working') + position
    case 'overtime':
      return formatDate(dateOrIndex) + ' · ' + t('admin:days.hours')
    case 'leave': {
      const label = t('admin:days.leave') + position
      if (!property) return label
      const part =
        property === 'date'
          ? t('approvals:fields.date')
          : property === 'resourceId'
            ? t('admin:days.person')
            : t('admin:days.leaveName')
      return label + ' · ' + part
    }
    default:
      return t('admin:calendar')
  }
}

import { useState } from 'react'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { Button, Dialog, SelectField } from '../../shared/ui'
import type { CalendarDays } from './calendarDays'
import { holidayYears, japaneseHolidays } from './japaneseHolidays'
import styles from './calendar.module.css'

export function HolidayImportDialog({
  calendar,
  year,
  onApply,
  onClose,
  disabled,
  disabledReason,
}: {
  calendar: CalendarDays
  year: number
  onApply: (next: CalendarDays, first: string) => void
  onClose: () => void
  disabled: boolean
  disabledReason?: string
}) {
  const { t } = useTranslation('admin')
  const display = useDisplayPreferences()
  const [selected, setSelected] = useState(
    holidayYears.includes(year) ? year : holidayYears.at(-1)!,
  )
  const details = calendar.calendarDetails
  const days = japaneseHolidays(selected)
  const keep = (date: string) =>
    details.workingDates.includes(date) || !!details.holidayNames[date]
  const additions = days.filter(({ date }) => !keep(date))
  function apply() {
    const holidays = new Set(calendar.holidays)
    const holidayNames = { ...details.holidayNames }
    for (const { date, names } of additions) {
      holidays.add(date)
      holidayNames[date] = names
    }
    onApply(
      {
        ...calendar,
        holidays: [...holidays].sort(),
        calendarDetails: { ...details, holidayNames },
      },
      days[0].date,
    )
  }
  return (
    <Dialog
      open
      title={t('days.preview')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant="primary"
            disabled={disabled || !additions.length}
            disabledReason={disabled ? disabledReason : t('days.noneToImport')}
            onClick={apply}
          >
            {t('days.importCount', { count: additions.length })}
          </Button>
        </>
      }
    >
      <SelectField
        native
        label={t('days.year')}
        value={String(selected)}
        options={holidayYears.map((value) => ({
          value: String(value),
          label: String(value),
        }))}
        onChange={(value) => setSelected(Number(value))}
      />
      <p className={styles.note}>{t('days.keepHint')}</p>
      <ul className={styles.preview}>
        {days.map(({ date, names }) => (
          <li key={date}>
            <time dateTime={date}>{display.formatDate(date)}</time>
            <span>{names[display.language]}</span>
            {keep(date) && (
              <span className={styles.note}>{t('days.keep')}</span>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

import { useState } from 'react'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { daysBetween } from '../../shared/lib/dateOnly'
import { Button, Dialog, Field, SelectField } from '../../shared/ui'
import {
  setCalendarRange,
  type CalendarDays,
  type DayChange,
} from './calendarDays'
import styles from './calendar.module.css'

export function CalendarRangeDialog({
  calendar,
  date,
  label,
  people,
  disabled,
  disabledReason,
  onApply,
  onClose,
}: {
  calendar: CalendarDays
  date: string
  label: string
  people: { value: string; label: string }[]
  disabled: boolean
  disabledReason?: string
  onApply: (next: CalendarDays, first: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation('admin')
  const display = useDisplayPreferences()
  const details = calendar.calendarDetails
  const names = details.holidayNames[date]
  const currentName = names?.[display.language] || names?.ja || ''
  const [start, setStart] = useState(date)
  const [end, setEnd] = useState(date)
  const [kind, setKind] = useState<DayChange['kind']>(
    details.overtime[date]
      ? 'overtime'
      : details.workingDates.includes(date)
        ? 'working'
        : 'holiday',
  )
  const [holidayName, setHolidayName] = useState(currentName)
  const [hours, setHours] = useState(String(details.overtime[date] ?? ''))
  const [person, setPerson] = useState('')
  const [leaveName, setLeaveName] = useState('')
  const [dirty, setDirty] = useState(false)
  const personal = kind === 'leave' || kind === 'cancelLeave'
  const days = start && end ? daysBetween(start, end) + 1 : 0
  const rangeError =
    start && end && days <= 0
      ? t('days.reversed')
      : days > 3660
        ? t('days.tooLong')
        : undefined
  const hoursError =
    kind === 'overtime' && !(Number(hours) > 0 && Number(hours) <= 24)
  const missingPerson = personal && !people.some((row) => row.value === person)
  function disabledMessage() {
    if (disabled) return disabledReason ?? t('unauthorized')
    if (!start || !end) return t('date')
    if (rangeError) return rangeError
    if (hoursError) return t('days.invalidHours')
    if (missingPerson)
      return t(people.length ? 'days.choosePerson' : 'days.noPeople')
    if (
      kind === 'cancelLeave' &&
      !details.leave.some(
        (row) =>
          row.resourceId === person && row.date >= start && row.date <= end,
      )
    )
      return t('days.noLeave')
  }
  const reason = disabledMessage()
  const leaves = details.leave.filter((row) => row.date === date)
  function apply() {
    if (reason) return
    let change: DayChange
    if (kind === 'holiday') {
      const name = holidayName.trim()
      change = {
        kind,
        names:
          name === currentName
            ? names
            : name
              ? { ja: name, en: name }
              : undefined,
      }
    } else if (kind === 'overtime') {
      change = { kind, hours: Number(hours) }
    } else if (kind === 'leave' || kind === 'cancelLeave') {
      change = { kind, resourceId: person, name: leaveName.trim() }
    } else {
      change = { kind }
    }
    onApply(setCalendarRange(calendar, start, end, change), start)
  }
  return (
    <Dialog
      title={t('days.edit')}
      open
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button
          variant="primary"
          disabled={!!reason}
          disabledReason={reason}
          onClick={apply}
        >
          {days > 0 && !rangeError
            ? t('days.applyCount', { count: days })
            : t('days.apply')}
        </Button>
      }
    >
      {date && (
        <div className={styles.summary}>
          <strong>
            {display.formatDate(date)} · {label}
          </strong>
          {leaves.map((row) => (
            <span key={row.resourceId}>
              {t('days.leave')} ·{' '}
              {people.find((p) => p.value === row.resourceId)?.label ??
                t('days.unavailable')}
              {row.name && ' · ' + row.name}
            </span>
          ))}
        </div>
      )}
      <fieldset
        disabled={disabled}
        className={styles.fields}
        onChange={() => setDirty(true)}
      >
        <Field
          label={t('days.start')}
          type="date"
          required
          value={start}
          onChange={(value) => {
            if (start === end) setEnd(value)
            setStart(value)
          }}
        />
        <Field
          label={t('days.end')}
          type="date"
          required
          value={end}
          error={rangeError}
          onChange={setEnd}
        />
        <SelectField
          label={t('days.change')}
          native
          value={kind}
          onChange={(value) => setKind(value as DayChange['kind'])}
          options={[
            'holiday',
            'working',
            'overtime',
            'reset',
            'leave',
            'cancelLeave',
          ].map((value) => ({
            value,
            label: t('days.' + value),
          }))}
        />
        {kind === 'holiday' && (
          <Field
            label={t('days.name')}
            value={holidayName}
            onChange={setHolidayName}
          />
        )}
        {kind === 'overtime' && (
          <Field
            label={t('days.hours')}
            type="number"
            step="any"
            required
            value={hours}
            error={hours && hoursError ? t('days.invalidHours') : undefined}
            onChange={setHours}
          />
        )}
        {personal && (
          <SelectField
            label={t('days.person')}
            native
            required
            value={person}
            placeholder={t('days.choosePerson')}
            options={people}
            error={!people.length ? t('days.noPeople') : undefined}
            onChange={(value) => {
              setPerson(value)
              setLeaveName(
                leaves.find((row) => row.resourceId === value)?.name ?? '',
              )
            }}
          />
        )}
        {kind === 'leave' && (
          <Field
            label={t('days.leaveName')}
            value={leaveName}
            onChange={setLeaveName}
          />
        )}
      </fieldset>
      <p className={styles.note}>
        {t(
          personal
            ? 'days.personalHint'
            : kind === 'overtime'
              ? 'days.overtimeHint'
              : 'days.sharedHint',
        )}
      </p>
    </Dialog>
  )
}

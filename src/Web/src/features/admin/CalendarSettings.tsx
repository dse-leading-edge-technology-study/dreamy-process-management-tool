import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Resource } from '../../shared/api'
import { workingDayPredicate } from '../../shared/api/schedule'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  addDays,
  formatDateOnly,
  toDateOnly,
  toUTCDate,
} from '../../shared/lib/dateOnly'
import {
  Button,
  Card,
  CheckboxField,
  IconButton,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import { CalendarRangeDialog } from './CalendarRangeDialog'
import { HolidayImportDialog } from './HolidayImportDialog'
import type { CalendarDays } from './calendarDays'
import styles from './calendar.module.css'

export function CalendarSettings({
  calendar,
  people,
  onChange,
  disabled,
  disabledReason,
}: {
  calendar: CalendarDays
  people: Pick<Resource, 'id' | 'code' | 'names'>[]
  onChange: (value: CalendarDays) => void
  disabled: boolean
  disabledReason?: string
}) {
  const { t } = useTranslation('admin')
  const display = useDisplayPreferences()
  const today = toDateOnly(new Date(), display.timeZone)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [editing, setEditing] = useState<{
    date: string
    label: string
  } | null>(null)
  const [focused, setFocused] = useState(today)
  const monthGrid = useRef<HTMLDivElement>(null)
  const [importing, setImporting] = useState(false)
  const { workingWeekdays, calendarDetails: details } = calendar
  const working = workingDayPredicate(calendar)
  const first = month + '-01'
  const tabStop = focused.startsWith(month) ? focused : first
  const leaveCounts = new Map<string, number>()
  for (const { date } of details.leave)
    leaveCounts.set(date, (leaveCounts.get(date) ?? 0) + 1)
  const start = toUTCDate(first)
  const leading = (start.getUTCDay() - display.weekStartsOn + 7) % 7
  const weekdays = Array.from(
    { length: 7 },
    (_, index) => (display.weekStartsOn + index) % 7,
  )
  const last = toUTCDate(first)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  const title = formatDateOnly(first, display.locale, {
    month: 'long',
    year: 'numeric',
  })
  const options = people.map(({ id, code, names }) => ({
    value: id,
    label: (names[display.language] || names.ja) + ' · ' + code,
  }))
  const locked = {
    disabled,
    disabledReason: disabledReason ?? t('unauthorized'),
  }
  function apply(next: CalendarDays, date: string) {
    onChange(next)
    setMonth(date.slice(0, 7))
    setEditing(null)
    setImporting(false)
  }
  function move(delta: number) {
    const next = toUTCDate(first)
    next.setUTCMonth(next.getUTCMonth() + delta)
    setMonth(next.toISOString().slice(0, 7))
  }

  return (
    <Card
      title={t('calendar')}
      className={styles.calendar}
      actions={
        <Button {...locked} onClick={() => setEditing({ date: '', label: '' })}>
          {t('days.range')}
        </Button>
      }
    >
      <Toolbar className={styles.navigation}>
        <IconButton
          label={t('days.previous')}
          onClick={() => move(-1)}
          disabled={month === '0000-01'}
          disabledReason={t('days.boundary')}
        >
          <ChevronLeft size={16} aria-hidden />
        </IconButton>
        <strong aria-live="polite">{title}</strong>
        <IconButton
          label={t('days.next')}
          onClick={() => move(1)}
          disabled={month === '9999-12'}
          disabledReason={t('days.boundary')}
        >
          <ChevronRight size={16} aria-hidden />
        </IconButton>
        <Button variant="ghost" onClick={() => setMonth(today.slice(0, 7))}>
          {t('days.today')}
        </Button>
      </Toolbar>
      <div
        ref={monthGrid}
        className={styles.month}
        role="group"
        aria-label={title}
      >
        {weekdays.map((day) => (
          <span key={day} className={styles.weekday}>
            {formatDateOnly(
              addDays(first, (day - start.getUTCDay() + 7) % 7),
              display.locale,
              { weekday: 'short' },
            )}
          </span>
        ))}
        {Array.from({ length: last.getUTCDate() }, (_, index) => {
          const date = addDays(first, index)
          const named = details.holidayNames[date]
          const hours = details.overtime[date]
          const count = leaveCounts.get(date)
          const off = !working(date)
          const label = hours
            ? t('days.extra', { hours: display.formatNumber(hours) })
            : named?.[display.language] ||
              named?.ja ||
              t(off ? 'days.holiday' : 'days.working')
          const leaveLabel = count ? t('days.leaveCount', { count }) : ''
          const status = named ? t('days.holiday') + ' · ' + label : label
          const description = [display.formatDate(date), status, leaveLabel]
            .filter(Boolean)
            .join(' · ')
          return (
            <Button
              key={date}
              unstyled
              className={styles.day}
              style={index === 0 ? { gridColumnStart: leading + 1 } : undefined}
              aria-label={description}
              aria-current={date === today ? 'date' : undefined}
              title={description}
              data-off={off}
              data-special={!!hours || details.workingDates.includes(date)}
              tabIndex={date === tabStop ? 0 : -1}
              onFocus={() => setFocused(date)}
              onKeyDown={(event) => {
                const offsets: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -7,
                  ArrowDown: 7,
                }
                const offset = offsets[event.key]
                if (!offset) return
                event.preventDefault()
                const buttons = monthGrid.current?.querySelectorAll('button')
                buttons?.[index + offset]?.focus()
              }}
              onClick={() => setEditing({ date, label: status })}
            >
              <b>{index + 1}</b>
              <span>{label}</span>
              {leaveLabel && <small>{leaveLabel}</small>}
            </Button>
          )
        })}
      </div>
      <div className={styles.policy}>
        <SelectField
          native
          label={t('days.policy')}
          disabled={disabled}
          options={[
            { value: 'import', label: t('days.include') },
            { value: 'skip', label: t('days.skip') },
          ]}
          value={details.importHolidays ? 'import' : 'skip'}
          onChange={(value) =>
            onChange({
              ...calendar,
              calendarDetails: {
                ...details,
                importHolidays: value === 'import',
              },
            })
          }
        />
        <Button
          disabled={disabled || !details.importHolidays}
          disabledReason={disabled ? locked.disabledReason : t('days.enable')}
          onClick={() => setImporting(true)}
        >
          {t('days.preview')}
        </Button>
      </div>
      <fieldset className={styles.weekdays} disabled={disabled}>
        <legend>{t('weekdays')}</legend>
        <Toolbar>
          {weekdays.map((day) => (
            <CheckboxField
              key={day}
              label={t('weekdaysNames.' + day)}
              checked={workingWeekdays.includes(day)}
              onChange={(checked) =>
                onChange({
                  ...calendar,
                  workingWeekdays: checked
                    ? [...workingWeekdays, day].sort()
                    : workingWeekdays.filter((value) => value !== day),
                })
              }
            />
          ))}
        </Toolbar>
      </fieldset>
      <p className={styles.note}>{t('days.publication')}</p>
      {editing !== null && (
        <CalendarRangeDialog
          {...locked}
          calendar={calendar}
          date={editing.date}
          label={editing.label}
          people={options}
          onApply={apply}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && (
        <HolidayImportDialog
          {...locked}
          calendar={calendar}
          year={start.getUTCFullYear()}
          onApply={apply}
          onClose={() => setImporting(false)}
        />
      )}
    </Card>
  )
}

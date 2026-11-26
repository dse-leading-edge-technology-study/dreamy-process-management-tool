import { useTranslation } from '../../shared/i18n'
import { Button, Card, CheckboxField, Field, Toolbar } from '../../shared/ui'

export function CalendarSettings({
  weekdays,
  holidays,
  onWeekdays,
  onHolidays,
  disabled,
}: {
  weekdays: number[]
  holidays: string[]
  onWeekdays: (value: number[]) => void
  onHolidays: (value: string[]) => void
  disabled: boolean
}) {
  const { t } = useTranslation('admin')
  return (
    <Card title={t('calendar')}>
      <fieldset disabled={disabled}>
        <legend>{t('weekdays')}</legend>
        <Toolbar>
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <CheckboxField
              key={day}
              label={t(`weekdaysNames.${day}`)}
              checked={weekdays.includes(day)}
              onChange={(checked) =>
                onWeekdays(
                  checked
                    ? [...weekdays, day].sort()
                    : weekdays.filter((value) => value !== day),
                )
              }
            />
          ))}
        </Toolbar>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>{t('holidays')}</legend>
        <Button onClick={() => onHolidays([...holidays, ''])}>
          {t('addHoliday')}
        </Button>
        {holidays.map((holiday, index) => (
          <Toolbar key={index}>
            <Field
              label={t('holiday')}
              type="date"
              value={holiday}
              required
              onChange={(value) =>
                onHolidays(
                  holidays.map((date, position) =>
                    position === index ? value : date,
                  ),
                )
              }
            />
            <Button
              variant="danger"
              onClick={() =>
                onHolidays(holidays.filter((_, position) => position !== index))
              }
            >
              {t('removeHoliday')}
            </Button>
          </Toolbar>
        ))}
      </fieldset>
    </Card>
  )
}

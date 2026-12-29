import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import { CalendarSettings } from './CalendarSettings'
import { calendarDays, setCalendarRange } from './calendarDays'
import * as messages from './messages'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
beforeEach(async () => {
  await i18n.changeLanguage('en')
})

const people = [
  { id: 'one', names: { ja: '佐藤', en: 'Sato' }, code: 'EMP-01' },
  { id: 'two', names: { ja: '鈴木', en: 'Suzuki' }, code: 'EMP-02' },
]

function setup(disabled = false) {
  const onChange = vi.fn()
  const api = {
    getPreferences: async () => ({ locale: 'en' }),
  } as unknown as WorkspaceApi
  function Editor() {
    const [calendar, setCalendar] = useState({
      ...calendarDays(null),
      workingWeekdays: [1],
    })
    return (
      <CalendarSettings
        calendar={calendar}
        disabled={disabled}
        people={people}
        onChange={(next) => {
          setCalendar(next)
          onChange(next)
        }}
      />
    )
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <Editor />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return onChange
}

function input(name: RegExp, value: string) {
  fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(name), {
    target: { value },
  })
}
function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}

it('sets one inclusive range across years and restores weekday rules per date', () => {
  const change = setup()
  fireEvent.click(screen.getByLabelText('Tuesday'))
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ workingWeekdays: [1, 2] }),
  )
  click('Set date range')
  input(/Start date/, '2026-12-29')
  input(/End date/, '2026-02-29')
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
  input(/End date/, '2026-12-28')
  expect(screen.getByLabelText(/End date/)).toHaveAccessibleDescription(
    'End date must be on or after the start date.',
  )
  expect(change).toHaveBeenCalledTimes(1)
  input(/End date/, '2027-01-03')
  input(/Holiday name/, 'Winter break')
  click('Apply (6)')
  expect(change.mock.lastCall?.[0].holidays).toEqual([
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ])
  expect(screen.getAllByRole('button', { name: /Winter break/ })).toHaveLength(
    3,
  )
  click('Next month')
  expect(screen.getAllByRole('button', { name: /Winter break/ })).toHaveLength(
    3,
  )
  click(/2027-01-02 · Holiday · Winter break/)
  input(/Change/, 'overtime')
  input(/Overtime hours/, '25')
  expect(screen.getByRole('button', { name: 'Apply (1)' })).toBeDisabled()
  input(/Overtime hours/, '2')
  click('Apply (1)')
  click(/2027-01-02 · OT 2 h/)
  input(/Change/, 'reset')
  click('Apply (1)')
  expect(change.mock.lastCall?.[0].calendarDetails).toMatchObject({
    workingDates: [],
    overtime: {},
  })
  expect(
    change.mock.lastCall?.[0].calendarDetails.holidayNames['2027-01-02'],
  ).toBeUndefined()
  click('Previous month')
  expect(
    screen.getByRole('button', { name: /2026-12-31 · Holiday · Winter break/ }),
  ).toBeVisible()
})

it('previews holidays without mutating the calendar and protects custom overrides on repeat import', () => {
  const change = setup()
  click('Set date range')
  input(/Start date/, '2027-01-01')
  input(/Holiday name/, 'Custom')
  click('Apply (1)')
  click(/2027-01-11/)
  input(/Change/, 'working')
  click('Apply (1)')
  click('Import holidays')
  expect(screen.getByText('Substitute holiday')).toBeVisible()
  expect(screen.getAllByText('Keep existing')).toHaveLength(2)
  expect(change).toHaveBeenCalledTimes(2)
  click('Import (15)')
  expect(change.mock.lastCall?.[0].holidays).toHaveLength(16)
  expect(
    screen.getByRole('button', { name: /2027-01-01 · Holiday · Custom/ }),
  ).toBeVisible()
  expect(
    screen.getByRole('button', { name: /2027-01-11 · Workday/ }),
  ).toBeVisible()
  click('Import holidays')
  expect(screen.getByRole('button', { name: 'Import (0)' })).toBeDisabled()
  click('Cancel')
  fireEvent.change(screen.getByLabelText('Japanese public holidays'), {
    target: { value: 'skip' },
  })
  expect(screen.getByRole('button', { name: 'Import holidays' })).toBeDisabled()
  expect(change.mock.lastCall?.[0].holidays).toHaveLength(16)
})

it('overwrites and cancels leave for just the selected person and day', () => {
  const start = '2027-01-20',
    end = '2027-01-21'
  const first = { kind: 'leave' as const, resourceId: 'one', name: 'Paid' }
  const both = setCalendarRange(
    setCalendarRange(calendarDays(null), start, end, first),
    start,
    start,
    { ...first, resourceId: 'two' },
  )
  const updated = setCalendarRange(both, start, start, {
    ...first,
    name: 'Other',
  })
  expect(updated.calendarDetails.leave).toHaveLength(3)
  const shared = setCalendarRange(updated, start, end, { kind: 'holiday' })
  const next = setCalendarRange(shared, start, start, {
    ...first,
    kind: 'cancelLeave',
  })
  expect(next.holidays).toEqual([start, end])
  expect(next.calendarDetails.leave).toEqual([
    { date: end, resourceId: 'one', name: 'Paid' },
    { date: start, resourceId: 'two', name: 'Paid' },
  ])
})

it('keeps navigation available while preventing read-only edits', () => {
  const change = setup(true)
  expect(screen.getByRole('button', { name: 'Set date range' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Import holidays' })).toBeDisabled()
  click('Next month')
  click(/-01 · /)
  expect(screen.getByLabelText(/Start date/)).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Apply (1)' })).toBeDisabled()
  expect(change).not.toHaveBeenCalled()
})

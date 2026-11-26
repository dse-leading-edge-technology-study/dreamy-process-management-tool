import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { i18n, registerNamespace } from '../../shared/i18n'
import { CalendarSettings } from './CalendarSettings'
import * as messages from './messages'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
it('edits working weekdays and dated holidays without inventing calendar defaults', async () => {
  await i18n.changeLanguage('en')
  const onWeekdays = vi.fn(),
    onHolidays = vi.fn()
  const { rerender } = render(
    <CalendarSettings
      weekdays={[1]}
      holidays={['2026-11-26']}
      onWeekdays={onWeekdays}
      onHolidays={onHolidays}
      disabled={false}
    />,
  )
  fireEvent.click(screen.getByLabelText('Tuesday'))
  expect(onWeekdays).toHaveBeenCalledWith([1, 2])
  fireEvent.click(screen.getByRole('button', { name: 'Add holiday' }))
  expect(onHolidays).toHaveBeenCalledWith(['2026-11-26', ''])
  rerender(
    <CalendarSettings
      weekdays={[1, 2]}
      holidays={['2026-11-26', '']}
      onWeekdays={onWeekdays}
      onHolidays={onHolidays}
      disabled={false}
    />,
  )
  fireEvent.change(screen.getAllByLabelText(/Holiday/)[1], {
    target: { value: '2026-11-27' },
  })
  expect(onHolidays).toHaveBeenCalledWith(['2026-11-26', '2026-11-27'])
  fireEvent.click(screen.getAllByRole('button', { name: 'Remove holiday' })[0])
  expect(onHolidays).toHaveBeenCalledWith([''])
  fireEvent.click(screen.getByLabelText('Monday'))
  expect(onWeekdays).toHaveBeenCalledWith([2])
})

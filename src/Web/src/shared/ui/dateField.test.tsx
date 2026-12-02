import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { parsePreferenceDate } from '../lib/dateOnly'
import { DateFormatContext } from './dateFormatContext'
import { Field } from './index'

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <Field label="Start" type="date" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  )
}

describe('preference-formatted date field', () => {
  it('shows and accepts the preference format while keeping ISO values', async () => {
    render(
      <DateFormatContext.Provider value="dd/MM/yyyy">
        <Harness initial="2026-10-26" />
      </DateFormatContext.Provider>,
    )
    const input = screen.getByLabelText('Start')
    expect(input).toHaveValue('26/10/2026')
    await userEvent.clear(input)
    expect(input).toHaveAttribute('placeholder', 'dd/MM/yyyy')
    await userEvent.type(input, '03/11/2026')
    expect(input).toHaveValue('03/11/2026')
    expect(screen.getByTestId('value')).toHaveTextContent('2026-11-03')
  })

  it('emits an empty value for incomplete or impossible dates', async () => {
    render(<Harness initial="" />)
    const input = screen.getByLabelText('Start')
    await userEvent.type(input, '2026-02-30')
    expect(input).toHaveValue('2026-02-30')
    expect(screen.getByTestId('value')).toBeEmptyDOMElement()
  })

  it('parses each supported format', () => {
    expect(parsePreferenceDate('10/26/2026', 'MM/dd/yyyy')).toBe('2026-10-26')
    expect(parsePreferenceDate('26/10/2026', 'dd/MM/yyyy')).toBe('2026-10-26')
    expect(parsePreferenceDate('2026-10-26', 'dd/MM/yyyy')).toBeNull()
  })
})

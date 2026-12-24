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

  it('re-renders from the ISO value when the date format changes', async () => {
    const view = render(
      <DateFormatContext.Provider value="dd/MM/yyyy">
        <Harness initial="" />
      </DateFormatContext.Provider>,
    )
    const input = screen.getByLabelText('Start')
    await userEvent.type(input, '03/11/2026')
    expect(screen.getByTestId('value')).toHaveTextContent('2026-11-03')
    view.rerender(
      <DateFormatContext.Provider value="MM/dd/yyyy">
        <Harness initial="" />
      </DateFormatContext.Provider>,
    )
    expect(screen.getByLabelText('Start')).toHaveValue('11/03/2026')
    expect(screen.getByTestId('value')).toHaveTextContent('2026-11-03')
  })

  it('rejects whitespace-only text in a required date but not an optional one', async () => {
    render(
      <form>
        <Field label="Req" type="date" required value="" onChange={() => {}} />
        <Field label="Opt" type="date" value="" onChange={() => {}} />
      </form>,
    )
    const req = screen.getByLabelText(/Req/) as HTMLInputElement
    const opt = screen.getByLabelText('Opt') as HTMLInputElement
    await userEvent.type(req, '   ')
    await userEvent.type(opt, '   ')
    expect(req.validity.customError).toBe(true)
    expect(opt.validity.valid).toBe(true)
  })

  it('emits an empty value for incomplete or impossible dates', async () => {
    render(<Harness initial="" />)
    const input = screen.getByLabelText('Start')
    await userEvent.type(input, '2026-02-30')
    expect(input).toHaveValue('2026-02-30')
    expect(screen.getByTestId('value')).toBeEmptyDOMElement()
  })

  it('keeps native date errors visible after a form clears its own error', async () => {
    render(
      <Field label="End" type="date" error="" value="" onChange={() => {}} />,
    )
    const input = screen.getByLabelText('End') as HTMLInputElement
    await userEvent.type(input, '2026-02-30')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(input.validationMessage)
    await userEvent.clear(input)
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(input).not.toHaveAttribute('aria-describedby')
  })

  it('keeps min/max ranges, blocks invalid text natively and uses a text keyboard', async () => {
    render(
      <form>
        <Field
          label="From"
          type="date"
          value="2026-11-10"
          onChange={() => {}}
        />
        <Field
          label="To"
          type="date"
          value="2026-11-01"
          min="2026-11-10"
          onChange={() => {}}
        />
        <Harness initial="" />
      </form>,
    )
    const to = screen.getByLabelText('To')
    expect(to).toBeInvalid()
    expect((to as HTMLInputElement).validity.customError).toBe(true)
    expect(screen.getByLabelText('From')).toBeValid()
    const start = screen.getByLabelText('Start') as HTMLInputElement
    expect(start).not.toHaveAttribute('inputmode', 'numeric')
    expect(start.validity.valid).toBe(true)
    await userEvent.type(start, '2026-02-30')
    expect(start.validity.customError).toBe(true)
    expect(start.form?.checkValidity()).toBe(false)
    await userEvent.clear(start)
    expect(start.validity.valid).toBe(true)
  })

  it('drops invalid drafts on external changes and remounts', async () => {
    function Resettable() {
      const [value, setValue] = useState('')
      const [key, setKey] = useState(0)
      return (
        <>
          <Field
            key={key}
            label="Start"
            type="date"
            value={value}
            onChange={setValue}
          />
          <button
            onClick={() => {
              setValue('')
              setKey(key + 1)
            }}
          >
            reset
          </button>
          <button onClick={() => setValue('2026-11-03')}>set</button>
          <button onClick={() => setValue('')}>clear</button>
        </>
      )
    }
    render(<Resettable />)
    const input = screen.getByLabelText('Start')
    await userEvent.type(input, '2026-02-30')
    await userEvent.click(screen.getByRole('button', { name: 'reset' }))
    expect(screen.getByLabelText('Start')).toHaveValue('')
    await userEvent.type(screen.getByLabelText('Start'), '2026-02-30')
    await userEvent.click(screen.getByRole('button', { name: 'set' }))
    expect(screen.getByLabelText('Start')).toHaveValue('2026-11-03')
    await userEvent.click(screen.getByRole('button', { name: 'clear' }))
    expect(screen.getByLabelText('Start')).toHaveValue('')
  })

  it('parses each supported format', () => {
    expect(parsePreferenceDate('10/26/2026', 'MM/dd/yyyy')).toBe('2026-10-26')
    expect(parsePreferenceDate('26/10/2026', 'dd/MM/yyyy')).toBe('2026-10-26')
    expect(parsePreferenceDate('2026-10-26', 'dd/MM/yyyy')).toBeNull()
  })
})

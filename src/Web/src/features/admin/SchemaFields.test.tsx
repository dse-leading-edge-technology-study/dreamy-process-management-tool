import { useForm } from 'react-hook-form'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AttributeValue, FieldDefinition } from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import { SchemaFields } from './SchemaFields'
import { fieldStrings, typedValues, type ValueForm } from './schema'
import * as messages from './messages'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
const field = (
  id: string,
  type: FieldDefinition['type'],
  extra: Partial<FieldDefinition> = {},
): FieldDefinition => ({
  id,
  names: { ja: id, en: id },
  type,
  required: false,
  editable: true,
  searchable: true,
  defaultValue: null,
  ...extra,
})
const fields = [
  field('amount', 'number', { required: true, precision: 2 }),
  field('enabled', 'boolean'),
  field('code', 'select', {
    options: [{ code: 'a', names: { ja: '種別 A', en: 'Type A' } }],
  }),
  field('condition', 'text'),
  field('date', 'date'),
  field('locked', 'text', { editable: false }),
  field('inactive', 'text', { active: false }),
]
function Harness({
  save,
}: {
  save: (values: Record<string, AttributeValue>) => void
}) {
  const form = useForm<ValueForm>({
    defaultValues: {
      values: fieldStrings({
        amount: null,
        enabled: false,
        code: null,
        condition: '',
        date: null,
        locked: 'fixed',
        inactive: 'hidden',
      }),
    },
  })
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        save(typedValues(fields, values.values)),
      )}
    >
      <SchemaFields fields={fields} control={form.control} />
      <button type="submit">Save</button>
    </form>
  )
}
it('validates API precision and required values while retaining inputs and typed false/unset values', async () => {
  await i18n.changeLanguage('en')
  const save = vi.fn()
  render(<Harness save={save} />)
  expect(screen.getByLabelText('locked')).toBeDisabled()
  expect(screen.queryByLabelText('inactive')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('This field is required')).toBeVisible()
  fireEvent.change(screen.getByLabelText(/amount/), {
    target: { value: '1.234' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText('The configured decimal precision is exceeded'),
  ).toBeVisible()
  expect(screen.getByLabelText(/amount/)).toHaveValue(1.234)
  fireEvent.change(screen.getByLabelText(/amount/), { target: { value: '0' } })
  fireEvent.change(screen.getByLabelText('code'), { target: { value: 'a' } })
  fireEvent.change(screen.getByLabelText('condition'), {
    target: { value: 'amount > threshold' },
  })
  fireEvent.change(screen.getByLabelText('date'), {
    target: { value: '2026-11-26' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 0,
        enabled: false,
        code: 'a',
        condition: 'amount > threshold',
        date: '2026-11-26',
      }),
    ),
  )
})

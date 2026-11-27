import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import {
  ApiError,
  ApiProvider,
  type FieldDefinition,
  type IntegrationDefinition,
  type WorkspaceApi,
} from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import { IntegrationEditor } from './IntegrationEditor'
import * as messages from './messages'
import * as adminMessages from '../admin/messages'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
registerNamespace(adminMessages.namespace, adminMessages)
const field = (
  id: string,
  type: FieldDefinition['type'] = 'text',
): FieldDefinition => ({
  id,
  names: { ja: id, en: id },
  type,
  required: false,
  editable: true,
  searchable: false,
  defaultValue: null,
})
const definition: IntegrationDefinition = {
  fields: [
    field('endpoint'),
    field('table'),
    field('path'),
    field('timeoutSeconds', 'number'),
    field('retryCount', 'number'),
  ],
  defaults: {
    method: 'rest',
    frequency: 'manual',
    mappingVersion: 1,
    timeoutSeconds: 30,
    retryCount: 3,
  },
  methods: [
    { code: 'rest', names: { ja: 'REST', en: 'REST' } },
    { code: 'database', names: { ja: 'DB', en: 'DB' } },
    { code: 'file', names: { ja: 'File', en: 'File' } },
  ],
  methodFields: { database: ['table'], file: ['path'] },
}
function mount(api: WorkspaceApi, onClose = vi.fn()) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter>
          <IntegrationEditor
            integration={null}
            definition={definition}
            onClose={onClose}
          />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

it('creates typed DB/file/REST configurations and mappings without sending the secret in the entity payload', async () => {
  await i18n.changeLanguage('en')
  let current: unknown
  const create = vi.fn(async (_resource: string, input: object) => {
    current = { ...input, id: 'new1', version: 1 }
    return current
  })
  const saveIntegrationSecret = vi.fn(async () => ({
    ...(current as object),
    hasSecret: true,
    version: 2,
  }))
  mount({
    create,
    saveIntegrationSecret,
    list: vi.fn(async () => ({ items: [], nextCursor: null })),
    getPreferences: vi.fn(async () => ({ timeZone: 'Asia/Tokyo' })),
  } as unknown as WorkspaceApi)
  fireEvent.change(screen.getByLabelText(/Common code/), {
    target: { value: 'new' },
  })
  fireEvent.change(screen.getByLabelText(/Japanese name/), {
    target: { value: '連携' },
  })
  fireEvent.change(screen.getByLabelText('English name'), {
    target: { value: 'Connection' },
  })
  fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'Orders' },
  })
  fireEvent.change(screen.getByLabelText(/Connection method/), {
    target: { value: 'database' },
  })
  fireEvent.change(screen.getByLabelText('table'), {
    target: { value: 'orders' },
  })
  fireEvent.change(screen.getByLabelText(/Connection method/), {
    target: { value: 'file' },
  })
  fireEvent.change(screen.getByLabelText('path'), {
    target: { value: 'orders.csv' },
  })
  fireEvent.change(screen.getByLabelText(/Connection method/), {
    target: { value: 'rest' },
  })
  fireEvent.change(screen.getByLabelText('endpoint'), {
    target: { value: 'https://example.invalid' },
  })
  fireEvent.change(screen.getByLabelText(/Frequency/), {
    target: { value: 'event' },
  })
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'active' },
  })
  fireEvent.change(screen.getByLabelText(/Mapping version/), {
    target: { value: '8' },
  })
  fireEvent.change(screen.getByLabelText('timeoutSeconds'), {
    target: { value: '0' },
  })
  fireEvent.change(screen.getByLabelText('retryCount'), {
    target: { value: '0' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }))
  fireEvent.change(screen.getByLabelText(/Source column/), {
    target: { value: 'qty' },
  })
  fireEvent.change(screen.getByLabelText(/Target attribute ID/), {
    target: { value: 'quantity' },
  })
  fireEvent.change(screen.getByLabelText('Type'), {
    target: { value: 'number' },
  })
  fireEvent.change(screen.getByLabelText('Default value'), {
    target: { value: '0' },
  })
  fireEvent.change(screen.getByLabelText('Transformation'), {
    target: { value: 'qty * 2' },
  })
  fireEvent.change(screen.getByLabelText('Reference master'), {
    target: { value: 'units' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }))
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Remove mapping' }).at(-1)!,
  )
  fireEvent.change(screen.getByLabelText('Change secret'), {
    target: { value: 'fresh-secret' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save definition' }))
  await waitFor(() =>
    expect(saveIntegrationSecret).toHaveBeenCalledWith(
      'new1',
      1,
      'fresh-secret',
    ),
  )
  expect(create.mock.calls[0][1]).toMatchObject({
    method: 'rest',
    frequency: 'event',
    mappingVersion: 8,
    timeoutSeconds: 0,
    retryCount: 0,
    configuration: { table: 'orders', path: 'orders.csv' },
    mappingColumns: [
      {
        source: 'qty',
        target: 'quantity',
        type: 'number',
        defaultValue: 0,
        expression: 'qty * 2',
      },
    ],
  })
  expect(create.mock.calls[0][1]).not.toHaveProperty('secret')
  expect(screen.getByLabelText('Change secret')).toHaveValue('')
})

it('retains unsaved configuration on version conflict and closes only after explicit discard', async () => {
  await i18n.changeLanguage('en')
  const onClose = vi.fn()
  mount(
    {
      create: vi.fn(async () => {
        throw new ApiError({
          status: 409,
          code: 'version-conflict',
          type: '',
          title: 'Conflict',
          correlationId: 'test',
        })
      }),
    } as unknown as WorkspaceApi,
    onClose,
  )
  fireEvent.change(screen.getByLabelText(/Common code/), {
    target: { value: 'new' },
  })
  fireEvent.change(screen.getByLabelText(/Japanese name/), {
    target: { value: '連携' },
  })
  fireEvent.change(screen.getByLabelText('endpoint'), {
    target: { value: 'https://example.invalid' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save definition' }))
  expect(await screen.findByText(/Your input is retained/)).toBeVisible()
  expect(screen.getByLabelText('endpoint')).toHaveValue(
    'https://example.invalid',
  )
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
  expect(
    await screen.findByRole('dialog', { name: 'Discard changes?' }),
  ).toBeVisible()
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  expect(onClose).toHaveBeenCalled()
})

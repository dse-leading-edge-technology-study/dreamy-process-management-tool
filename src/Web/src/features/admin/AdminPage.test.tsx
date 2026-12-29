import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import {
  ApiProvider,
  ApiError,
  type WorkspaceApi,
  type Master,
  type MasterCapabilities,
} from '../../shared/api'
import { defaultTerminology, i18n, registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import AdminPage from '../../pages/admin/AdminPage'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
const master: Master = {
  id: 'm1',
  version: 1,
  updatedAt: '2026-11-26T01:00:00Z',
  name: 'Formula',
  names: { ja: '式', en: 'Formula' },
  description: '',
  code: 'formula',
  kind: 'formula',
  status: 'published',
  values: { multiplier: 2 },
  holidays: [],
  workingWeekdays: [],
  unit: null,
  schema: [
    {
      id: 'multiplier',
      names: { ja: '係数', en: 'Multiplier' },
      type: 'number',
      required: true,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
  ],
}
function setup(
  conflict = false,
  fieldId = 'multiplier',
  kind: Master['kind'] = 'formula',
  trialValue: number | string | Record<string, number | string | null> = 4,
  capabilities?: MasterCapabilities,
  actorRole = 'admin',
  savedSchema?: {
    live: Master['schema']
    draft?: Master['schema']
    current: Master['schema']
  },
) {
  let current = structuredClone(master)
  current.kind = kind
  current.values = { [fieldId]: 2 }
  current.schema![0].id = fieldId
  if (savedSchema) {
    current.schema = savedSchema.live
    if (savedSchema.draft) current.draft = { schema: savedSchema.draft }
  }
  const update = vi.fn(
    async (_resource: string, _id: string, input: Partial<Master>) => {
      if (conflict)
        throw new ApiError({
          status: 409,
          code: 'version-conflict',
          title: 'Conflict',
          type: 'conflict',
          correlationId: 'test',
        })
      current = { ...current, ...input, version: current.version + 1 }
      return current
    },
  )
  const trialMaster = vi.fn(async () => ({
    id: 'trial1',
    masterId: 'm1',
    version: current.version,
    values: {},
    errors: {},
    results:
      typeof trialValue === 'object' ? trialValue : { actual: trialValue },
  }))
  const requestMasterPublication = vi.fn(async () => ({
    id: 'change1',
    status: 'pending',
  }))
  const saveTerminology = vi.fn(async (input: typeof defaultTerminology) => ({
    ...input,
    version: input.version + 1,
  }))
  const api = {
    getPreferences: vi.fn(async () => ({ locale: 'en', numberFormat: 'en' })),
    getTerminology: vi.fn(async () => defaultTerminology),
    saveTerminology,
    list: vi.fn(async () => ({
      items: [current],
      total: 1,
      nextCursor: null,
      calculatedAt: '',
    })),
    get: vi.fn(async () => current),
    update,
    trialMaster,
    requestMasterPublication,
    getMasterDefinitions: vi.fn(async () => [
      {
        kind,
        names: { ja: '生成式', en: 'Formula' },
        fields: savedSchema ? savedSchema.current : current.schema,
        defaults: {},
        capabilities,
      },
    ]),
    getSession: vi.fn(async () => ({
      authenticated: true,
      user: { id: 'admin', roles: [actorRole], projectIds: [] },
    })),
  } as unknown as WorkspaceApi
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { update, trialMaster, requestMasterPublication, saveTerminology }
}

describe('Admin publication and version handling', () => {
  it('right-aligns the version header and values in the master table', async () => {
    await i18n.changeLanguage('en')
    setup()

    expect(
      await screen.findByRole('columnheader', { name: 'Version' }),
    ).toHaveAttribute('data-kind', 'number')
    expect(
      screen.getByText('1', { selector: 'td' }).closest('td'),
    ).toHaveAttribute('data-kind', 'number')
  })

  it.each([false, true])(
    'hides obsolete attribute settings from saved live and draft schemas (draft: %s)',
    async (draft) => {
      await i18n.changeLanguage('en')
      const currentField = {
        ...master.schema![0],
        id: 'validFrom',
        names: { ja: '開始', en: 'Valid from' },
      }
      const oldField = {
        ...master.schema![0],
        id: 'digits',
        names: { ja: '桁数', en: 'Digits' },
      }
      const endField = {
        ...currentField,
        id: 'validTo',
        names: { ja: '終了', en: 'Valid to' },
      }
      setup(false, 'validFrom', 'attribute', 4, undefined, 'admin', {
        live: [currentField, oldField],
        draft: draft ? [currentField, oldField] : undefined,
        current: [currentField, endField],
      })
      fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
      expect(await screen.findByLabelText(/Valid from/)).toBeVisible()
      expect(screen.getByLabelText(/Valid to/)).toBeVisible()
      expect(screen.queryByLabelText('Digits')).not.toBeInTheDocument()
    },
  )
  it('opens terminology settings without placing the form below the table', async () => {
    await i18n.changeLanguage('en')
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Terminology' }))
    const dialog = await screen.findByRole('dialog', { name: 'Terminology' })
    expect(dialog).toBeVisible()
    expect(await screen.findByLabelText(/Name \(Japanese\)/)).toBeVisible()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('confirms discarding a changed term and retains it when editing continues', async () => {
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Terminology' }))
    const input = await screen.findByLabelText(/Name \(Japanese\)/)
    await user.clear(input)
    await user.type(input, 'Work')
    await user.keyboard('{Escape}')
    const confirmation = await screen.findByRole('dialog', {
      name: 'Discard changes?',
    })
    await user.click(
      within(confirmation).getByRole('button', { name: 'Keep editing' }),
    )
    expect(input).toHaveValue('Work')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Discard changes?' }),
      ).getByRole('button', { name: 'Discard' }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('prevents closing the terminology dialog while saving', async () => {
    await i18n.changeLanguage('en')
    const user = userEvent.setup()
    const { saveTerminology } = setup()
    let finish!: () => void
    saveTerminology.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          finish = () => resolve({ ...input, version: input.version + 1 })
        }),
    )
    await user.click(await screen.findByRole('button', { name: 'Terminology' }))
    const input = await screen.findByLabelText(/Name \(Japanese\)/)
    await user.clear(input)
    await user.type(input, 'Work')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled(),
    )
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Terminology' })).toBeVisible()
    expect(
      screen.queryByRole('dialog', { name: 'Discard changes?' }),
    ).not.toBeInTheDocument()
    finish()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('does not expose a category when metadata denies read permission', async () => {
    await i18n.changeLanguage('en')
    setup(false, 'multiplier', 'formula', 4, {
      canRead: false,
      canCreate: false,
      canEdit: false,
      canPublish: false,
    })
    expect(await screen.findByText(messages.en.unauthorized)).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Formula' }),
    ).not.toBeInTheDocument()
  })
  it('allows metadata-authorized readers but disables forbidden edit and publication controls', async () => {
    await i18n.changeLanguage('en')
    setup(
      false,
      'multiplier',
      'formula',
      4,
      { canRead: true, canCreate: false, canEdit: false, canPublish: false },
      'guest',
    )
    expect(await screen.findByRole('button', { name: 'Create' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Formula' }))
    expect(screen.getByLabelText(/Multiplier/)).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Request publication' }),
    ).toBeDisabled()
  })
  it('does not enable publication when metadata permits editing but forbids publishing', async () => {
    await i18n.changeLanguage('en')
    setup(false, 'multiplier', 'formula', 4, {
      canRead: true,
      canCreate: true,
      canEdit: true,
      canPublish: false,
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Run trial' }))
    await screen.findByText('No errors')
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    expect(
      screen.getByRole('button', { name: 'Request publication' }),
    ).toBeDisabled()
  })
  it.each([
    { value: 1234.5, label: '1,234.5' },
    { value: 'Confirmed', label: 'Confirmed' },
  ])(
    'formats numeric trial results without changing text results: $label',
    async ({ value, label }) => {
      await i18n.changeLanguage('en')
      setup(false, 'multiplier', 'formula', value)
      fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
      fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Run trial' }))
      const result = await screen.findByText(label, { selector: 'td' })
      const resultHeader = screen.getByRole('columnheader', {
        name: 'Trial result',
      })
      if (typeof value === 'number') {
        expect(resultHeader).toHaveAttribute('data-kind', 'number')
        expect(result.closest('td')).toHaveAttribute('data-kind', 'number')
      } else {
        expect(resultHeader).not.toHaveAttribute('data-kind')
      }
    },
  )
  it('right-aligns numeric trial results when optional comparisons are empty', async () => {
    await i18n.changeLanguage('en')
    setup(false, 'multiplier', 'formula', {
      actual: 1234.5,
      expected: null,
      difference: null,
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Run trial' }))

    const result = await screen.findByText('1,234.5', { selector: 'td' })
    expect(
      screen.getByRole('columnheader', { name: 'Trial result' }),
    ).toHaveAttribute('data-kind', 'number')
    expect(result.closest('td')).toHaveAttribute('data-kind', 'number')
  })
  it('shows only validation results when trying out attribute definitions', async () => {
    await i18n.changeLanguage('en')
    setup(false, 'multiplier', 'attribute', 4)
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
    const dialog = await screen.findByRole('dialog', { name: 'Trial' })
    expect(within(dialog).queryByLabelText('Trial input')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run trial' }))
    expect(await within(dialog).findByText('No errors')).toBeVisible()
    expect(within(dialog).queryByRole('table')).toBeNull()
    expect(within(dialog).queryByText('actual')).toBeNull()
  })
  it('persists calendar weekdays and holidays through the draft operation', async () => {
    await i18n.changeLanguage('en')
    const api = setup(false, 'multiplier', 'calendar')
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    const monday = await screen.findByLabelText('Monday')
    await waitFor(() => expect(monday).toBeEnabled())
    fireEvent.click(monday)
    fireEvent.click(screen.getByRole('button', { name: 'Set date range' }))
    const change = await screen.findByRole('dialog', {
      name: 'Working days, holidays and leave',
    })
    fireEvent.change(within(change).getByLabelText(/Start date/), {
      target: { value: '2026-11-27' },
    })
    fireEvent.change(within(change).getByLabelText('Holiday name'), {
      target: { value: 'Closure' },
    })
    fireEvent.click(within(change).getByRole('button', { name: 'Apply (1)' }))
    fireEvent.change(screen.getByLabelText('Japanese public holidays'), {
      target: { value: 'skip' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(api.update.mock.calls[0][2]).toMatchObject({
      holidays: ['2026-11-27'],
      calendarDetails: {
        importHolidays: false,
        holidayNames: { '2026-11-27': { ja: 'Closure', en: 'Closure' } },
      },
      workingWeekdays: [1],
      status: 'draft',
    })
  })
  it('round-trips arbitrary attribute IDs without treating dots as form paths', async () => {
    await i18n.changeLanguage('en')
    const api = setup(false, 'config.multiplier')
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.change(await screen.findByLabelText(/Multiplier/), {
      target: { value: '9' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(api.update.mock.calls[0][2].values).toEqual({
      'config.multiplier': 9,
    })
  })
  it('saves a draft and requests publication after a trial without publishing directly', async () => {
    await i18n.changeLanguage('en')
    const api = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.change(await screen.findByLabelText(/Multiplier/), {
      target: { value: '3' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(api.update.mock.calls[0][2]).toMatchObject({
      status: 'draft',
      values: { multiplier: 3 },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Run trial' }))
    await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Request publication' }))
    fireEvent.change(await screen.findByLabelText(/Request reason/), {
      target: { value: 'Reviewed' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }))
    await waitFor(() => expect(api.requestMasterPublication).toHaveBeenCalled())
    expect(
      api.update.mock.calls.every((call) => call[2].status !== 'published'),
    ).toBe(true)
  })

  it('retains edited values when a save conflicts', async () => {
    await i18n.changeLanguage('en')
    const api = setup(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.change(await screen.findByLabelText(/Multiplier/), {
      target: { value: '7' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(screen.getByLabelText(/Multiplier/)).toHaveValue(7)
    expect(await screen.findByText(/Your input is retained/)).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Check latest version' }),
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Edit against latest version',
      }),
    )
    expect(screen.getByLabelText(/Multiplier/)).toHaveValue(7)
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    expect(
      await screen.findByRole('dialog', { name: 'Discard changes?' }),
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText(/Multiplier/)).toHaveValue(7)
  })

  it('saves localized metadata and trial parameters while retaining malformed test input for correction', async () => {
    await i18n.changeLanguage('en')
    const api = setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Formula' }))
    fireEvent.change(
      screen.getByLabelText(/Common code/, {
        selector: 'input, select, textarea',
      }),
      {
        target: { value: 'new-code' },
      },
    )
    fireEvent.change(screen.getByLabelText(/Japanese name/), {
      target: { value: '計算式' },
    })
    fireEvent.change(screen.getByLabelText('English name'), {
      target: { value: 'Calculation' },
    })
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Effort' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(api.update.mock.calls[0][2]).toMatchObject({
      code: 'new-code',
      names: { ja: '計算式', en: 'Calculation' },
      description: 'Effort',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
    fireEvent.change(screen.getByLabelText('Trial input'), {
      target: { value: '{' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Run trial' }))
    await waitFor(() =>
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0),
    )
    expect(screen.getByLabelText('Trial input')).toHaveValue('{')
    fireEvent.change(screen.getByLabelText('Trial input'), {
      target: { value: '{"baseEffort":10}' },
    })
    fireEvent.change(screen.getByLabelText('Expected result'), {
      target: { value: '20' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Run trial' }))
    await waitFor(() =>
      expect(api.trialMaster).toHaveBeenCalledWith(
        'm1',
        2,
        expect.objectContaining({ baseEffort: 10, expectedEffort: 20 }),
      ),
    )
  })
})

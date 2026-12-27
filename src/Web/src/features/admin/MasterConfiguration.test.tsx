import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ApiProvider,
  ApiError,
  type Master,
  type MasterDefinition,
  type Resource,
  type WorkspaceApi,
  type FieldDefinition,
} from '../../shared/api'
import { i18n } from '../../shared/i18n'
import { MasterEditor } from './MasterEditor'
afterEach(cleanup)
interface SetupBehavior {
  failUpdate?: boolean
  trialInvalid?: boolean
  trialConflict?: boolean
  publicationConflict?: boolean
  latestGet?: () => Promise<Master>
  resourceReferences?: { masters: Master[]; resources: Resource[] }
}
const field = (
  id: string,
  type: FieldDefinition['type'] = 'text',
): FieldDefinition => ({
  id,
  type,
  names: { ja: id, en: id },
  required: false,
  editable: true,
  searchable: false,
  defaultValue: null,
})
function setup(
  kind: Master['kind'],
  options: Partial<MasterDefinition> = {},
  initial: Partial<Master> = {},
  behavior: SetupBehavior = {},
) {
  const {
    failUpdate = false,
    trialInvalid = false,
    trialConflict = false,
    publicationConflict = false,
    latestGet,
    resourceReferences,
  } = behavior
  const master: Master = {
    id: 'master1',
    name: 'Configuration',
    names: { ja: '設定', en: 'Configuration' },
    description: '',
    code: kind,
    version: 1,
    updatedAt: '2026-11-26T01:00:00Z',
    kind,
    status: 'published',
    values: {},
    holidays: [],
    workingWeekdays: [],
    unit: null,
    ...initial,
  }
  const target: Master = {
    ...master,
    id: 'target1',
    kind: 'template',
    names: { ja: '子', en: 'Child template' },
    inputDefinitions: [field('output')],
  }
  const update = vi.fn(
    async (_kind: string, _id: string, input: Partial<Master>) => {
      if (failUpdate)
        throw new ApiError({
          status: 422,
          code: 'master-cycle',
          title: 'Cycle',
          type: 'validation',
          correlationId: 'relation-error',
        })
      return { ...master, ...input, version: 2 }
    },
  )
  const trialMaster = vi.fn(async () => {
    if (trialConflict)
      throw new ApiError({
        status: 409,
        code: 'master-conflict',
        title: 'Version conflict',
        type: 'validation',
        correlationId: 'trial-conflict',
      })
    return {
      id: 'trial1',
      values: master.draftValues ?? master.values,
      errors: trialInvalid ? { field: ['Fix this value'] } : {},
      results: {},
    }
  })
  const requestMasterPublication = vi.fn(async () => {
    if (publicationConflict)
      throw new ApiError({
        status: 409,
        code: 'master-conflict',
        title: 'Version conflict',
        type: 'validation',
        correlationId: 'publish-conflict',
      })
    throw new Error('publication request failed')
  })
  const get = vi.fn(async () => latestGet?.() ?? master)
  const list = vi.fn(async (resource: string) => {
    return {
      items:
        resource === 'resources'
          ? (resourceReferences?.resources ?? [
              {
                id: 'resource1',
                name: 'Assembly',
                names: { ja: '組立', en: 'Assembly' },
              },
            ])
          : resource === 'projects'
            ? [{ id: 'project1', names: { ja: '案件', en: 'Project' } }]
            : kind === 'resource'
              ? (resourceReferences?.masters ?? [])
              : [target],
      nextCursor: null,
      total: 1,
      calculatedAt: '',
    }
  })
  const api = {
    update,
    list,
    trialMaster,
    requestMasterPublication,
    get,
    getPreferences: vi.fn(async () => ({ locale: 'en', numberFormat: 'en' })),
  } as unknown as WorkspaceApi
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter>
          <MasterEditor
            master={master}
            definition={{
              kind,
              names: { ja: '設定', en: 'Configuration' },
              defaults: {},
              fields: [],
              ...options,
            }}
            onClose={vi.fn()}
          />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { update, list, trialMaster, requestMasterPublication, get, master }
}
it.each([
  ['project', 'status'],
  ['process', 'name'],
] as const)(
  'explains why a %s standard ID cannot be saved',
  async (target, id) => {
    await i18n.changeLanguage('en')
    const api = setup(
      'attribute',
      {},
      {
        definitions: [{ ...field(id), target }],
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    const dialog = screen.getByRole('dialog')
    const footer = dialog.querySelector('footer')
    expect(footer).not.toBeNull()
    const alert = await within(footer!).findByRole('alert')
    expect(alert).toBeVisible()
    expect(alert).toHaveTextContent(new RegExp(`ID: ${id}`, 'i'))
    const attributeId = screen.getByLabelText(/Attribute ID/)
    expect(attributeId).toHaveAttribute('aria-invalid', 'true')
    expect(
      document.getElementById(attributeId.getAttribute('aria-describedby')!),
    ).toHaveTextContent(new RegExp(`ID: ${id}`, 'i'))
    expect(
      document.getElementById(attributeId.getAttribute('aria-describedby')!),
    ).toHaveTextContent(/standard field.*cannot be used/i)
    expect(api.update).not.toHaveBeenCalled()
  },
)
it.each([null, 0, 8])(
  'explains missing capacity without blocking a resource trial (draft %s)',
  async (capacity) => {
    await i18n.changeLanguage('en')
    setup(
      'resource',
      {},
      { values: { capacity: 4 }, draftValues: { capacity } },
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Trial' }))
    const trial = within(screen.getByRole('dialog', { name: 'Trial' }))
    await user.click(trial.getByRole('button', { name: 'Run trial' }))
    const result = await trial.findByRole('status')
    if (capacity === null) {
      expect(result).toHaveTextContent('Capacity is not set')
      expect(result).toHaveTextContent('Close the trial')
    } else {
      expect(result).not.toHaveTextContent('Capacity is not set')
    }
    await user.keyboard('{Escape}')
    expect(
      screen.getByRole('button', { name: 'Request publication' }),
    ).toBeEnabled()
  },
)

it('limits resource parent options to shared and same-project resources', async () => {
  await i18n.changeLanguage('en')
  const runtimeResource = (id: string, projectId: string | null): Resource => ({
    id,
    name: id,
    names: { ja: id, en: id },
    description: '',
    code: id,
    version: 1,
    updatedAt: '2026-11-26T01:00:00Z',
    projectId,
    parentId: null,
    kind: 'group',
    unit: 'h',
    capacity: 8,
    calendarId: 'calendar-standard',
  })
  const parentMaster = (id: string, name: string): Master => ({
    id,
    name,
    names: { ja: name, en: name },
    description: '',
    code: id,
    version: 1,
    updatedAt: '2026-11-26T01:00:00Z',
    kind: 'resource',
    status: 'published',
    values: { parentId: null, resourceType: 'group' },
    holidays: [],
    workingWeekdays: [],
    unit: 'h',
  })
  setup(
    'resource',
    {
      fields: [
        {
          ...field('parentId'),
          names: { ja: '親資源', en: 'Parent resource' },
        },
      ],
    },
    {
      id: 'child',
      values: { parentId: null, resourceType: 'group' },
    },
    {
      resourceReferences: {
        resources: [
          runtimeResource('child', 'project1'),
          runtimeResource('shared-parent', null),
          runtimeResource('same-project-parent', 'project1'),
          runtimeResource('other-project-parent', 'project2'),
        ],
        masters: [
          parentMaster('child', 'Child'),
          parentMaster('shared-parent', 'Shared parent'),
          parentMaster('same-project-parent', 'Same project parent'),
          parentMaster('other-project-parent', 'Other project parent'),
        ],
      },
    },
  )
  await userEvent.click(
    await screen.findByRole('combobox', { name: 'Parent resource' }),
  )
  expect(
    await screen.findByRole('option', { name: 'Shared parent' }),
  ).toBeVisible()
  const options = within(screen.getByRole('listbox'))
  expect(
    options.getByRole('option', { name: 'Same project parent' }),
  ).toBeVisible()
  expect(
    options.queryByRole('option', { name: 'Other project parent' }),
  ).not.toBeInTheDocument()
  expect(
    options.queryByRole('option', { name: 'Child' }),
  ).not.toBeInTheDocument()
})
it('keeps project parents available when editing an unpublished resource draft', async () => {
  await i18n.changeLanguage('en')
  const runtimeResource: Resource = {
    id: 'project-parent',
    name: 'Project parent',
    names: { ja: '案件親', en: 'Project parent' },
    description: '',
    code: 'project-parent',
    version: 1,
    updatedAt: '2026-11-26T01:00:00Z',
    projectId: 'project1',
    parentId: null,
    kind: 'group',
    unit: 'h',
    capacity: 8,
    calendarId: 'calendar-standard',
  }
  const parentMaster: Master = {
    id: runtimeResource.id,
    name: runtimeResource.name,
    names: runtimeResource.names,
    description: '',
    code: runtimeResource.id,
    version: 1,
    updatedAt: runtimeResource.updatedAt,
    kind: 'resource',
    status: 'published',
    values: { parentId: null, resourceType: 'group' },
    holidays: [],
    workingWeekdays: [],
    unit: 'h',
  }
  setup(
    'resource',
    { fields: [field('parentId')] },
    { id: 'unpublished-child', status: 'draft' },
    {
      resourceReferences: {
        masters: [parentMaster],
        resources: [runtimeResource],
      },
    },
  )

  await userEvent.click(
    await screen.findByRole('combobox', { name: 'parentId' }),
  )
  const option = await screen.findByRole('option', { name: 'Project parent' })
  expect(option).toBeInTheDocument()
})
it('does not persist dynamic parent options in a resource schema', async () => {
  await i18n.changeLanguage('en')
  const runtimeResource: Resource = {
    id: 'shared-parent',
    name: 'Shared parent',
    names: { ja: '共有親', en: 'Shared parent' },
    description: '',
    code: 'shared-parent',
    version: 1,
    updatedAt: '2026-11-26T01:00:00Z',
    projectId: null,
    parentId: null,
    kind: 'group',
    unit: 'h',
    capacity: 8,
    calendarId: 'calendar-standard',
  }
  const parentMaster: Master = {
    id: runtimeResource.id,
    name: runtimeResource.name,
    names: runtimeResource.names,
    description: '',
    code: runtimeResource.id,
    version: 1,
    updatedAt: runtimeResource.updatedAt,
    kind: 'resource',
    status: 'published',
    values: { parentId: null, resourceType: 'group' },
    holidays: [],
    workingWeekdays: [],
    unit: 'h',
  }
  const api = setup(
    'resource',
    { fields: [field('parentId')] },
    { status: 'draft', values: { parentId: null } },
    {
      resourceReferences: {
        masters: [parentMaster],
        resources: [runtimeResource],
      },
    },
  )
  const input = await screen.findByRole('combobox', { name: 'parentId' })
  await userEvent.type(input, 'shared')
  await userEvent.click(
    await screen.findByRole('option', { name: 'Shared parent' }),
  )
  expect(input).toHaveValue('Shared parent')
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))

  await waitFor(() => expect(api.update).toHaveBeenCalled())
  expect(api.update.mock.calls[0][2].values?.parentId).toBe('shared-parent')
  const savedSchema = api.update.mock.calls[0][2].schema
  expect(
    savedSchema?.find((item) => item.id === 'parentId'),
  ).not.toHaveProperty('options')
})
it.each([
  {
    name: 'required attribute fields',
    initial: {
      definitions: [
        { ...field(''), names: { ja: '', en: '' }, required: true },
      ],
    },
  },
  {
    name: 'locked published attribute targets',
    initial: {
      definitions: [{ ...field('stable'), target: 'process' as const }],
      draft: {
        definitions: [{ ...field('stable'), target: 'project' as const }],
      },
    },
  },
])(
  'shows %s validation errors in the fixed dialog footer',
  async ({ initial }) => {
    await i18n.changeLanguage('en')
    setup('attribute', {}, initial)
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    const dialog = screen.getByRole('dialog')
    const footer = dialog.querySelector('footer')
    expect(footer).not.toBeNull()
    const errorRegion = await within(footer!).findByRole('region')
    expect(await within(errorRegion).findByRole('alert')).toBeVisible()
    expect(errorRegion).toHaveAttribute('tabindex', '0')
    expect(errorRegion).not.toContainElement(
      within(footer!).getByRole('button', { name: 'Save draft' }),
    )
  },
)
it('shows publication request failures in the fixed request dialog footer', async () => {
  await i18n.changeLanguage('en')
  const api = setup('attribute')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Trial' })).toBeEnabled(),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  const trialDialog = screen.getByRole('dialog', { name: 'Trial' })
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Run trial' }),
  )
  await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())
  expect(within(trialDialog).getByRole('status')).toHaveTextContent('No errors')
  fireEvent.click(
    within(trialDialog).getAllByRole('button', { name: 'Close' }).at(-1)!,
  )

  const requestButton = screen.getByRole('button', {
    name: 'Request publication',
  })
  await waitFor(() => expect(requestButton).toBeEnabled())
  fireEvent.click(requestButton)
  const requestDialog = screen.getByRole('dialog', {
    name: 'Request publication',
  })
  fireEvent.change(within(requestDialog).getByLabelText(/Request reason/), {
    target: { value: 'Reviewed' },
  })
  fireEvent.click(
    within(requestDialog).getByRole('button', { name: 'Submit request' }),
  )

  await waitFor(() => expect(api.requestMasterPublication).toHaveBeenCalled())
  const footer = requestDialog.querySelector('footer')
  expect(footer).not.toBeNull()
  expect(await within(footer!).findByRole('alert')).toHaveTextContent(
    'publication request failed',
  )
})
it('shows trial validation errors in the fixed footer', async () => {
  await i18n.changeLanguage('en')
  const api = setup('attribute', {}, {}, { trialInvalid: true })
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Trial' })).toBeEnabled(),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  const trialDialog = screen.getByRole('dialog', { name: 'Trial' })
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Run trial' }),
  )
  await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())

  const footer = trialDialog.querySelector('footer')
  expect(footer).not.toBeNull()
  expect(await within(footer!).findByRole('alert')).toHaveTextContent(
    'Fix this value',
  )
})
it('reveals parent conflict resolution after loading the latest version from the request dialog', async () => {
  await i18n.changeLanguage('en')
  const api = setup('attribute', {}, {}, { publicationConflict: true })
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Trial' })).toBeEnabled(),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  const trialDialog = screen.getByRole('dialog', { name: 'Trial' })
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Run trial' }),
  )
  await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())
  fireEvent.click(
    within(trialDialog).getAllByRole('button', { name: 'Close' }).at(-1)!,
  )

  const requestButton = screen.getByRole('button', {
    name: 'Request publication',
  })
  await waitFor(() => expect(requestButton).toBeEnabled())
  fireEvent.click(requestButton)
  const requestDialog = screen.getByRole('dialog', {
    name: 'Request publication',
  })
  fireEvent.change(within(requestDialog).getByLabelText(/Request reason/), {
    target: { value: 'Reviewed' },
  })
  fireEvent.click(
    within(requestDialog).getByRole('button', { name: 'Submit request' }),
  )
  await waitFor(() => expect(api.requestMasterPublication).toHaveBeenCalled())

  fireEvent.click(
    within(requestDialog).getByRole('button', { name: 'Check latest version' }),
  )
  await waitFor(() => expect(api.get).toHaveBeenCalled())
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Request publication' }),
    ).not.toBeInTheDocument(),
  )
  expect(
    screen.getByRole('button', { name: 'Edit against latest version' }),
  ).toBeVisible()
})
it('reveals parent conflict resolution after loading the latest version from the trial dialog', async () => {
  await i18n.changeLanguage('en')
  const api = setup('attribute', {}, {}, { trialConflict: true })
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Trial' })).toBeEnabled(),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  const trialDialog = screen.getByRole('dialog', { name: 'Trial' })
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Run trial' }),
  )
  await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())

  const footer = trialDialog.querySelector('footer')
  expect(footer).not.toBeNull()
  await within(footer!).findByRole('alert')
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Check latest version' }),
  )
  await waitFor(() => expect(api.get).toHaveBeenCalled())
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Trial' }),
    ).not.toBeInTheDocument(),
  )
  expect(
    screen.getByRole('button', { name: 'Edit against latest version' }),
  ).toBeVisible()
})
it('does not close a trial dialog opened while an older latest-version request is pending', async () => {
  await i18n.changeLanguage('en')
  let resolveLatest!: (value: Master) => void
  const latestPromise = new Promise<Master>((resolve) => {
    resolveLatest = resolve
  })
  const api = setup(
    'attribute',
    {},
    {},
    { publicationConflict: true, latestGet: () => latestPromise },
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Trial' })).toBeEnabled(),
  )

  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  const trialDialog = screen.getByRole('dialog', { name: 'Trial' })
  fireEvent.click(
    within(trialDialog).getByRole('button', { name: 'Run trial' }),
  )
  await waitFor(() => expect(api.trialMaster).toHaveBeenCalled())
  fireEvent.click(
    within(trialDialog).getAllByRole('button', { name: 'Close' }).at(-1)!,
  )

  const requestButton = screen.getByRole('button', {
    name: 'Request publication',
  })
  await waitFor(() => expect(requestButton).toBeEnabled())
  fireEvent.click(requestButton)
  const requestDialog = screen.getByRole('dialog', {
    name: 'Request publication',
  })
  fireEvent.change(within(requestDialog).getByLabelText(/Request reason/), {
    target: { value: 'Reviewed' },
  })
  fireEvent.click(
    within(requestDialog).getByRole('button', { name: 'Submit request' }),
  )
  await waitFor(() => expect(api.requestMasterPublication).toHaveBeenCalled())
  fireEvent.click(
    within(requestDialog).getByRole('button', { name: 'Check latest version' }),
  )
  await waitFor(() => expect(api.get).toHaveBeenCalled())
  fireEvent.click(within(requestDialog).getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Trial' }))
  expect(screen.getByRole('dialog', { name: 'Trial' })).toBeVisible()

  await act(async () => {
    resolveLatest(api.master)
    await latestPromise
  })
  expect(screen.getByRole('dialog', { name: 'Trial' })).toBeVisible()
})
it('saves typed child mappings and preserves the complete relationship draft when server validation rejects a cycle', async () => {
  await i18n.changeLanguage('en')
  const api = setup(
    'template',
    {},
    { inputDefinitions: [field('input')] },
    { failUpdate: true },
  )
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Add child relationship' }),
    ).toBeEnabled(),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Add child relationship' }),
  )
  fireEvent.change(screen.getByLabelText(/Child template 1/), {
    target: { value: 'target1' },
  })
  fireEvent.change(screen.getByLabelText('Source field 1'), {
    target: { value: 'input' },
  })
  fireEvent.change(screen.getByLabelText('Target field 1'), {
    target: { value: 'output' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(api.update).toHaveBeenCalled())
  expect(api.update.mock.calls[0][2].children?.[0]).toMatchObject({
    templateId: 'target1',
    sourceField: 'input',
    targetField: 'output',
  })
  expect(await screen.findByText(/relation-error/)).toBeVisible()
  expect(screen.getByLabelText(/Child template 1/)).toHaveValue('target1')
  expect(screen.getByLabelText('Target field 1')).toHaveValue('output')
})
it('persists resource inclusion and concurrent memberships rather than opaque text', async () => {
  await i18n.changeLanguage('en')
  const api = setup('resource', { users: [{ id: 'user1', name: 'Worker' }] })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Add resource relationship' }),
    ).toBeEnabled(),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Add resource relationship' }),
  )
  fireEvent.change(screen.getByLabelText(/Resource 1/), {
    target: { value: 'resource1' },
  })
  fireEvent.change(screen.getByLabelText('Membership type 1'), {
    target: { value: 'concurrent' },
  })
  fireEvent.change(screen.getByLabelText('Member user 1'), {
    target: { value: 'user1' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(api.update).toHaveBeenCalled())
  expect(api.update.mock.calls[0][2].resourceRelations?.[0]).toMatchObject({
    kind: 'concurrent',
    targetResourceId: 'resource1',
    userId: 'user1',
  })
})
it('persists configured actual-release exception approval requirements and scope', async () => {
  await i18n.changeLanguage('en')
  const api = setup('approval', {
    exceptionDefaults: {
      operation: 'actual-release',
      enabled: false,
      approvalRequired: true,
      reasonRequired: true,
    },
  })
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Add configured exception' }),
    ).toBeEnabled(),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Add configured exception' }),
  )
  fireEvent.change(screen.getByLabelText(/Exception code 1/), {
    target: { value: 'reviewed' },
  })
  fireEvent.change(screen.getByLabelText(/Japanese exception name 1/), {
    target: { value: '確認済み' },
  })
  fireEvent.click(screen.getByLabelText('Enabled 1'))
  fireEvent.click(screen.getByLabelText('Project'))
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(api.update).toHaveBeenCalled())
  expect(api.update.mock.calls[0][2].exceptions?.[0]).toMatchObject({
    code: 'reviewed',
    enabled: true,
    operation: 'actual-release',
    approvalRequired: true,
    projectIds: ['project1'],
  })
})
it.each(['project', 'process', 'order'])(
  'persists configured %s version unit and draft-sharing flag',
  async (unit) => {
    await i18n.changeLanguage('en')
    const api = setup('version-policy', {
      fields: [
        {
          ...field('unit', 'select'),
          options: ['project', 'process', 'order'].map((code) => ({
            code,
            names: { ja: code, en: code },
          })),
        },
        field('shareDraft', 'boolean'),
      ],
    })
    fireEvent.change(screen.getByLabelText('unit'), { target: { value: unit } })
    fireEvent.change(screen.getByLabelText('shareDraft'), {
      target: { value: 'true' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.update).toHaveBeenCalled())
    expect(api.update.mock.calls[0][2].values).toMatchObject({
      unit,
      shareDraft: true,
    })
  },
)
it('renders all seven API-defined basic roles and their initial permissions', async () => {
  await i18n.changeLanguage('en')
  const codes = [
    'viewer',
    'contributor',
    'planner',
    'department-manager',
    'master-manager',
    'version-manager',
    'system-admin',
  ] as const
  const api = setup('role', {
    fields: [field('roleCode'), field('canEdit', 'boolean')],
    basicRoles: codes.map((code) => ({
      code,
      names: { ja: code, en: code },
      initialPermissions: [`${code}-permission`],
    })),
  })
  expect(
    within(screen.getByLabelText('roleCode')).getAllByRole('option'),
  ).toHaveLength(8)
  for (const code of codes)
    expect(screen.getByText(`${code}-permission`)).toBeVisible()
  fireEvent.change(screen.getByLabelText('roleCode'), {
    target: { value: 'planner' },
  })
  fireEvent.change(screen.getByLabelText('canEdit'), {
    target: { value: 'true' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(api.update).toHaveBeenCalled())
  expect(api.update.mock.calls[0][2].values).toMatchObject({
    roleCode: 'planner',
    canEdit: true,
  })
})
it('offers manual entry when an existing progress policy has an older saved schema', async () => {
  await i18n.changeLanguage('en')
  const api = setup(
    'progress-policy',
    {
      defaults: { projectProgress: 'processes' },
      fields: [
        {
          ...field('projectProgress', 'select'),
          includeInSavedSchema: true,
          options: ['processes', 'manual'].map((code) => ({
            code,
            names: { ja: code, en: code },
          })),
        },
      ],
    },
    { schema: [field('previous')] },
  )
  const setting = screen.getByLabelText('projectProgress')
  expect(setting).toHaveValue('processes')
  fireEvent.change(setting, { target: { value: 'manual' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(api.update).toHaveBeenCalledOnce())
  expect(api.update.mock.calls[0][2].values?.projectProgress).toBe('manual')
})

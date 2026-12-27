import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiProvider } from '../../shared/api'
import type { FieldDefinition, Process } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processDetail } from '../../pages/process-detail/messages'
import { processes } from '../../pages/processes/messages'
import { ProcessEditor } from './ProcessEditor'
import { publishTestAttributes } from './process.test.fixture'

let api: ReturnType<typeof createStubApi>, process: Process
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  process = await api.get('processes', 'process-1-3')
  registerNamespace('processDetail', processDetail)
  registerNamespace('processes', processes)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
function setup(onClose = vi.fn()) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <ProcessEditor
          projectId={process.projectId}
          process={process}
          onClose={onClose}
          onSaved={vi.fn()}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return onClose
}
describe('process editing dialog', () => {
  it('does not modify canonical entity or version when saving only a date proposal', async () => {
    setup()
    const start = await screen.findByLabelText('Planned start')
    await userEvent.clear(start)
    await userEvent.type(start, '2026-11-11')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('dialog', { name: 'Change preview & request' })
    const canonical = await api.get('processes', process.id)
    expect(canonical.version).toBe(process.version)
    expect(canonical.startDate).toBe(process.startDate)
  })
  it('does not save an unparsable date as an empty value', async () => {
    setup()
    const start = await screen.findByLabelText('Planned start')
    await userEvent.clear(start)
    await userEvent.type(start, '2026-02-30')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Enter a valid date/,
    )
    expect(
      screen.queryByRole('dialog', { name: 'Change preview & request' }),
    ).toBeNull()
    const canonical = await api.get('processes', process.id)
    expect(canonical.version).toBe(process.version)
    expect(canonical.startDate).toBe(process.startDate)
  })
  it('does not save an unparsable optional attribute date as null', async () => {
    await publishTestAttributes(api)
    setup()
    const date = await screen.findByLabelText('Inspection date')
    await userEvent.type(date, '2026-02-30')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Enter a valid date/,
    )
    expect(
      screen.queryByRole('dialog', { name: 'Change preview & request' }),
    ).toBeNull()
    expect((await api.get('processes', process.id)).version).toBe(
      process.version,
    )
  })
  it('validates required name and reversed dates without saving', async () => {
    setup()
    await screen.findByLabelText(/Process name/)
    await userEvent.clear(screen.getByLabelText(/Process name/))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a value')).toBeVisible()
    expect(screen.getByLabelText(/Process name/)).toHaveFocus()
    expect((await api.get('processes', process.id)).name).toBe(process.name)
  })
  it('focuses the missing process type on each submit and keeps the draft', async () => {
    process = { ...process, typeCode: undefined }
    setup()
    const input = await screen.findByLabelText('Description')
    await userEvent.type(input, 'Preserve my draft')
    const type = screen.getByRole('button', { name: /Process type/ })
    for (let i = 0; i < 2; i++) {
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(type).toHaveFocus())
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Process type — Enter a value',
      )
      expect(input).toHaveValue(process.description + 'Preserve my draft')
      expect((await api.get('processes', process.id)).version).toBe(
        process.version,
      )
    }
    await userEvent.keyboard('{Enter}')
    await userEvent.click((await screen.findAllByRole('option'))[0])
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () =>
      expect((await api.get('processes', process.id)).description).toBe(
        process.description + 'Preserve my draft',
      ),
    )
  })
  it('confirms dirty Esc and retains values when continuing', async () => {
    const onClose = setup()
    await screen.findByLabelText(/Process name/)
    await userEvent.clear(screen.getByLabelText(/Process name/))
    await userEvent.type(screen.getByLabelText(/Process name/), 'Local draft')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(
      await screen.findByRole('button', { name: 'Keep editing' }),
    )
    expect(screen.getByLabelText(/Process name/)).toHaveValue('Local draft')
    expect(onClose).not.toHaveBeenCalled()
  })
  it('keeps local input on stale-version failure and offers reload', async () => {
    setup()
    await screen.findByLabelText(/Process name/)
    await api.update('processes', process.id, {
      version: process.version,
      name: 'Concurrent change',
    })
    await userEvent.clear(screen.getByLabelText(/Process name/))
    await userEvent.type(screen.getByLabelText(/Process name/), 'Local draft')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Reload current values' }),
      ).toBeVisible(),
    )
    expect(screen.getByLabelText(/Process name/)).toHaveValue('Local draft')
  })
  it('prefills a new process with the project attribute values copied on creation', async () => {
    const master = (await api.list('masters', { limit: 1000 })).items.find(
      (item) => item.kind === 'attribute',
    )!
    const definition = (
      target: FieldDefinition['target'],
    ): FieldDefinition => ({
      id: 'model',
      names: { ja: '型式', en: 'Model' },
      type: 'text',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
      target,
    })
    const draft = await api.update('masters', master.id, {
      version: master.version,
      definitions: [
        ...(master.definitions ?? []),
        definition('project'),
        definition('process'),
      ],
    })
    const trial = await api.trialMaster(draft.id, draft.version, {})
    const change = await api.requestMasterPublication({
      masterId: draft.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Project attributes',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'OK',
    })
    const project = await api.get('projects', process.projectId)
    await api.update('projects', project.id, {
      version: project.version,
      attributes: { ...project.attributes, model: 'M-1' },
    })
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <ProcessEditor
            projectId={process.projectId}
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        </ApiProvider>
      </QueryClientProvider>,
    )
    await waitFor(() =>
      expect(screen.getByLabelText('Model')).toHaveValue('M-1'),
    )
  })
})

it('identifies the other process on the code input and preserves the draft', async () => {
  setup()
  const code = await screen.findByLabelText('Process code')
  const other = await api.get('processes', 'process-1-4')
  await userEvent.clear(code)
  await userEvent.type(code, ' ' + other.code + ' ')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(code).toHaveAttribute('aria-invalid', 'true'))
  expect(code).toHaveAccessibleDescription(expect.stringContaining(other.name))
  expect((await api.get('processes', process.id)).code).toBe(process.code)
})
it('shows the completed progress and asks for actual completion on a fixed process', async () => {
  process = await api.get('processes', 'process-1-2')
  setup()
  await userEvent.click(await screen.findByRole('button', { name: /Status$/ }))
  await userEvent.click(
    await screen.findByRole('option', { name: 'Completed' }),
  )
  expect(screen.getByLabelText('Progress (%)')).toHaveValue(100)
  expect(screen.getByLabelText('Planned start')).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(
    await screen.findByText(
      'Enter an actual end date to complete this process.',
    ),
  ).toBeVisible()
  const actual = screen.getByLabelText(/Actual end/, { selector: 'input' })
  expect(actual).toBeEnabled()
  await userEvent.type(actual, '2099-01-10')
  expect(
    await screen.findByText(/An actual date is in the future/),
  ).toBeVisible()
})

it('shows duplicate, progress and missing date warnings without overwriting manual entries', async () => {
  const meta = await api.getProcessMetadata(process.projectId)
  vi.spyOn(api, 'getProcessMetadata').mockResolvedValue({
    ...meta,
    entryPolicy: {
      blankCode: 'allow-blank',
      duplicateCode: 'warn-duplicate',
      progressSync: 'warn-status',
      completionDate: 'recommend-end',
    },
  })
  setup()
  const code = await screen.findByLabelText('Process code')
  const other = await api.get('processes', 'process-1-4')
  await userEvent.clear(code)
  await userEvent.type(code, other.code)
  expect(await screen.findByText(/also uses this process code/)).toBeVisible()
  await userEvent.click(await screen.findByRole('button', { name: /Status$/ }))
  await userEvent.click(
    await screen.findByRole('option', { name: 'Completed' }),
  )
  expect(screen.getByLabelText('Progress (%)')).toHaveValue(0)
  expect(
    await screen.findByText(/status and progress do not agree/),
  ).toBeVisible()
  expect(await screen.findByText(/without an actual end date/)).toBeVisible()
})

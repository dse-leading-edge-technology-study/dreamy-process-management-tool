import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  render,
  screen,
  cleanup,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import * as approvalMessages from '../approvals/messages'
import VersionsPage from './VersionsPage'
import * as documents from '../../features/documents/exports'
import { formatPreferenceDateTime } from '../../shared/lib/dateOnly'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace(messages.namespace, messages)
  registerNamespace(approvalMessages.namespace, approvalMessages)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
it.each(['ja', 'en'] as const)(
  'shows the appropriate version name in the list, comparison choices and details in %s',
  async (locale) => {
    await i18n.changeLanguage(locale)
    const original = (await api.list('versions', { projectId: 'project-1' }))
      .items[0]
    const version = {
      ...original,
      name: 'Existing English name',
      names: { ja: '日本語の版名', en: 'Different English name' },
    }
    const list = api.list.bind(api)
    const get = api.get.bind(api)
    vi.spyOn(api, 'list').mockImplementation(async (resource, query) => {
      const result = await list(resource, query)
      return resource === 'versions'
        ? { ...result, items: result.items.map(() => version) }
        : result
    })
    vi.spyOn(api, 'get').mockImplementation(async (resource, id) => {
      const result = await get(resource, id)
      return resource === 'versions' && id === version.id ? version : result
    })
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1/versions']}>
            <Routes>
              <Route path="/projects/:id/versions" element={<VersionsPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const expected = locale === 'ja' ? version.names.ja : version.name
    const rowButton = await screen.findByRole('button', {
      name: String(version.number),
    })
    expect(within(rowButton.closest('tr')!).getByText(expected)).toBeVisible()
    expect(
      screen.getByRole('columnheader', {
        name: locale === 'ja' ? '操作' : 'Actions',
      }),
    ).toBeVisible()
    expect(
      screen.getByRole('columnheader', {
        name: locale === 'ja' ? '版名' : 'Version name',
      }),
    ).toBeVisible()
    const user = userEvent.setup()
    for (const label of locale === 'ja'
      ? ['比較元の版', '比較先の版']
      : ['Compare from', 'Compare to']) {
      await user.click(screen.getByRole('button', { name: new RegExp(label) }))
      expect(
        await screen.findByRole('option', {
          name: `${version.number} — ${expected}`,
        }),
      ).toBeVisible()
      await user.keyboard('{Escape}')
    }
    await user.click(rowButton)
    expect(
      await within(await screen.findByRole('dialog')).findByText(expected),
    ).toBeVisible()
  },
)
it('falls back to the existing name when the Japanese version name is empty', async () => {
  await i18n.changeLanguage('ja')
  const original = (await api.list('versions', { projectId: 'project-1' }))
    .items[0]
  const version = {
    ...original,
    name: 'Fallback name',
    names: { ...original.names, ja: '' },
  }
  const list = api.list.bind(api)
  vi.spyOn(api, 'list').mockImplementation(async (resource, query) => {
    const result = await list(resource, query)
    return resource === 'versions'
      ? { ...result, items: result.items.map(() => version) }
      : result
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(await screen.findByText('Fallback name')).toBeVisible()
})
it('starts without comparison selections and does not compare identical versions', async () => {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('button', { name: 'Compare' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Export Excel' })).toBeDisabled()
  expect(
    screen.getByRole('button', { name: 'Compare' }),
  ).toHaveAccessibleDescription('Select two different versions.')
  expect(
    screen.getByRole('button', { name: 'Export Excel' }),
  ).toHaveAccessibleDescription('Compare the selected versions first.')
  await screen.findByRole('table')
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: /Compare from/ }))
  expect(await screen.findAllByRole('option')).not.toHaveLength(0)
})
it.each(['ja', 'en'] as const)(
  'shows actual approval actor and decision time in %s while preserving the proposal link',
  async (locale) => {
    await i18n.changeLanguage(locale)
    const preferences = await api.savePreferences({
      ...(await api.getPreferences()),
      locale,
    })
    const project = await api.get('projects', 'project-1')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Schedule review',
      edits: [
        {
          processId: 'process-1-3',
          startDate: '2026-12-01',
          endDate: '2026-12-04',
        },
      ],
    })
    const pending = await api.submitChange({
      previewId: preview.id,
      reason: 'Schedule review',
      idempotencyKey: crypto.randomUUID(),
    })
    const approved = await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Reviewed',
    })
    const session = await api.getSession()
    vi.spyOn(api, 'getSession').mockResolvedValue({
      ...session,
      user: { ...session.user!, id: 'different-reader', name: 'Reader' },
    })
    expect(approved.decidedAt).toBeTruthy()
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1/versions']}>
            <Routes>
              <Route path="/projects/:id/versions" element={<VersionsPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const link = await screen.findByRole('link', { name: session.user!.name })
    expect(link).toHaveAttribute(
      'href',
      `/approvals?status=all&proposal=${approved.id}`,
    )
    const row = link.closest('tr')!
    const timestamp = formatPreferenceDateTime(approved.decidedAt!, {
      ...preferences,
      locale,
    })
    expect(
      await within(row).findByText(timestamp, { selector: 'time' }),
    ).toHaveAttribute('dateTime', approved.decidedAt)
    await userEvent
      .setup()
      .click(within(row).getByRole('button', { name: '2' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      await within(dialog).findByRole('link', { name: session.user!.name }),
    ).toHaveAttribute('href', `/approvals?status=all&proposal=${approved.id}`)
    expect(
      await within(dialog).findByText(timestamp, { selector: 'time' }),
    ).toHaveAttribute('dateTime', approved.decidedAt)
  },
)
it('keeps approval time absent for old versions without a recorded decision', async () => {
  const original = (await api.list('versions', { projectId: 'project-1' }))
    .items[0]
  expect(original.approvedAt).toBeFalsy()
  expect(original.changeId).toBeFalsy()
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const versionButton = await screen.findByRole('button', {
    name: String(original.number),
  })
  const row = versionButton.closest('tr')!
  const header = screen.getByRole('columnheader', { name: 'Approved at' })
  const index = Array.from(header.parentElement!.children).indexOf(header)
  expect(within(row).getAllByRole('cell')[index]).toHaveTextContent('—')
  await userEvent.setup().click(versionButton)
  const dialog = await screen.findByRole('dialog')
  const approvalDate = await within(dialog).findByText('Approved at')
  expect(approvalDate.nextElementSibling).toHaveTextContent('—')
  expect(await api.get('versions', original.id)).toEqual(original)
})
it('previews and requests a pending restore while old snapshots and canonical state remain unchanged', async () => {
  const originalVersion = (
    await api.list('versions', { projectId: 'project-1' })
  ).items[0]
  const process = await api.get('processes', 'process-1-3')
  await api.update('processes', process.id, {
    version: process.version,
    effort: 0,
  })
  const canonical = await api.get('processes', process.id)
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const buttons = await screen.findAllByRole('button', { name: 'Restore' })
  const user = userEvent.setup()
  await user.click(buttons[buttons.length - 1])
  const dialog = await screen.findByRole('dialog')
  await user.click(
    within(dialog).getByRole('button', { name: /Restore scope/ }),
  )
  await user.click(await screen.findByRole('option', { name: 'Processes' }))
  await user.type(
    within(dialog).getByRole('textbox', { name: 'Restore reason' }),
    'Restore the original effort',
  )
  await user.click(
    within(dialog).getByRole('button', { name: 'Preview restore' }),
  )
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: 'Request restore' }),
    ).toBeEnabled(),
  )
  await user.click(
    within(dialog).getByRole('button', { name: 'Request restore' }),
  )
  expect(await screen.findByText('Restore request received')).toBeVisible()
  expect(await api.get('processes', canonical.id)).toEqual(canonical)
  expect(await api.get('versions', originalVersion.id)).toEqual(originalVersion)
})
it('saves baseline metadata without rewriting either localized names or old snapshot values', async () => {
  const original = (await api.list('versions', { projectId: 'project-1' }))
    .items[0]
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(
    (
      await screen.findAllByRole('button', { name: 'Edit version metadata' })
    )[0],
  )
  const dialog = await screen.findByRole('dialog')
  expect(
    await within(dialog).findByText(/The initial tag identifies/),
  ).toBeVisible()
  const tags = await within(dialog).findByRole('textbox', { name: 'Tags' })
  await user.clear(tags)
  await user.type(tags, 'reviewed')
  const checkbox = within(dialog).getByRole('checkbox', { name: 'Baseline' })
  if (!(checkbox as HTMLInputElement).checked) await user.click(checkbox)
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  const result = await api.get('versions', original.id)
  expect(result.tags).toContain('reviewed')
  expect(await screen.findByText('reviewed')).toBeVisible()
  expect(result.baseline).toBe(true)
  expect(result.snapshot).toEqual(original.snapshot)
  expect(result.names).toEqual(original.names)
})
it('finalizes a new named version at the configured unit without rewriting the source version or canonical plan', async () => {
  const source = (await api.list('versions', { projectId: 'project-1' }))
    .items[0]
  const project = await api.get('projects', 'project-1')
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1/versions']}>
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await user.click(
    (await screen.findAllByRole('button', { name: 'Finalize version' }))[0],
  )
  const dialog = await screen.findByRole('dialog')
  const name = await within(dialog).findByRole('textbox', {
    name: 'Version name',
  })
  await user.clear(name)
  await user.type(name, 'Confirmed plan')
  await user.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  const versions = await api.list('versions', {
    projectId: project.id,
    sort: 'number',
    direction: 'desc',
  })
  expect(versions.total).toBe(2)
  expect(versions.items[0]).toMatchObject({
    name: 'Confirmed plan',
    snapshot: source.snapshot,
    finalization: {
      unit: source.policy?.finalizationUnit,
      sourceVersionId: source.id,
    },
  })
  expect(await api.get('versions', source.id)).toEqual(source)
  expect(await api.get('projects', project.id)).toEqual(project)
})
it('compares arbitrary selected snapshots with null versus zero and exports a real Excel job', async () => {
  async function snapshot(effort: number | null, startDate: string) {
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      effort,
    })
    const project = await api.get('projects', 'project-1')
    const preview = await api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Snapshot',
      edits: [{ processId: process.id, startDate, endDate: '2026-12-20' }],
    })
    const change = await api.submitChange({
      previewId: preview.id,
      reason: 'Snapshot',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: change.id,
      version: change.version,
      decision: 'approve',
      reason: 'Accepted',
    })
    return (
      await api.list('versions', {
        projectId: project.id,
        sort: 'number',
        direction: 'desc',
      })
    ).items[0]
  }
  const left = await snapshot(null, '2026-12-01')
  const right = await snapshot(0, '2026-12-02')
  const download = vi
    .spyOn(documents, 'downloadFile')
    .mockImplementation(() => {})
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter
          initialEntries={[
            `/projects/project-1/versions?left=${left.id}&right=${right.id}`,
          ]}
        >
          <Routes>
            <Route path="/projects/:id/versions" element={<VersionsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  await screen.findByRole('table')
  await user.click(screen.getByRole('button', { name: 'Compare' }))
  const field = await screen.findByText('Effort')
  const row = field.closest('tr')!
  expect(within(row).getByText('Unset')).toBeVisible()
  expect(within(row).getByText('0')).toBeVisible()
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Export Excel' })).toBeEnabled(),
  )
  await user.click(screen.getByRole('button', { name: 'Export Excel' }))
  await waitFor(
    () => {
      const error = screen.queryByRole('alert')
      if (error) throw new Error(error.textContent ?? 'Export failed')
      expect(download).toHaveBeenCalledOnce()
    },
    { timeout: 15000 },
  )
  const file = download.mock.calls[0][0]
  expect(file.fileName).toMatch(/\.xlsx$/)
  expect(file.blob.size).toBeGreaterThan(1000)
  const job = (
    await api.list('jobs', {
      projectId: 'project-1',
      conditions: [{ field: 'kind', operator: 'eq', value: 'export' }],
      sort: 'updatedAt',
      direction: 'desc',
    })
  ).items[0]
  expect(job.contentEncoding).toBe('base64')
  expect((await api.get('versions', left.id)).snapshot).toEqual(left.snapshot)
}, 30000)

it.each(['ja', 'en'] as const)(
  'exposes the editor, target, field and reason only on request in %s',
  async (locale) => {
    await i18n.changeLanguage(locale)
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      description: 'Revised',
      reason: 'Customer review',
    })
    const edited = (
      await api.list('versions', {
        projectId: 'project-1',
        sort: 'number',
        direction: 'desc',
      })
    ).items[0]
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter
            initialEntries={['/projects/project-1/versions?left=' + edited.id]}
          >
            <Routes>
              <Route path="/projects/:id/versions" element={<VersionsPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    const toggle = await screen.findByRole('checkbox', {
      name: locale === 'ja' ? '自動の記録も表示' : 'Show automatic records',
    })
    expect(screen.queryByRole('button', { name: '2' })).not.toBeInTheDocument()
    await user.click(toggle)
    const record = await screen.findByRole('button', { name: '2' })
    expect(record.closest('tr')).toHaveTextContent('Workspace User')
    expect(record.closest('tr')).toHaveTextContent(process.name)
    expect(record.closest('tr')).toHaveTextContent(
      locale === 'ja' ? '説明' : 'Description',
    )
    await user.click(record)
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Customer review')).toBeVisible()
    expect(within(dialog).getByText('Workspace User')).toBeVisible()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('checkbox'))
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '2' }),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.getByRole('button', {
        name: locale === 'ja' ? /比較元の版/ : /Compare from/,
      }),
    ).toHaveTextContent('2')
  },
)

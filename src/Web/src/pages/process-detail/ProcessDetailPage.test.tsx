import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processDetail } from './messages'
import { processes } from '../processes/messages'
import ProcessDetailPage from './ProcessDetailPage'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace('processDetail', processDetail)
  registerNamespace('processes', processes)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
function setup(
  path = '/projects/project-1/processes/process-1-3',
  state?: { draft: Record<string, string> },
) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter
          initialEntries={[
            {
              pathname: path.split('?')[0],
              search: path.includes('?') ? `?${path.split('?')[1]}` : '',
              state,
            },
          ]}
        >
          <Routes>
            <Route
              path="/projects/:id/processes/:processId"
              element={<ProcessDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}
describe('standalone process detail', () => {
  it('formats detail dates and numeric values from saved display preferences', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'dd/MM/yyyy',
      numberFormat: 'en',
      timeZone: 'Pacific/Honolulu',
    })
    const original = await api.get('processes', 'process-1-3')
    const process = await api.update('processes', original.id, {
      version: original.version,
      effort: 12345.67,
    })
    setup()
    if (!process.startDate) throw new Error('Scheduled process required')
    const [year, month, day] = process.startDate.split('-')
    expect(await screen.findByText(`${day}/${month}/${year}`)).toBeVisible()
    expect(screen.getByText(`12,345.67 ${process.unit}`)).toBeVisible()
    expect((await api.get('processes', process.id)).startDate).toBe(
      process.startDate,
    )
  })
  it('opens directly, saves editing and returns to the same detail', async () => {
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit process' }),
    )
    const name = await screen.findByLabelText(/Process name/)
    await userEvent.clear(name)
    await userEvent.type(name, 'Updated process')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Edit process' }),
      ).not.toBeInTheDocument(),
    )
    expect((await api.get('processes', 'process-1-3')).name).toBe(
      'Updated process',
    )
    expect(
      screen.getByRole('heading', { name: 'Process details' }),
    ).toBeVisible()
  })
  it('resumes an unsaved personal draft without saving it to canonical data', async () => {
    setup('/projects/project-1/processes/process-1-3?edit=1&draft=1', {
      draft: { name: 'Unsaved draft' },
    })
    expect(await screen.findByLabelText(/Process name/)).toHaveValue(
      'Unsaved draft',
    )
    expect((await api.get('processes', 'process-1-3')).name).not.toBe(
      'Unsaved draft',
    )
    await userEvent.keyboard('{Escape}')
    expect(
      await screen.findByRole('dialog', { name: 'Discard changes?' }),
    ).toBeVisible()
  })
  it('imports WBS values for creation without mutating source WBS', async () => {
    const source = await api.get('wbs', 'wbs-1-3')
    setup('/projects/project-1/processes/new?wbsId=wbs-1-3')
    await waitFor(() =>
      expect(screen.getByLabelText(/Process name/)).toHaveValue(source.name),
    )
    expect(screen.getByLabelText('Planned start')).toHaveValue(source.startDate)
    expect((await api.get('wbs', source.id)).version).toBe(source.version)
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import CrossProcessesPage from './CrossProcessesPage'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID(), scenario: { projectIds: ['project-1', 'project-2'] } })
  await i18n.changeLanguage('ja')
})
afterEach(async () => { await api.dispose() })
function Destination() {
  const location = useLocation()
  return <p>{location.pathname}</p>
}
function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/cross-projects/process-types']}>
          <Routes>
            <Route path="/cross-projects/process-types" element={<CrossProcessesPage />} />
            <Route path="/projects/:id/processes/:processId" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

it('shows only the chosen type across projects, filters by project status and opens process detail', async () => {
  const project = await api.get('projects', 'project-1')
  const process = await api.get('processes', 'process-1-2')
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  await screen.findByRole('region', { name: '工程一覧' })
  const href = `/projects/${project.id}/processes/${process.id}`
  const findLink = () => within(screen.getByRole('region', { name: '工程一覧' })).getAllByRole('link', { name: process.names.ja }).find((link) => link.getAttribute('href') === href)
  await waitFor(() => expect(findLink()).toBeDefined())
  expect(screen.getByRole('region', { name: 'ガント' })).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('案件状態'), project.status)
  await waitFor(() => expect(findLink()).toBeDefined())
  fireEvent.change(screen.getByLabelText('期間開始'), { target: { value: '2030-01-01' } })
  expect(await screen.findByText('該当する工程がありません')).toBeVisible()
  fireEvent.change(screen.getByLabelText('期間開始'), { target: { value: '' } })
  await waitFor(() => expect(findLink()).toBeDefined())
  await userEvent.click(findLink()!)
  expect(await screen.findByText(`/projects/${project.id}/processes/${process.id}`)).toBeVisible()
})

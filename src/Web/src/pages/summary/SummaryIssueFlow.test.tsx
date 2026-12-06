import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../../app/AppProviders'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import WbsPage from '../wbs/WbsPage'
import SummaryPage from './SummaryPage'

const clients: ReturnType<typeof createStubApi>[] = []
beforeEach(() => i18n.changeLanguage('ja'))
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function setup(api: ReturnType<typeof createStubApi>) {
  render(
    <AppProviders
      queryClient={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/projects/project-1']}>
          <Routes>
            <Route path="/projects/:id" element={<SummaryPage />} />
            <Route path="/projects/:id/wbs" element={<WbsPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </AppProviders>,
  )
}
describe('summary issue input through WBS', () => {
  it('opens a real new issue input path from an empty summary issue section', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    setup(api)
    const link = await screen.findByRole('link', { name: '課題を追加' })
    expect(link).toHaveAttribute('href', '/projects/project-1/wbs?action=issue')
    await userEvent.click(link)
    expect(await screen.findByRole('textbox', { name: '課題名' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'タスクを保存' })).toBeVisible()
  })
  it('selects the summary issue target and saves risk and response through its existing WBS editor', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const task = (await api.list('wbs', { projectId: 'project-1' })).items[0]
    await api.update('wbs', task.id, {
      version: task.version,
      issueRecords: [
        {
          id: 'summary-risk',
          title: '既存のリスク',
          kind: 'risk',
          status: 'open',
          response: '',
          responsibleId: task.responsibleId ?? null,
          dueDate: task.endDate ?? null,
          documentIds: [],
          relatedProcessIds: [],
        },
      ],
    })
    setup(api)
    const link = await screen.findByRole('link', { name: '既存のリスク' })
    expect(link).toHaveAttribute(
      'href',
      `/projects/project-1/wbs?selected=${task.id}&action=edit`,
    )
    await userEvent.click(link)
    const title = await screen.findByRole('textbox', { name: '課題名' })
    expect(title).toHaveValue('既存のリスク')
    await userEvent.clear(title)
    await userEvent.type(title, '確認するリスク')
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '課題の種別' }),
      'risk',
    )
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '課題の状態' }),
      'open',
    )
    await userEvent.type(
      screen.getByLabelText('対応内容', {
        selector: 'input, select, textarea',
      }),
      'レビューで確認する',
    )
    await userEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
    await waitFor(async () =>
      expect((await api.get('wbs', task.id)).issueRecords).toEqual([
        expect.objectContaining({
          id: 'summary-risk',
          title: '確認するリスク',
          kind: 'risk',
          response: 'レビューで確認する',
        }),
      ]),
    )
  })
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  ApiProvider,
  type MyView,
  type Preferences,
  type WorkspaceApi,
} from '../../shared/api'
import { defaultPreferences, seedData } from '../../shared/api/seed'
import MyViewsPage from './MyViewsPage'

vi.mock('chart.js/auto', () => ({
  default: class {
    destroy() {}
  },
}))

const view: MyView = {
  id: 'v1',
  name: '比較',
  projectId: '',
  resourceId: '',
  startDate: '2026-11-06',
  endDate: '2026-11-09',
  panels: ['processes', 'warnings', 'load', 'contributors'],
  columns: 2,
}

function setup(projectIds: string[], saved: MyView = view) {
  const data = seedData()
  const preferences = {
    ...defaultPreferences,
    myViews: { items: [saved], activeId: saved.id },
  }
  const savePreferences = vi.fn(async (input: Preferences) => ({
    ...input,
    version: input.version + 1,
  }))
  // Deliberately return extra projects, resources and process rows to exercise the display boundary.
  const getCapacity = vi.fn(async (id: string) => ({
    items: [
      {
        resourceId: 'shared',
        date: '2026-11-06',
        demand: id === 'project-1' ? 12 : 4,
        capacity: 8,
        unit: 'h',
        processIds: ['process-1-2', 'process-2-2'],
      },
    ],
    policy: { warningThreshold: 90, overloadThreshold: 100 },
  }))
  const api = {
    getSession: async () => ({
      authenticated: true,
      user: { id: 'viewer', projectIds },
    }),
    getPreferences: async () => preferences,
    savePreferences,
    getCapacity,
    list: async (resource: string) => ({
      items:
        resource === 'projects'
          ? data.projects
          : resource === 'processes'
            ? data.processes
            : [
                { ...data.resources[0], id: 'shared', projectId: null },
                { ...data.resources[0], id: 'private', projectId: 'project-2' },
              ],
    }),
  } as unknown as WorkspaceApi
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MyViewsPage />
        </ApiProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { savePreferences, getCapacity }
}
describe('My views', () => {
  it.each([
    { ids: ['project-1'], ratio: '150%', count: 1 },
    { ids: ['project-1', 'project-2'], ratio: '200%', count: 2 },
  ])(
    'scopes links, totals and contributing processes to $ids',
    async ({ ids, ratio, count }) => {
      const { getCapacity } = setup(ids)
      const table = await screen.findByRole('table', { name: '寄与工程' })
      expect(within(table).getAllByRole('row')).toHaveLength(count + 1)
      expect(screen.getByLabelText('日付')).toHaveDisplayValue(
        new RegExp(ratio),
      )
      expect(getCapacity.mock.calls.map(([id]) => id)).toEqual(ids)
      expect(screen.getByRole('table', { name: '工程一覧' })).toBeVisible()
      for (const link of screen.getAllByRole('link')) {
        const href = link.getAttribute('href')!
        if (href.startsWith('/projects/'))
          expect(ids).toContain(href.split('/')[2])
      }
      expect(screen.queryByText('検査装置開発')).not.toBeInTheDocument()
      if (count === 1)
        expect(screen.queryByText('物流ライン構築')).not.toBeInTheDocument()
    },
  )
  it('does not fall back to all projects when the saved project is inaccessible', async () => {
    const { getCapacity } = setup(['project-1'], {
      ...view,
      projectId: 'project-2',
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('別の案件')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(getCapacity).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('案件'), {
      target: { value: 'project-1' },
    })
    expect(await screen.findByRole('table', { name: '寄与工程' })).toBeVisible()
  })
  it('keeps process panels working when the saved resource conflicts with the common project', async () => {
    const { getCapacity } = setup(['project-1', 'project-2'], {
      ...view,
      projectId: 'project-1',
      resourceId: 'private',
    })
    expect(await screen.findByRole('table', { name: '工程一覧' })).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '資源の選択を解除',
    )
    expect(getCapacity).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button'))
    expect(await screen.findByRole('table', { name: '寄与工程' })).toBeVisible()
    expect(getCapacity.mock.calls.map(([id]) => id)).toEqual(['project-1'])
  })
  it('keeps edits after a failure and saves just the view configuration through preferences', async () => {
    const user = userEvent.setup()
    const { savePreferences } = setup(['project-1'])
    savePreferences.mockRejectedValueOnce(new Error('offline'))
    await user.click(
      await screen.findByRole('button', { name: 'ビューを編集' }),
    )
    const dialog = within(screen.getByRole('dialog'))
    await user.click(dialog.getByRole('button', { name: '工程一覧を外す' }))
    await user.click(
      dialog.getByRole('button', { name: '資源負荷グラフを上へ' }),
    )
    await user.click(dialog.getByRole('button', { name: '保存' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('保存できません')
    await user.click(dialog.getByRole('button', { name: '保存' }))
    expect(savePreferences.mock.calls[1][0].myViews).toEqual({
      activeId: 'v1',
      items: [{ ...view, panels: ['load', 'warnings', 'contributors'] }],
    })
  })
})

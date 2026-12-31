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

function setup(
  projectIds: string[],
  saved: MyView = view,
  processSort?: Preferences['processSort'],
) {
  const data = seedData()
  const preferences = {
    ...defaultPreferences,
    processSort,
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
    getProcessIcons: async () => ({
      settings: {
        version: 1,
        allowOverrides: false,
        colorMode: 'type',
        colors: {},
      },
      processTypes: [
        { id: 'WORK', icon: 'circle', names: { ja: '作業', en: 'Work' } },
      ],
    }),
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
  it('validates a new name only after saving and never submits whitespace', async () => {
    const user = userEvent.setup()
    const { savePreferences } = setup(['project-1'])
    await user.selectOptions(await screen.findByLabelText('ビュー'), 'tracking')
    await user.click(screen.getByRole('button', { name: '名前を付けて保存' }))
    const dialog = within(screen.getByRole('dialog'))
    const name = dialog.getByRole('textbox', { name: 'ビュー名' })
    const save = dialog.getByRole('button', { name: '保存' })
    expect(name).not.toHaveAttribute('aria-invalid', 'true')
    expect(dialog.queryByText('ビュー名を入力してください')).toBeNull()
    await user.click(save)
    expect(name).toHaveFocus()
    expect(name).toHaveAccessibleDescription('ビュー名を入力してください')
    await user.type(name, '  ')
    await user.click(save)
    expect(savePreferences).not.toHaveBeenCalled()
    await user.type(name, '比較')
    expect(name).toHaveAccessibleDescription('別のビュー名を入力してください')
    await user.type(name, '用')
    expect(name).not.toHaveAttribute('aria-invalid', 'true')
    await user.click(save)
    expect(savePreferences.mock.calls[0][0].myViews?.items.at(-1)?.name).toBe(
      '比較用',
    )
  })
  it('keeps the most overdue processes first even with a different date preference', async () => {
    vi.setSystemTime(new Date('2026-12-19T00:00:00Z'))
    try {
      setup(
        ['project-1', 'project-2'],
        { ...view, panels: ['processes', 'warnings'] },
        'startDate',
      )
      const processes = within(
        await screen.findByRole('table', { name: '工程一覧' }),
      )
      const warnings = within(
        await screen.findByRole('table', { name: '遅れ・要確認' }),
      )
      expect(processes.getAllByRole('row')[1]).toHaveTextContent(
        'PJ-2026-001-1',
      )
      expect(processes.getAllByRole('row')[2]).toHaveTextContent(
        'PJ-2026-002-1',
      )
      expect(warnings.getAllByRole('row')[1]).toHaveTextContent('PJ-2026-001-2')
      expect(
        warnings.getByRole('columnheader', { name: '完了日' }),
      ).toHaveAttribute('aria-sort', 'ascending')
      expect(processes.getAllByRole('img', { name: '作業' })).toHaveLength(4)
    } finally {
      vi.useRealTimers()
    }
  })
  it('applies the end date preference before any header is pressed', async () => {
    setup(['project-1'], { ...view, panels: ['processes'] }, 'endDate')
    const table = within(await screen.findByRole('table', { name: '工程一覧' }))
    expect(table.getAllByRole('row')[1]).toHaveTextContent('PJ-2026-001-2')
    expect(table.getByRole('columnheader', { name: '完了日' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
  })
  it('sorts across all pages and returns to the first page on a new order', async () => {
    setup(['project-4'], {
      ...view,
      panels: ['processes'],
      startDate: '2026-10-05',
      endDate: '2027-03-26',
    })
    const table = () => within(screen.getByRole('table', { name: '工程一覧' }))
    await screen.findByRole('table', { name: '工程一覧' })
    expect(table().getAllByRole('row')[3]).toHaveTextContent(
      '基本設計 作業 1-1',
    )
    expect(table().getAllByRole('row')[4]).toHaveTextContent(
      '基本設計 作業 1-2',
    )
    fireEvent.click(table().getByRole('button', { name: '工程番号' }))
    fireEvent.click(screen.getByRole('button', { name: '次へ' }))
    fireEvent.click(table().getByRole('button', { name: '工程番号' }))
    expect(
      table().getByRole('columnheader', { name: '工程番号' }),
    ).toHaveAttribute('aria-sort', 'descending')
    expect(table().getAllByRole('row')[1]).toHaveTextContent(
      'PJ-2026-004-6-5-5',
    )
    expect(screen.queryByRole('button', { name: '前へ' })).toBeNull()
  })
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

import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { RecoveryMenu } from './RecoveryMenu'

beforeEach(async () => {
  await i18n.changeLanguage('ja')
})

it.each(['projects', 'wbs'] as const)(
  'explains both disabled %s actions to a read-only user',
  async (resource) => {
    const props =
      resource === 'projects'
        ? { resource }
        : { resource, projectId: 'project-1' }
    render(
      <RecoveryMenu {...props} editable={false} clearSelection={vi.fn()} />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /のその他の操作/ }))
    const menu = within(screen.getByRole('group', { name: /のその他の操作/ }))
    const buttons = menu.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button).toBeDisabled()
      expect(button).toHaveAccessibleDescription(
        'この操作を行う権限がありません。',
      )
    }
    expect(
      menu
        .getAllByText('この操作を行う権限がありません。')
        .some((node) => !node.hasAttribute('hidden')),
    ).toBe(true)
  },
)

it('disables confirmation if someone edited the project between selection and review', async () => {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  const query = new QueryClient()
  const project = await api.get('projects', 'project-1')
  await api.update('projects', project.id, {
    version: project.version,
    description: 'New information',
  })
  const request = vi.spyOn(api, 'delete')
  const { unmount } = render(
    <QueryClientProvider client={query}>
      <ApiProvider api={api}>
        <RecoveryMenu
          resource="projects"
          editable
          selected={project}
          clearSelection={vi.fn()}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  try {
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '案件のその他の操作' }))
    await user.click(screen.getByRole('button', { name: '選択した案件を削除' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '情報が変更されました',
    )
    expect(screen.getByRole('button', { name: '削除' })).toBeDisabled()
    expect(request).not.toHaveBeenCalled()
  } finally {
    unmount()
    query.clear()
    await api.dispose()
  }
})

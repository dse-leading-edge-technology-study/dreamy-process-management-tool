import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, type Project } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { addDays } from '../../shared/lib/dateOnly'
import ProjectEditor from './ProjectEditor'

const clients: ReturnType<typeof createStubApi>[] = []
beforeEach(() => i18n.changeLanguage('ja'))
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function setup(api: ReturnType<typeof createStubApi>, project?: Project) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <ProjectEditor project={project} onClose={onClose} />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return onClose
}
async function client() {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  return { api, project: await api.get('projects', 'project-1') }
}
describe('project basic information validation and concurrency', () => {
  it('guards required values, bounded progress and date order without saving invalid input', async () => {
    const { api, project } = await client()
    const metadata = await api.getProjectMetadata(project.id)
    vi.spyOn(api, 'getProjectMetadata').mockResolvedValue({
      ...metadata,
      projectProgress: 'manual',
      fields: metadata.fields.map((field) =>
        field.id === 'progress' ? { ...field, editable: true } : field,
      ),
    })
    const update = vi.spyOn(api, 'update')
    const closed = setup(api, project)
    const name = await screen.findByRole('textbox', { name: '案件名' })
    const form = (name as HTMLInputElement).form!
    await userEvent.clear(name)
    fireEvent.submit(form)
    expect(screen.getByText('入力してください')).toBeVisible()
    expect(update).not.toHaveBeenCalled()
    await userEvent.type(name, '入力を確認した案件')
    const progress = screen.getByRole('spinbutton', { name: /進捗/ })
    fireEvent.change(progress, { target: { value: '-1' } })
    fireEvent.submit(form)
    expect(screen.getByText('有効な数値を入力してください')).toBeVisible()
    expect(update).not.toHaveBeenCalled()
    fireEvent.change(progress, { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText(/^完了日/), {
      target: { value: addDays(project.startDate!, -1) },
    })
    fireEvent.submit(form)
    expect(screen.getByText('完了日は開始日以降にしてください')).toBeVisible()
    expect(update).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/^完了日/), {
      target: { value: project.startDate },
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(closed).toHaveBeenCalledOnce())
    expect(await api.get('projects', project.id)).toMatchObject({
      name: '入力を確認した案件',
      progress: 100,
      startDate: project.startDate,
      endDate: project.startDate,
    })
  })
  it('shows the calculated progress without editing the stored manual value', async () => {
    const { api, project } = await client()
    const close = setup(api, project)
    const input = await screen.findByLabelText('進捗（工程から集計）')
    expect(input).toBeDisabled()
    expect(input).toHaveValue('—')
    await userEvent.type(screen.getByRole('textbox', { name: '案件名' }), 'A')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect((await api.get('projects', project.id)).progress).toBe(42)
  })
  it('focuses the invalid date and clears the error when the start is corrected', async () => {
    const { api, project } = await client()
    const update = vi.spyOn(api, 'update')
    setup(api, project)
    const start = await screen.findByLabelText(/^開始日/)
    const end = screen.getByLabelText(/^完了日/)
    fireEvent.change(end, {
      target: { value: addDays(project.startDate!, -1) },
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(end).toHaveFocus())
    expect(end).toHaveAccessibleDescription('完了日は開始日以降にしてください')
    fireEvent.change(start, {
      target: { value: addDays(project.startDate!, -2) },
    })
    expect(end).toHaveAttribute('aria-invalid', 'false')
    expect(update).not.toHaveBeenCalled()
  })

  it('does not overwrite a concurrent change and retains the draft until confirmed discard', async () => {
    const { api, project } = await client()
    const closed = setup(api, project)
    const name = await screen.findByRole('textbox', { name: '案件名' })
    await userEvent.clear(name)
    await userEvent.type(name, '失われない編集')
    await api.update('projects', project.id, {
      version: project.version,
      description: '別の更新',
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByRole('heading', { name: '保存できませんでした' }),
    ).toBeVisible()
    expect(name).toHaveValue('失われない編集')
    expect(await api.get('projects', project.id)).toMatchObject({
      name: project.name,
      description: '別の更新',
    })
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(closed).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '破棄' }))
    expect(closed).toHaveBeenCalledOnce()
  })
  it('keeps the create title during metadata loading, failure and retry', async () => {
    const { api } = await client()
    vi.spyOn(api, 'getProjectMetadata').mockRejectedValueOnce(
      new Error('metadata unavailable'),
    )
    setup(api)
    const createDialog = () =>
      screen.getByRole('dialog', { name: '案件を追加' })
    expect(createDialog()).toBeVisible()
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    expect(createDialog()).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    await screen.findByLabelText(/^案件番号/)
    expect(createDialog()).toBeVisible()
  })

  it('retries failed field metadata and allows clean cancellation without a discard prompt', async () => {
    const { api, project } = await client()
    vi.spyOn(api, 'getProjectMetadata').mockRejectedValueOnce(
      new Error('metadata unavailable'),
    )
    const closed = setup(api, project)
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByRole('textbox', { name: '案件名' })).toHaveValue(
      project.name,
    )
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(closed).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
  it('edits published project attributes and keeps other stored attributes', async () => {
    const { api, project } = await client()
    const metadata = await api.getProjectMetadata(project.id)
    vi.spyOn(api, 'getProjectMetadata').mockResolvedValue({
      ...metadata,
      attributes: [
        {
          id: 'machineModel',
          names: { ja: '機種', en: 'Model' },
          type: 'text',
          required: true,
          editable: true,
          searchable: true,
          defaultValue: null,
          target: 'project',
        },
      ],
    })
    const closed = setup(api, project)
    const model = await screen.findByRole('textbox', { name: '機種' })
    fireEvent.submit((model as HTMLInputElement).form!)
    expect(screen.getByText('入力してください')).toBeVisible()
    expect(closed).not.toHaveBeenCalled()
    await userEvent.type(model, 'MX-200')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(closed).toHaveBeenCalledOnce())
    expect((await api.get('projects', project.id)).attributes).toEqual({
      ...project.attributes,
      machineModel: 'MX-200',
    })
  })
})

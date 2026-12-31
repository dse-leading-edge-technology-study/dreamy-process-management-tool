import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { ThemeProvider } from '../../shared/hooks/useTheme'
import { i18n, registerNamespace } from '../../shared/i18n'
import formLayout from '../../shared/ui/form-layout.module.css'
import SettingsPage from './SettingsPage'
import { namespace, ja, en } from './messages'

const clients: ReturnType<typeof createStubApi>[] = []
function SettingsRoute() {
  return (
    <MemoryRouter initialEntries={['/settings']}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/projects" element={<h1>Projects destination</h1>} />
      </Routes>
    </MemoryRouter>
  )
}
afterEach(async () => {
  await i18n.changeLanguage('ja')
  for (const client of clients.splice(0)) await client.dispose()
})
describe('settings persistence', () => {
  it('restores capacity defaults while preserving concurrent changes to unrelated fields', async () => {
    const name = crypto.randomUUID()
    const api = createStubApi({ databaseName: name })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const scope = await screen.findByLabelText('集計範囲')
    const chart = screen.getByLabelText('グラフ形式')
    const axis = screen.getByLabelText('グラフの縦軸')
    expect(axis).toHaveValue('resource')
    await userEvent.selectOptions(axis, 'shared')
    expect(scope).toHaveValue('')
    expect(chart).toHaveValue('effort')
    await userEvent.selectOptions(scope, 'project-1')
    await userEvent.selectOptions(chart, 'ratio')
    await api.savePreferences({
      ...(await api.getPreferences()),
      theme: 'dark',
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('status')).toHaveTextContent('保存しました')
    const reopened = createStubApi({ databaseName: name })
    clients.push(reopened)
    expect(await reopened.getPreferences()).toMatchObject({
      capacityProjectId: 'project-1',
      capacityChart: 'ratio',
      capacityAxis: 'shared',
      theme: 'dark',
    })
    await userEvent.selectOptions(scope, '')
    await userEvent.selectOptions(chart, 'effort')
    await userEvent.selectOptions(axis, 'resource')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('status')).toHaveTextContent('保存しました')
    const cleared = await reopened.getPreferences()
    expect(cleared.capacityChart).toBeUndefined()
    expect(cleared.capacityAxis).toBeUndefined()
    expect(cleared.capacityProjectId).toBeUndefined()
  })
  it('saves progress display settings and restores them on reopening', async () => {
    const name = crypto.randomUUID()
    const api = createStubApi({ databaseName: name })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const digits = await screen.findByLabelText('進捗の小数桁数')
    const rounding = screen.getByLabelText('進捗の丸め方')
    const order = screen.getByLabelText('工程の初期の並び順')
    expect(order).toHaveValue('hierarchy')
    await userEvent.selectOptions(order, 'endDate')
    expect(digits).toHaveValue('1')
    expect(rounding).toHaveValue('round')
    await userEvent.selectOptions(digits, '0')
    await userEvent.selectOptions(rounding, 'truncate')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('status')).toHaveTextContent('保存しました')
    const reopened = createStubApi({ databaseName: name })
    clients.push(reopened)
    expect(await reopened.getPreferences()).toMatchObject({
      processSort: 'endDate',
      progressFractionDigits: 0,
      progressRounding: 'truncate',
    })
  })
  it('keeps unsaved input when conflict refresh fails', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await userEvent.selectOptions(
      await screen.findByLabelText('表示密度'),
      'standard',
    )
    const latest = await api.getPreferences()
    await api.savePreferences({ ...latest, theme: 'dark' })
    vi.spyOn(api, 'getPreferences').mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByRole('heading', { name: '保存できませんでした' }),
    ).toBeVisible()
    expect(screen.getByLabelText('表示密度')).toHaveValue('standard')
  })
  it('preserves unrelated settings changed elsewhere while editing', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await userEvent.selectOptions(
      await screen.findByLabelText('表示密度'),
      'standard',
    )
    const latest = await api.getPreferences()
    await api.savePreferences({
      ...latest,
      theme: 'dark',
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(await api.getPreferences()).toMatchObject({
      theme: 'dark',
      density: 'standard',
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
  })
  it('saves changed progress settings while preserving concurrent unrelated changes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await userEvent.selectOptions(
      await screen.findByLabelText('進捗の小数桁数'),
      '2',
    )
    await userEvent.selectOptions(
      screen.getByLabelText('進捗の丸め方'),
      'truncate',
    )
    const latest = await api.getPreferences()
    await api.savePreferences({ ...latest, theme: 'dark' })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByRole('status')
    expect(await api.getPreferences()).toMatchObject({
      theme: 'dark',
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
  })
  it('groups preferences by purpose under visible section headings', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )

    const general = await screen.findByRole('group', { name: '基本設定' })
    const formats = screen.getByRole('group', { name: '表示形式' })
    expect(general).toContainElement(screen.getByLabelText('言語'))
    expect(general).toContainElement(screen.getByLabelText('タイムゾーン'))
    expect(formats).toContainElement(screen.getByLabelText('日付形式'))
    expect(formats).toContainElement(screen.getByLabelText('時刻形式'))
    const save = screen.getByRole('button', { name: '保存' })
    expect(save.closest('form')).toHaveClass(formLayout.form)
    expect(save.closest(`.${formLayout.actions}`)).toHaveClass(
      formLayout.actions,
    )
    expect(
      screen
        .getByRole('button', { name: '取消' })
        .compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('defaults to compact density and persists a standard density selection', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const density = await screen.findByLabelText('表示密度')
    expect(density).toHaveValue('compact')
    await userEvent.selectOptions(density, 'standard')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('status')).toHaveTextContent('保存しました')
    expect(await api.getPreferences()).toMatchObject({ density: 'standard' })
  })

  it('saves language and theme, applies both, persists reload and cancel leaves stored preferences intact', async () => {
    registerNamespace(namespace, { ja, en })
    const name = crypto.randomUUID()
    const api = createStubApi({ databaseName: name })
    clients.push(api)
    const originalDate = (await api.get('processes', 'process-1-3')).startDate
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByLabelText('言語')
    await userEvent.selectOptions(screen.getByLabelText('言語'), 'en')
    await userEvent.selectOptions(screen.getByLabelText('テーマ'), 'dark')
    await userEvent.selectOptions(
      screen.getByLabelText('タイムゾーン'),
      'Europe/London',
    )
    await userEvent.selectOptions(
      screen.getByLabelText('日付形式'),
      'dd/MM/yyyy',
    )
    await userEvent.selectOptions(screen.getByLabelText('時刻形式'), 'h:mm a')
    await userEvent.selectOptions(screen.getByLabelText('数値形式'), 'en')
    await userEvent.selectOptions(screen.getByLabelText('週開始'), '0')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByRole('heading', { name: 'Settings' }),
    ).toBeVisible()
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe('dark'),
    )
    const reopened = createStubApi({ databaseName: name })
    clients.push(reopened)
    expect(await reopened.getPreferences()).toMatchObject({
      locale: 'en',
      theme: 'dark',
      timeZone: 'Europe/London',
      dateFormat: 'dd/MM/yyyy',
      timeFormat: 'h:mm a',
      numberFormat: 'en',
      weekStartsOn: 0,
    })
    expect((await reopened.get('processes', 'process-1-3')).startDate).toBe(
      originalDate,
    )
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'ja')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await screen.findByRole('dialog', { name: 'Discard changes?' })
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(
      await screen.findByRole('heading', { name: 'Projects destination' }),
    ).toBeVisible()
    expect(await reopened.getPreferences()).toMatchObject({
      locale: 'en',
      theme: 'dark',
    })
  })
  it('retains unsaved input on a rejected save and cancel restores without applying it', async () => {
    registerNamespace(namespace, { ja, en })
    await i18n.changeLanguage('ja')
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByLabelText('言語')
    await userEvent.selectOptions(screen.getByLabelText('言語'), 'en')
    api.setScenario({ failure: 'validation' })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByRole('heading', { name: '保存できませんでした' }),
    ).toBeVisible()
    expect(screen.getByLabelText('言語')).toHaveValue('en')
    expect(screen.getByRole('heading', { name: '個人設定' })).toBeVisible()
    api.setScenario({})
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    await screen.findByRole('dialog', { name: '変更を破棄しますか？' })
    await userEvent.click(screen.getByRole('button', { name: '編集を続ける' }))
    expect(screen.getByLabelText('言語')).toHaveValue('en')
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    await userEvent.click(screen.getByRole('button', { name: '破棄' }))
    expect(
      await screen.findByRole('heading', { name: 'Projects destination' }),
    ).toBeVisible()
    expect(await api.getPreferences()).toMatchObject({ locale: 'ja' })
  })
  it('returns to projects without confirmation when no preferences were changed', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <ThemeProvider>
            <SettingsRoute />
          </ThemeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByLabelText('言語')
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(
      await screen.findByRole('heading', { name: 'Projects destination' }),
    ).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError, ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { DocumentsPanel } from './DocumentsPanel'
import { safeExternalUrl } from './links'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
describe('document controls', () => {
  it('rejects dangerous URL schemes and preserves HTTPS external references', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(safeExternalUrl('data:text/html,hi')).toBeNull()
    expect(safeExternalUrl('https://example.org/文書')).toContain(
      'https://example.org/',
    )
    expect(safeExternalUrl('https://username:password@example.org')).toBeNull()
  })
  it('stores actual uploaded file content and blocks download pending inspection', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const upload = vi.spyOn(api, 'uploadAttachment')
    const file = new File(['日本語ファイル'], '工程.txt', {
      type: 'text/plain',
    })
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode('日本語ファイル').buffer,
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <DocumentsPanel projectId="project-1" processId="process-1-3" />
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    expect(
      screen.queryByLabelText('ファイル', { selector: 'input[type=file]' }),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: /登録方式を選択.*登録方式/ }),
    )
    await user.click(await screen.findByRole('option', { name: 'ファイル' }))
    await user.type(screen.getByLabelText('発行日'), '2026-11-26')
    await user.type(screen.getByLabelText('出図情報'), '承認済み図面の出図')
    await user.upload(
      screen.getByLabelText('ファイル', { selector: 'input[type=file]' }),
      file,
    )
    await user.click(screen.getByRole('button', { name: '登録' }))
    await waitFor(() => expect(upload).toHaveBeenCalled())
    await waitFor(async () =>
      expect(
        (await api.list('jobs', { projectId: 'project-1' })).items.map(
          (row) => row.fileName,
        ),
      ).toContain('工程.txt'),
    )
    await screen.findAllByText('工程.txt', {}, { timeout: 5000 })
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'project-1',
        processId: 'process-1-3',
        fileName: '工程.txt',
        contentEncoding: 'base64',
        issuedAt: '2026-11-26',
        issueInfo: '承認済み図面の出図',
        content: btoa(
          String.fromCharCode(...new TextEncoder().encode('日本語ファイル')),
        ),
      }),
    )
    expect(screen.getByRole('button', { name: 'ダウンロード' })).toBeDisabled()
  }, 15000)
  it('runs inspection, then downloads actual bytes through current authorization', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    await api.uploadAttachment({
      projectId: 'project-1',
      processId: 'process-1-3',
      name: 'stored',
      content: btoa('actual bytes'),
      fileName: 'stored.txt',
      mediaType: 'text/plain',
      contentEncoding: 'base64',
      idempotencyKey: 'stored',
    })
    const scan = vi.spyOn(api, 'setAttachmentScan'),
      download = vi.spyOn(api, 'downloadJob')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:stored'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <DocumentsPanel projectId="project-1" processId="process-1-3" />
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '検査を実行' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'ダウンロード' }),
      ).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: 'ダウンロード' }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(scan).toHaveBeenCalledWith(expect.any(String), 1, 'clean')
    await waitFor(() =>
      expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob)),
    )
  })
  it('registers an external link separately and rejects dangerous input', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const upload = vi.spyOn(api, 'uploadAttachment')
    const onBack = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <DocumentsPanel
            projectId="project-1"
            processId="process-1-3"
            onBack={onBack}
          />
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /登録方式/ }))
    await user.click(screen.getByRole('option', { name: '外部 URL' }))
    await user.type(
      screen.getByLabelText(/外部 URL/, { selector: 'input' }),
      'javascript:alert(1)',
    )
    await user.click(screen.getByRole('button', { name: '登録' }))
    expect(
      await screen.findByText('http または https の URL を入力してください'),
    ).toBeVisible()
    expect(upload).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText(/外部 URL/, { selector: 'input' }))
    await user.type(
      screen.getByLabelText(/外部 URL/, { selector: 'input' }),
      'https://example.org/document',
    )
    await user.type(screen.getByLabelText('文書名'), 'External document')
    await user.type(screen.getByLabelText('文書 ID'), '00001')
    await user.type(screen.getByLabelText('文書版'), 'A01')
    await user.type(screen.getByLabelText('カテゴリ'), 'drawing')
    await user.type(screen.getByLabelText('発行日'), '2026-11-26')
    await user.type(
      screen.getByLabelText('出図情報'),
      '外部システムの承認済み文書',
    )
    await user.click(screen.getByRole('button', { name: '登録' }))
    expect(
      await screen.findByRole('link', { name: '外部文書を開く' }),
    ).toHaveAttribute('href', 'https://example.org/document')
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        externalUrl: 'https://example.org/document',
        documentId: '00001',
        documentVersion: 'A01',
        category: 'drawing',
        issuedAt: '2026-11-26',
        issueInfo: '外部システムの承認済み文書',
      }),
    )
    expect(
      (
        await api.list('jobs', {
          projectId: 'project-1',
          conditions: [
            { field: 'processId', operator: 'eq', value: 'process-1-3' },
          ],
        })
      ).items.find((job) => job.externalUrl === 'https://example.org/document'),
    ).toMatchObject({
      documentId: '00001',
      documentVersion: 'A01',
      issuedAt: '2026-11-26',
      issueInfo: '外部システムの承認済み文書',
    })
    await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
    await user.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
  it('shows revoked download authorization without creating a file link', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      name: 'protected',
      content: btoa('protected'),
      fileName: 'protected.txt',
      mediaType: 'text/plain',
      contentEncoding: 'base64',
      idempotencyKey: 'protected',
    })
    await api.setAttachmentScan(job.id, job.version, 'clean')
    vi.spyOn(api, 'downloadJob').mockRejectedValue(
      new ApiError({
        type: 'x',
        title: 'forbidden',
        status: 403,
        code: 'forbidden',
        correlationId: 'deny',
      }),
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <DocumentsPanel projectId="project-1" />
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', { name: 'ダウンロード' }),
    )
    expect(
      await screen.findByText('取得・登録権限がありません (deny)'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: '再試行' }))
  })
})

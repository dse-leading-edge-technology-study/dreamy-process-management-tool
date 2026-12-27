import { Blob as NodeBlob } from 'node:buffer'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { ReportButton } from './ReportButton'
import { ReportChanged, type ViewReport } from './viewReport'
import * as files from './exports'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  vi.unstubAllGlobals()
  for (const api of clients.splice(0)) await api.dispose()
})

const data: ViewReport = {
  columns: [{ key: 'name', label: '工程名' }],
  rows: [{ name: '工程1' }],
  projectIds: ['project-1'],
}

function setup(
  read: (signal: AbortSignal) => ViewReport | Promise<ViewReport>,
  guest = false,
) {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  if (guest) api.setScenario({ roles: ['guest'] })
  const client = new QueryClient()
  const content = (scope: string, empty = false, unavailable = false) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <ReportButton
          name="sample"
          empty={empty}
          unavailable={unavailable}
          read={read}
          scope={scope}
        />
      </ApiProvider>
    </QueryClientProvider>
  )
  const { rerender } = render(content('first'))
  const button = () => screen.getByRole('button', { name: 'Excel に出力' })
  const download = vi.spyOn(files, 'downloadFile').mockImplementation(() => {})
  return {
    api,
    user: userEvent.setup(),
    button,
    download,
    renderTable: (scope: string, empty = false, unavailable = false) =>
      rerender(content(scope, empty, unavailable)),
  }
}

describe('ReportButton', () => {
  it('distinguishes missing permission, no rows and a failed load', async () => {
    const read = vi.fn(() => data)
    const { button, renderTable } = setup(read, true)
    await waitFor(() =>
      expect(button()).toHaveAccessibleDescription(
        'この操作を行う権限がありません。',
      ),
    )
    expect(button()).toBeDisabled()
    renderTable('first', false, true)
    expect(button()).toHaveAccessibleDescription(/データを取得できません/)
    expect(read).not.toHaveBeenCalled()
  })
  it('keeps an empty table disabled and reports a change during the export', async () => {
    const { user, button, renderTable, download } = setup(() => {
      throw new ReportChanged()
    })
    await waitFor(() => expect(button()).toBeEnabled())
    renderTable('first', true)
    expect(button()).toBeDisabled()
    expect(button()).toHaveAccessibleDescription('出力できる行がありません')
    renderTable('first')
    await user.click(button())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '表の内容が変わりました',
    )
    expect(download).not.toHaveBeenCalled()
  })
  it('rejects a stale page before it can read the data if permission has changed', async () => {
    const read = vi.fn(() => data)
    const { api, user, button, download } = setup(read)
    await waitFor(() => expect(button()).toBeEnabled())
    api.setScenario({ roles: ['guest'] })
    await user.click(button())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '出力権限を確認できません',
    )
    expect(read).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(button()).toHaveFocus())
  })
  it('cancels a pending read when a different filter is applied', async () => {
    const read = vi.fn(
      (signal: AbortSignal) =>
        new Promise<ViewReport>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
        }),
    )
    const { button, user, renderTable, download } = setup(read)
    await waitFor(() => expect(button()).toBeEnabled())
    await user.click(button())
    await waitFor(() => expect(read).toHaveBeenCalled())
    renderTable('another')
    expect(read.mock.calls[0][0].aborted).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(download).not.toHaveBeenCalled()
  })
  it('retries a failed read and downloads only the successful workbook', async () => {
    vi.stubGlobal('Blob', NodeBlob)
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(data)
    const { button, user, download } = setup(read)
    await waitFor(() => expect(button()).toBeEnabled())
    await user.click(button())
    await user.click(await screen.findByRole('button', { name: '再試行' }))
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(download).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: 'sample.xlsx' }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

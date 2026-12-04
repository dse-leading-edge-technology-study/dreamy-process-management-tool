import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createWorkspaceApi } from '../shared/api'
import { DataTable } from '../shared/ui'
import { AppProviders } from './AppProviders'
import { PreferenceColumnWidthsProvider } from './PreferenceColumnWidthsProvider'

const rows = [{ id: 'a', code: 'A-1', name: 'Alpha', amount: 3 }]
const columns = [
  { key: 'code', label: 'Code', kind: 'code' as const, width: 110 },
  { key: 'name', label: 'Name', kind: 'name' as const, grow: true },
  { key: 'amount', label: 'Amount', kind: 'number' as const },
]
const resizer = (name: string) =>
  screen
    .getByRole('columnheader', { name })
    .querySelector<HTMLElement>('[role="separator"]')!

describe('resizable table columns', () => {
  it('resizes by keyboard and drag, then restores the initial widths', async () => {
    render(
      <DataTable
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        onSelectionChange={() => {}}
      />,
    )
    const table = screen.getByRole('table')
    const code = resizer('Code')
    expect(code).toHaveAttribute('aria-valuenow', '110')
    expect(code).toHaveAttribute('aria-valuetext', 'Codeの列幅 110px')
    expect(table).not.toHaveAttribute('data-resized')
    expect(
      screen.queryByRole('button', { name: '列幅を元に戻す' }),
    ).not.toBeInTheDocument()

    fireEvent.keyDown(code, { key: 'ArrowRight' })
    expect(code).toHaveAttribute('aria-valuenow', '120')
    fireEvent.keyDown(code, { key: 'ArrowLeft', shiftKey: true })
    expect(code).toHaveAttribute('aria-valuenow', '70')
    expect(table).toHaveAttribute('data-resized', 'true')
    expect(table.style.tableLayout).toBe('fixed')
    const cols = table.querySelectorAll('col')
    expect(cols[0].style.width).toBe('40px')
    expect(cols[1].style.width).toBe('70px')
    // The growing column keeps taking the remaining width.
    expect(cols[2].style.width).toBe('')

    const amount = resizer('Amount')
    fireEvent.pointerDown(amount, { button: 0, clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(amount, { clientX: 180, pointerId: 1 })
    fireEvent.pointerUp(amount, { clientX: 180, pointerId: 1 })
    expect(amount).toHaveAttribute('aria-valuenow', '200')

    fireEvent.doubleClick(code)
    expect(code).toHaveAttribute('aria-valuenow', '110')
    await userEvent.click(
      screen.getByRole('button', { name: '列幅を元に戻す' }),
    )
    expect(table).not.toHaveAttribute('data-resized')
    expect(
      screen.queryByRole('button', { name: '列幅を元に戻す' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the header names free of the resize handles', () => {
    render(<DataTable rows={rows} rowKey={(row) => row.id} columns={columns} />)
    expect(screen.getByRole('columnheader', { name: 'Code' })).toBeVisible()
    expect(screen.getAllByRole('separator')).toHaveLength(3)
  })

  it('hands controlled widths back to the screen', () => {
    const change = vi.fn()
    render(
      <DataTable
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        columnWidths={{ amount: 150, hidden: 90 }}
        onColumnWidthsChange={change}
      />,
    )
    expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '150')
    fireEvent.keyDown(resizer('Amount'), { key: 'Delete' })
    expect(change).toHaveBeenLastCalledWith({ hidden: 90 })
  })

  it('saves widths per user and table, and shows them again after remounting', async () => {
    const api = createWorkspaceApi('stub')
    const renderTable = async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      })
      await queryClient.prefetchQuery({
        queryKey: ['preferences'],
        queryFn: () => api.getPreferences(),
      })
      return render(
        <AppProviders queryClient={queryClient}>
          <ApiProvider api={api}>
            <PreferenceColumnWidthsProvider>
              <DataTable
                tableId="sample"
                rows={rows}
                rowKey={(row) => row.id}
                columns={columns}
              />
            </PreferenceColumnWidthsProvider>
          </ApiProvider>
        </AppProviders>,
      )
    }
    const view = await renderTable()
    fireEvent.keyDown(resizer('Amount'), { key: 'Home' })
    await waitFor(async () =>
      expect(
        (await api.getPreferences()).tableColumnWidths?.sample,
      ).toMatchObject({ amount: 40 }),
    )
    view.unmount()
    await renderTable()
    await waitFor(() =>
      expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '40'),
    )
    await userEvent.click(
      screen.getByRole('button', { name: '列幅を元に戻す' }),
    )
    await waitFor(async () =>
      expect(
        (await api.getPreferences()).tableColumnWidths?.sample,
      ).toBeUndefined(),
    )
  })
})

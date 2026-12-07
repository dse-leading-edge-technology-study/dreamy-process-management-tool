import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { AppProviders } from '../../app/AppProviders'
import { ApiProvider, createWorkspaceApi, useSavePreferences } from '../api'
import { Timeline } from '../ui'
import { useDisplayPreferences } from './useDisplayPreferences'

const rows = [
  { id: 'display-row', label: 'Work', start: '2026-11-02', end: '2026-11-04' },
]
function OtherPage() {
  const display = useDisplayPreferences()
  const save = useSavePreferences()
  if (!display.preferences) return <p role="status">読み込み中</p>
  return (
    <section aria-label="Another page">
      <time>{display.formatDate('2026-11-02')}</time>
      <time>{display.formatDateTime('2026-11-02T23:30:00Z')}</time>
      <output aria-label="Amount">
        {display.formatNumber(1234.5, {
          style: 'unit',
          unit: 'kilometer',
          unitDisplay: 'long',
        })}
      </output>
      <output aria-label="Density">{display.density}</output>
      <output aria-label="Row height">{display.rowHeight}</output>
      <button
        onClick={() =>
          save.mutate((latest) => ({
            ...latest,
            locale: 'en',
            numberFormat: 'en',
            dateFormat: 'dd/MM/yyyy',
            timeFormat: 'h:mm a',
            timeZone: 'America/New_York',
            density: 'standard',
            weekStartsOn: 0,
          }))
        }
      >
        Change preferences
      </button>
      <Timeline
        rows={rows}
        start="2026-11-01"
        end="2026-11-30"
        scale="week"
        locale={display.locale}
        dateFormat={display.dateFormat}
        weekStartsOn={display.weekStartsOn}
        rowHeight={display.rowHeight}
        density={display.density}
      />
    </section>
  )
}

describe('cross-page saved display preferences', () => {
  it('updates another page and the date-only week axis after saving through the public API', async () => {
    const api = createWorkspaceApi('stub')
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      locale: 'ja',
      numberFormat: 'ja',
      dateFormat: 'yyyy-MM-dd',
      timeFormat: 'HH:mm',
      timeZone: 'Asia/Tokyo',
      weekStartsOn: 1,
    })
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <AppProviders queryClient={queryClient}>
        <ApiProvider api={api}>
          <OtherPage />
        </ApiProvider>
      </AppProviders>,
    )
    expect(await screen.findByLabelText('Density')).toHaveTextContent('compact')
    expect(await screen.findByLabelText('Row height')).toHaveTextContent('36')
    expect(await screen.findByText('2026-11-03 08:30')).toBeVisible()
    expect(screen.getByText('2026-11-02')).toBeVisible()
    expect(screen.getByLabelText('Amount')).toHaveTextContent('キロメートル')
    expect(screen.getByTitle('2026-11-02')).toHaveTextContent('11-02')
    await userEvent.click(
      screen.getByRole('button', { name: 'Change preferences' }),
    )
    await waitFor(() =>
      expect(screen.getByText('02/11/2026 6:30 PM')).toBeVisible(),
    )
    expect(screen.getByLabelText('Density')).toHaveTextContent('standard')
    expect(screen.getByLabelText('Row height')).toHaveTextContent('40')
    expect(screen.getByText('02/11/2026')).toBeVisible()
    expect(screen.getByLabelText('Amount')).toHaveTextContent('kilometers')
    expect(screen.getByTitle('01/11/2026')).toHaveTextContent('01/11')
    expect(screen.queryByTitle('02/11/2026')).not.toBeInTheDocument()
    expect(rows[0].start).toBe('2026-11-02')
    expect(rows[0].end).toBe('2026-11-04')
    queryClient.clear()
  })
})

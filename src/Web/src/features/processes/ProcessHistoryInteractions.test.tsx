import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { ProcessHistory } from './ProcessHistory'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from './process.test.fixture'

let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
describe('authorized history references and recovery', () => {
  it('renders persisted structured changes using public metadata, including false/zero/date/select values', async () => {
    const metadata = await publishTestAttributes(api)
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'dd/MM/yyyy',
      numberFormat: 'en',
    })
    const original = await api.get('processes', 'process-1-3')
    const baseline = (
      await api.list('versions', { projectId: original.projectId })
    ).items.find((row) => row.baseline)!
    const process = await api.update('processes', original.id, {
      version: original.version,
      name: 'Reviewed foundation',
      status: 'blocked',
      progress: 0,
      effort: 12345.67,
      milestone: true,
      responsibleId: 'user-local',
      parentId: 'process-1-2',
      attributes: {
        ...original.attributes,
        'qa-approved': false,
        'qa-date': '2026-11-18',
        'qa-select': 'urgent',
        'qa-number': 0,
        'qa-text': 'Inspect welds',
      },
      relationships: [
        {
          id: crypto.randomUUID(),
          kind: 'reference',
          targetProcessId: 'process-1-4',
          targetVersionId: baseline.id,
        },
      ],
      resourceAllocations: [
        {
          id: crypto.randomUUID(),
          resourceId: 'resource-1',
          role: 'sub',
          requiredPersons: 0,
          requiredMachines: null,
          plannedEffort: null,
          allocationRate: 0,
          effectiveStartDate: '2026-11-10',
          effectiveEndDate: '2026-11-13',
          unit: null,
          assigneeIds: ['user-local'],
          responsibleId: 'user-local',
        },
      ],
    })
    renderProcessTest(
      api,
      <ProcessHistory process={process} metadata={metadata} />,
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Change history' }),
    )
    const table = await screen.findByRole('table')
    expect(table).toHaveTextContent('Inspection date: 18/11/2026')
    expect(table).toHaveTextContent('Priority: Urgent')
    expect(table).toHaveTextContent('Reviewed: No')
    expect(table).toHaveTextContent('12,345.67')
    expect(table).toHaveTextContent('Measurement: 0')
    expect(table).toHaveTextContent('Initial plan')
    expect(table).not.toHaveTextContent('user-local')
    expect(table).not.toHaveTextContent('resource-1')
    await userEvent.click(
      screen.getByRole('button', { name: 'Change history' }),
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('retries a failed history request and distinguishes an empty history from failure', async () => {
    const process = await api.get('processes', 'process-1-5')
    const metadata = await api.getProcessMetadata(process.projectId)
    vi.spyOn(api, 'getProcessHistory').mockRejectedValueOnce(
      new Error('Connection interrupted'),
    )
    renderProcessTest(
      api,
      <ProcessHistory process={process} metadata={metadata} />,
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Change history' }),
    )
    await screen.findByRole('alert')
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('common:retry') }),
    )
    expect(await screen.findByText('No change history')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

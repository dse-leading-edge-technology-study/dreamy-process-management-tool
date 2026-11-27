import 'fake-indexeddb/auto'
import type { ReactNode } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider, type FieldDefinition } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'

export type ProcessTestApi = ReturnType<typeof createStubApi>
export function renderProcessTest(
  api: ProcessTestApi,
  children: ReactNode,
  path = '/',
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const result = render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { ...result, client }
}
export async function publishTestAttributes(api: ProcessTestApi) {
  const master = (
    await api.list('masters', {
      conditions: [{ field: 'kind', operator: 'eq', value: 'attribute' }],
    })
  ).items[0]
  const definitions: FieldDefinition[] = [
    ...(master.definitions ?? []),
    {
      id: 'qa-approved',
      names: { ja: '確認済み', en: 'Reviewed' },
      type: 'boolean',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
    {
      id: 'qa-date',
      names: { ja: '検査日', en: 'Inspection date' },
      type: 'date',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    },
    {
      id: 'qa-number',
      names: { ja: '測定値', en: 'Measurement' },
      type: 'number',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
      minimum: 0,
      maximum: 10,
      precision: 2,
    },
    {
      id: 'qa-select',
      names: { ja: '重要度', en: 'Priority' },
      type: 'select',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
      options: [
        { code: 'normal', names: { ja: '通常', en: 'Normal' } },
        { code: 'urgent', names: { ja: '至急', en: 'Urgent' } },
      ],
    },
    {
      id: 'qa-text',
      names: { ja: '検査メモ', en: 'Inspection note' },
      type: 'text',
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
      maxLength: 20,
    },
  ]
  const draft = await api.update('masters', master.id, {
    version: master.version,
    definitions,
  })
  const trial = await api.trialMaster(draft.id, draft.version, {})
  const publication = await api.requestMasterPublication({
    masterId: draft.id,
    version: draft.version,
    trialId: trial.id,
    reason: 'Publish inspection metadata',
    idempotencyKey: crypto.randomUUID(),
  })
  await api.decideChange({
    changeId: publication.id,
    version: publication.version,
    decision: 'approve',
    reason: 'Approved metadata',
  })
  return api.getProcessMetadata('project-1')
}

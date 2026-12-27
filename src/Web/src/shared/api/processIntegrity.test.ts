import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
import { WorkspaceDatabase } from './database'
import type { ProcessEntryPolicy } from './types'
import { createStubApi } from './stub'

const open = () => createStubApi({ databaseName: crypto.randomUUID() })
let api: ReturnType<typeof open>
afterEach(async () => api.dispose())

it('assigns blank codes within a project and prevents a collision during restore', async () => {
  api = open()
  const original = await api.get('processes', 'process-1-3')
  const replacement = await api.get('processes', 'process-1-4')
  const other = await api.get('processes', 'process-2-3')
  const updateCode = (row: typeof original, code: string) =>
    api.update('processes', row.id, { version: row.version, code })
  const one = await updateCode(original, ' ')
  const two = await updateCode(replacement, '')
  expect(one.code).toBe('P-0001')
  expect(two.code).toBe('P-0002')
  expect((await updateCode(other, one.code)).code).toBe(one.code)
  expect((await updateCode(two, two.code)).code).toBe(two.code)
  const deleted = await api.delete('processes', one.id, one.version)
  await updateCode(await api.get('processes', two.id), ' ' + one.code + ' ')
  await expect(
    api.restore('processes', deleted.id, deleted.version),
  ).rejects.toMatchObject({
    problem: {
      code: 'duplicate-process-code',
      errors: { code: [replacement.name] },
    },
  })
  expect((await api.get('processes', two.id)).dependencies).not.toContain(
    one.id,
  )
})

it('rejects inconsistent completion even if the editor is bypassed', async () => {
  api = open()
  const row = await api.get('processes', 'process-1-3')
  for (const [status, progress, actualEndDate, code] of [
    ['completed', 100, null, 'completion-date-required'],
    ['completed', 0, row.endDate, 'completion-progress'],
    ['not-started', 100, null, 'progress-status'],
  ] as const) {
    await expect(
      api.update('processes', row.id, {
        version: row.version,
        status,
        progress,
        actualEndDate,
      }),
    ).rejects.toMatchObject({ problem: { code } })
  }
  expect(await api.get('processes', row.id)).toEqual(row)
})

async function configure(values: Partial<ProcessEntryPolicy>) {
  const name = crypto.randomUUID()
  const db = new WorkspaceDatabase(name)
  await db.initialize()
  const policy = (await db.all('masters')).find(
    (row) => row.kind === 'progress-policy',
  )!
  await db.put('masters', {
    ...policy,
    values: { ...policy.values, ...values },
  })
  db.close()
  api = createStubApi({ databaseName: name })
  expect((await api.getProcessMetadata('project-1')).entryPolicy).toMatchObject(
    values,
  )
  return api.get('processes', 'process-1-3')
}
it('blocks global code collisions without revealing a process from a different project', async () => {
  const row = await configure({ duplicateCode: 'all-projects' })
  const other = await api.get('processes', 'process-2-4')
  await expect(
    api.update('processes', row.id, { version: row.version, code: other.code }),
  ).rejects.toMatchObject({
    problem: { code: 'duplicate-process-code', errors: { code: [] } },
  })
  await api.update('processes', other.id, {
    version: other.version,
    code: 'P-0001',
  })
  expect(
    (await api.update('processes', row.id, { version: row.version, code: ' ' }))
      .code,
  ).toBe('P-0002')
})
it('requires an explicit non-blank code when configured', async () => {
  const row = await configure({ blankCode: 'require-code' })
  await expect(
    api.update('processes', row.id, { version: row.version, code: '  ' }),
  ).rejects.toMatchObject({ problem: { code: 'process-code-required' } })
})
it.each(['warn-status', 'keep-status'] as const)(
  'allows configured exceptions under %s',
  async (progressSync) => {
    const row = await configure({
      duplicateCode: 'warn-duplicate',
      blankCode: 'allow-blank',
      progressSync,
      completionDate: 'recommend-end',
    })
    const other = await api.get('processes', 'process-1-4')
    const empty = await api.update('processes', row.id, {
      version: row.version,
      code: ' ',
      progress: 100,
    })
    expect(empty).toMatchObject({
      code: '',
      status: 'not-started',
      progress: 100,
    })
    const saved = await api.update('processes', row.id, {
      version: empty.version,
      code: other.code,
      status: 'completed',
      progress: 0,
    })
    expect(saved).toMatchObject({
      code: other.code,
      status: 'completed',
      progress: 0,
      actualEndDate: null,
    })
  },
)
it('keeps the completion date requirement independent of the warning-only status rule', async () => {
  const row = await configure({ progressSync: 'warn-status' })
  await expect(
    api.update('processes', row.id, {
      version: row.version,
      status: 'completed',
    }),
  ).rejects.toMatchObject({ problem: { code: 'completion-date-required' } })
})

import 'fake-indexeddb/auto'
import { afterEach, expect, it } from 'vitest'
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

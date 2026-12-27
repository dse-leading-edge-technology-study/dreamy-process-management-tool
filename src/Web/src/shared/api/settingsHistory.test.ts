import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceDatabase } from './database'
import { defaultHierarchy } from './resourceLevels'
import {
  changedSettings,
  historyStart,
  settingsPrefix,
  type RecordedEvent,
} from './settingsHistory'
import { createStubApi, type StubApi } from './stub'

describe('settings and permission history', () => {
  let db: WorkspaceDatabase
  let api: StubApi
  beforeEach(async () => {
    const databaseName = crypto.randomUUID()
    db = new WorkspaceDatabase(databaseName)
    await db.initialize()
    api = createStubApi({ databaseName })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await api.dispose()
    await db.delete()
  })

  async function changePermission() {
    const role = await api.get('masters', 'master-role')
    const draft = await api.update('masters', role.id, {
      version: role.version,
      values: { ...role.values, canApprove: true },
    })
    return { role, draft }
  }
  it('records the acting user, original role permission and publication independently, across sessions', async () => {
    expect(await api.getSettingsHistory()).toEqual([])
    const { role, draft } = await changePermission()
    const trial = await api.trialMaster(role.id, draft.version, {})
    const pending = await api.requestMasterPublication({
      masterId: role.id,
      version: draft.version,
      trialId: trial.id,
      reason: 'Access review',
      idempotencyKey: crypto.randomUUID(),
    })
    await api.decideChange({
      changeId: pending.id,
      version: pending.version,
      decision: 'approve',
      reason: 'Reviewed',
    })
    const entries = await api.getSettingsHistory()
    expect(entries.map((row) => row.action)).toEqual(['publish', 'draft'])
    for (const entry of entries) {
      expect(entry).toMatchObject({
        target: { id: role.id, kind: 'role' },
        actorName: 'Workspace User',
        actorId: (await api.getSession()).user!.id,
        names: role.names,
      })
      expect(entry).not.toHaveProperty('scopes')
      expect(new Date(entry.occurredAt).toISOString()).toEqual(entry.occurredAt)
      expect(entry.fields).toContainEqual(
        expect.objectContaining({
          field: 'values.canApprove',
          label: expect.objectContaining({ ja: '承認' }),
          before: false,
          after: true,
        }),
      )
    }
    entries[0].fields.splice(0)
    await api.dispose()
    api = createStubApi({ databaseName: db.name })
    expect((await api.getSettingsHistory())[0].fields.length).toBeGreaterThan(0)
    await expect(
      api.update('masters', role.id, {
        version: role.version,
        values: role.values,
      }),
    ).rejects.toMatchObject({ problem: { status: 412 } })
    expect(await api.getSettingsHistory()).toHaveLength(2)
  })
  it('guards history by current role, allowed master kind and project assignment', async () => {
    await changePermission()
    const project = await api.get('projects', 'project-1')
    await api.update('projects', project.id, {
      version: project.version,
      description: 'Restricted information',
    })
    expect(await api.getSettingsHistory()).toHaveLength(2)
    api.setScenario({
      roles: ['employee'],
      basicRoles: ['master-manager'],
      projectIds: ['project-2'],
    })
    expect(
      (await api.getSettingsHistory()).map((row) => row.target.kind),
    ).toEqual(['role'])
    api.setScenario({ masterCapabilities: { role: { canRead: false } } })
    expect(
      (await api.getSettingsHistory()).map((row) => row.target.kind),
    ).toEqual(['project'])
    api.setScenario({ roles: ['employee'], basicRoles: ['contributor'] })
    await expect(api.getSettingsHistory()).rejects.toMatchObject({
      problem: { status: 403 },
    })
    api.setScenario({ roles: ['guest'], basicRoles: ['system-admin'] })
    await expect(api.getSettingsHistory()).rejects.toMatchObject({
      problem: { status: 403 },
    })
    api.setScenario({ expired: true })
    await expect(api.getSettingsHistory()).rejects.toMatchObject({
      problem: { status: 401 },
    })
  })
  it('records settings outside the publication workflow, with no entries for timestamps, progress history touches or secrets', async () => {
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      name: 'Rescheduled process',
    })
    const integration = await api.get('integrations', 'integration-1')
    await api.saveIntegrationSecret(
      integration.id,
      integration.version,
      'private test token',
    )
    expect(await api.getSettingsHistory()).toEqual([])
    const terminology = await api.getTerminology()
    const saved = await api.saveTerminology({
      ...terminology,
      ja: { project: '工事' },
    })
    await api.saveTerminology(saved)
    const icons = (await api.getProcessIcons()).settings
    await api.saveProcessIcons({
      ...icons,
      allowOverrides: !icons.allowOverrides,
    })
    await api.saveResourceHierarchy({ ...defaultHierarchy, move: 'inherit' })
    const entries = await api.getSettingsHistory()
    expect(entries.map((event) => event.target.kind).sort()).toEqual([
      'process-icons',
      'resource-hierarchy',
      'terminology',
    ])
    expect(
      entries.find((event) => event.target.kind === 'terminology')?.fields,
    ).toMatchObject([{ field: 'ja.project', before: '案件', after: '工事' }])
    expect(
      entries.find((event) => event.target.kind === 'resource-hierarchy')
        ?.fields,
    ).toMatchObject([{ field: 'move', before: 'keep', after: 'inherit' }])
    expect(JSON.stringify(entries)).not.toContain('private test token')
    expect(
      changedSettings(
        {},
        {
          values: {
            password: 'secret',
            apiKey: 'secret',
            credential: 'secret',
            accessToken: 'secret',
            secret: 'secret',
          },
        },
      ),
    ).toEqual([])
  })
  it('records direct resource changes even if a master with the same ID exists', async () => {
    const resource = (await db.all('resources')).find(
      (row) => !row.deletedAt && row.projectId === null,
    )!
    await api.update('resources', resource.id, {
      version: resource.version,
      description: 'Updated resource',
    })
    const [event] = await api.getSettingsHistory()
    expect(event).toMatchObject({
      target: { id: resource.id, kind: 'resource' },
      action: 'edit',
    })
    expect(event.fields).toContainEqual(
      expect.objectContaining({
        field: 'description',
        after: 'Updated resource',
      }),
    )
  })
  it('rolls back the actual field change when the history cannot be persisted', async () => {
    const terminology = await api.getTerminology()
    const spy = vi
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue('00000000-0000-0000-0000-000000000001')
    const next = await api.saveTerminology({
      ...terminology,
      ja: { project: '工事' },
    })
    await expect(
      api.saveTerminology({ ...next, ja: { project: '計画' } }),
    ).rejects.toMatchObject({ problem: { status: 503 } })
    spy.mockRestore()
    expect(await api.getTerminology()).toEqual(next)
    expect(await api.getSettingsHistory()).toHaveLength(1)
  })
  it('uses a default ten-year window, honours published overrides, and keeps source rows immutable', async () => {
    expect(historyStart({}, new Date('2028-02-29T04:00:00Z'))).toEqual(
      '2018-02-28T04:00:00.000Z',
    )
    const { role } = await changePermission()
    const original = (await api.getSettingsHistory())[0]
    const date = new Date()
    date.setUTCFullYear(date.getUTCFullYear() - 2)
    const old: RecordedEvent = {
      ...original,
      id: 'older',
      scopes: [],
      occurredAt: date.toISOString(),
    }
    const key = settingsPrefix + old.id
    await db.metadata.add({ key, value: old })
    expect(await api.getSettingsHistory()).toHaveLength(2)
    const policy = await api.get('masters', 'master-version-policy')
    for (const auditRetentionYears of [0, -1, 0.5, 10000, null]) {
      await expect(
        api.update('masters', policy.id, {
          version: policy.version,
          values: { ...policy.values, auditRetentionYears },
        }),
      ).rejects.toMatchObject({ problem: { status: 422 } })
    }
    await db.put('masters', {
      ...policy,
      values: {
        ...policy.values,
        auditRetentionYears: 1,
        auditMasterManagers: false,
      },
    })
    expect(
      (await api.getSettingsHistory()).map((row) => row.target.id),
    ).toEqual([role.id])
    expect((await db.metadata.get(key))?.value).toEqual(old)
    api.setScenario({ roles: ['employee'], basicRoles: ['master-manager'] })
    await expect(api.getSettingsHistory()).rejects.toMatchObject({
      problem: { status: 403 },
    })
  })
})

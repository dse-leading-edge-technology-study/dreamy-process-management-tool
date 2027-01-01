import { defaultHierarchy } from './resourceLevels'
import { describe, expect, it, vi } from 'vitest'
import { createHttpApi } from './http'
import { createWorkspaceApi, getConfiguredApi } from './factory'
import { defaultPreferences, defaultTerminology } from './seed'

describe('HTTP API boundary', () => {
  it('rejects invalid API mode and never falls back on 501', async () => {
    expect(() => createWorkspaceApi(undefined)).toThrow('VITE_API_MODE')
    expect(() => createWorkspaceApi('automatic')).toThrow('VITE_API_MODE')
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ code: 'not-implemented', title: 'Not implemented' }),
          { status: 501 },
        ),
      )
    const api = createHttpApi({ fetch })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { status: 501, code: 'not-implemented' },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('sends version, idempotency, signal and credentials according to contract', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async () => new Response('{}', { status: 200 }))
    const api = createHttpApi({ fetch })
    await api.update('projects', 'a b', { version: 3, name: 'Updated' })
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/projects/a%20b',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        headers: expect.objectContaining({ 'If-Match': '"3"' }),
      }),
    )
    await api.decideChange({
      changeId: 'change-1',
      version: 2,
      decision: 'approve',
      reason: 'OK',
      idempotencyKey: 'operation',
    })
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/change-sets/change-1/decisions',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Idempotency-Key': 'operation' }),
      }),
    )
    const controller = new AbortController()
    await api.searchWorkspace({ keyword: 'PJ-2026-004' }, controller.signal)
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/workspace-search',
      expect.objectContaining({
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ keyword: 'PJ-2026-004' }),
      }),
    )
    await api.list('projects', { includeRisk: true })
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/projects?includeRisk=true',
      expect.objectContaining({ method: 'GET' }),
    )
    const filters = {
      projectId: 'p',
      conditions: [
        { field: 'isDelayed', operator: 'eq', value: true } as const,
      ],
    }
    await api.list('processes', filters, controller.signal)
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/v1/projects/p/process-search',
      expect.objectContaining({
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify(filters),
      }),
    )
  })
  it('preserves form ProblemDetails and marks transport write outcomes unknown', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'validation-failed',
            errors: { name: ['required'] },
            correlationId: 'cid',
          }),
          { status: 422 },
        ),
      )
      .mockRejectedValue(new TypeError('Disconnected'))
    const api = createHttpApi({ fetch })
    await expect(
      api.update('projects', 'p', { version: 1, name: '' }),
    ).rejects.toMatchObject({
      problem: {
        status: 422,
        errors: { name: ['required'] },
        correlationId: 'cid',
      },
    })
    await expect(api.signIn()).rejects.toMatchObject({
      problem: { code: 'result-unknown' },
    })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { code: 'network-error' },
    })
  })
  it('routes every typed business transition without substituting generic commands', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(async () => new Response('{}', { status: 200 }))
    const api = createHttpApi({ baseUrl: '/api/v1/', fetch })
    const cases: [() => Promise<unknown>, string, string][] = [
      [() => api.get('processes', 'task'), '/processes/task', 'GET'],
      [
        () => api.getDeletionImpact('projects', 'project/1'),
        '/projects/project%2F1/deletion-impact',
        'GET',
      ],
      [
        () => api.getDeletionImpact('wbs', 'task'),
        '/wbs/task/deletion-impact',
        'GET',
      ],
      [
        () => api.list('wbs', { projectId: 'p' }),
        '/projects/p/wbs?projectId=p',
        'GET',
      ],
      [() => api.list('changes'), '/change-sets', 'GET'],
      [() => api.list('integrations'), '/admin/integrations', 'GET'],
      [() => api.list('masters'), '/admin/masters', 'GET'],
      [() => api.list('activities'), '/me/activities', 'GET'],
      [
        () =>
          api.create('activities', {
            userId: 'u',
            projectId: 'p',
            entityId: 'task',
            resource: 'processes',
            kind: 'viewed',
            title: 'Viewed',
            draft: null,
          }),
        '/me/activities',
        'POST',
      ],
      [() => api.delete('processes', 'task', 1), '/processes/task', 'DELETE'],
      [
        () => api.restore('processes', 'task', 2),
        '/processes/task/restorations',
        'POST',
      ],
      [
        () =>
          api.previewChange({
            projectId: 'p',
            baseVersion: 1,
            reason: 'Move',
            edits: [],
          }),
        '/projects/p/change-previews',
        'POST',
      ],
      [
        () =>
          api.submitChange({
            previewId: 'preview',
            reason: 'Move',
            idempotencyKey: 'move',
          }),
        '/change-sets',
        'POST',
      ],
      [
        () =>
          api.trialGeneration({
            projectId: 'p',
            baseVersion: 1,
            startDate: '2026-12-01',
            policy: 'preserve-manual',
          }),
        '/projects/p/generation-trials',
        'POST',
      ],
      [
        () =>
          api.applyGeneration({
            previewId: 'preview',
            reason: 'Generate',
            idempotencyKey: 'generate',
          }),
        '/change-sets',
        'POST',
      ],
      [
        () =>
          api.previewRestore({
            projectId: 'p',
            baseVersion: 1,
            versionId: 'v1',
            scope: 'all',
            reason: 'Restore',
          }),
        '/projects/p/restoration-previews',
        'POST',
      ],
      [
        () => api.compareVersions('p', 'v1', 'v2'),
        '/projects/p/version-comparisons',
        'POST',
      ],
      [
        () =>
          api.updateAlertResponses({
            targets: [{ id: 'alert', version: 1 }],
            changes: { note: 'Checked' },
          }),
        '/alerts/responses',
        'POST',
      ],
      [
        () => api.transitionAlert('alert', 1, 'resolved'),
        '/alerts/alert/transitions',
        'POST',
      ],
      [
        () =>
          api.createImport({
            projectId: 'p',
            name: 'Input',
            format: 'xlsx',
            rows: [],
            idempotencyKey: 'import',
          }),
        '/imports',
        'POST',
      ],
      [() => api.commitImport('job', 1), '/jobs/job/confirmations', 'POST'],
      [
        () =>
          api.createExport({
            projectId: 'p',
            name: 'Output',
            format: 'csv',
            content: 'content',
            fileName: 'output.csv',
            mediaType: 'text/csv',
            idempotencyKey: 'export',
          }),
        '/exports',
        'POST',
      ],
      [() => api.retryJob('job', 1, 'retry', []), '/jobs/job/retries', 'POST'],
      [() => api.downloadJob('job'), '/jobs/job/content', 'GET'],
      [
        () => api.runIntegration('integration', 1, true),
        '/admin/integrations/integration/trials',
        'POST',
      ],
      [
        () => api.runIntegration('integration', 1, false),
        '/admin/integrations/integration/runs',
        'POST',
      ],
      [
        () => api.testConnection('integration', 1),
        '/admin/integrations/integration/connection-tests',
        'POST',
      ],
      [
        () => api.testMapping('integration', 1, { value: 0 }),
        '/admin/integrations/integration/mapping-tests',
        'POST',
      ],
      [
        () => api.saveIntegrationSecret('integration', 1, 'synthetic'),
        '/admin/integrations/integration/credentials',
        'PUT',
      ],
      [() => api.getMyApprovalDelegations(), '/me/approval-delegations', 'GET'],
      [
        () =>
          api.setMyApprovalDelegate({
            policyId: 'my rule',
            version: 4,
            delegate: null,
          }),
        '/me/approval-delegations/my%20rule',
        'PUT',
      ],
      [
        () => api.trialMaster('master', 1, { effort: 0 }),
        '/admin/masters/master/trials',
        'POST',
      ],
      [
        () =>
          api.requestMasterPublication({
            masterId: 'master',
            version: 1,
            trialId: 'trial',
            reason: 'Publish',
            idempotencyKey: 'pub',
          }),
        '/admin/masters/master/publication-requests',
        'POST',
      ],
      [
        () =>
          api.uploadAttachment({
            projectId: 'p',
            name: 'File',
            content: 'SGVsbG8=',
            contentEncoding: 'base64',
            fileName: 'file.txt',
            mediaType: 'text/plain',
            idempotencyKey: 'attach',
          }),
        '/projects/p/attachments',
        'POST',
      ],
      [
        () => api.setAttachmentScan('job', 1, 'clean'),
        '/attachments/job/scan-results',
        'POST',
      ],
      [
        () => api.resendNotification('alert', 1),
        '/alerts/alert/notification-retries',
        'POST',
      ],
      [
        () =>
          api.duplicateProcess({
            processId: 'task',
            version: 1,
            includeChildren: false,
            name: 'Copy',
          }),
        '/processes/task/copies',
        'POST',
      ],
      [
        () => api.getOperationReceipt('operation'),
        '/me/operations/operation',
        'GET',
      ],
      [() => api.getProjectSummary('p'), '/projects/p/summary', 'GET'],
      [() => api.inspectPlan('p'), '/projects/p/plan-inspections', 'GET'],
      [
        () => api.inspectPlan('p', 'v/1'),
        '/projects/p/plan-inspections?sourceVersionId=v%2F1',
        'GET',
      ],
      [
        () => api.getProcessMetadata('p'),
        '/projects/p/process-metadata',
        'GET',
      ],
      [() => api.getWbsMetadata('p'), '/projects/p/wbs-metadata', 'GET'],
      [() => api.getMasterDefinitions(), '/admin/master-definitions', 'GET'],
      [
        () => api.saveResourceHierarchy(defaultHierarchy),
        '/admin/resource-hierarchy',
        'PUT',
      ],
      [
        () => api.getIntegrationDefinition(),
        '/admin/integration-definition',
        'GET',
      ],
      [() => api.getCapacity('p'), '/projects/p/capacity', 'GET'],
      [() => api.getPreferences(), '/me/preferences', 'GET'],
      [() => api.savePreferences(defaultPreferences), '/me/preferences', 'PUT'],
      [() => api.getProcessIcons(), '/process-icons', 'GET'],
      [
        () =>
          api.saveProcessIcons({
            version: 1,
            colorMode: 'type',
            colors: {},
            allowOverrides: false,
          }),
        '/admin/process-icons',
        'PUT',
      ],
      [() => api.getTerminology(), '/terminology', 'GET'],
      [
        () => api.saveTerminology(defaultTerminology),
        '/admin/terminology',
        'PUT',
      ],
      [() => api.getSettingsHistory(), '/admin/settings-history', 'GET'],
      [() => api.getSession(), '/me/session', 'GET'],
    ]
    for (const [invoke, path, method] of cases) {
      await invoke()
      expect(fetch).toHaveBeenLastCalledWith(
        `/api/v1${path}`,
        expect.objectContaining({ method, credentials: 'include' }),
      )
    }
    fetch.mockImplementationOnce(
      async () => new Response(null, { status: 204 }),
    )
    await expect(api.signOut()).resolves.toBeUndefined()
  })
  it('selects configured HTTP mode once and retains it without runtime fallback', async () => {
    const fetch = vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ authenticated: false, user: null })),
      )
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('VITE_API_MODE', 'http')
    vi.stubEnv('VITE_API_BASE_URL', '/configured')
    try {
      const selected = getConfiguredApi()
      await selected.getSession()
      expect(fetch).toHaveBeenLastCalledWith(
        '/configured/me/session',
        expect.objectContaining({ credentials: 'include' }),
      )
      vi.stubEnv('VITE_API_MODE', 'stub')
      expect(getConfiguredApi()).toBe(selected)
      await selected.getSession()
      expect(fetch).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })
  it('distinguishes aborted requests and malformed responses from business failures', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(controller.signal.reason)
      .mockResolvedValueOnce(new Response('not-json', { status: 200 }))
      .mockResolvedValueOnce(new Response('not-json', { status: 500 }))
    const api = createHttpApi({ fetch })
    await expect(api.getSession(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { code: 'invalid-response', status: 502 },
    })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { code: 'http-error', status: 500 },
    })
  })
})

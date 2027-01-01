import type {
  CapacityResult,
  Change,
  ChangeDiff,
  Collection,
  CreateInput,
  DecideChangeInput,
  ExportInput,
  GenerationInput,
  ImportInput,
  Job,
  ListFilters,
  Preferences,
  ResourceMap,
  ResourceHierarchy,
  ResourceName,
  RestoreInput,
  SchedulePreviewInput,
  IntegrationDefinition,
  MasterDefinition,
  MasterTrial,
  MyApprovalDelegations,
  OperationReceipt,
  ProcessMetadata,
  ProjectSummary,
  Session,
  Terminology,
  ProcessIconCatalog,
  SubmitChangeInput,
  UpdateInput,
  WbsMetadata,
  WorkspaceApi,
} from './types'
import { ApiError, problem } from './errors'

export interface HttpOptions {
  baseUrl?: string
  fetch?: typeof fetch
}
export function createHttpApi(options: HttpOptions = {}): WorkspaceApi {
  const base = (options.baseUrl ?? '/api/v1').replace(/\/$/, '')
  const transport = options.fetch ?? globalThis.fetch.bind(globalThis)
  const id = encodeURIComponent
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    signal?: AbortSignal,
    version?: number,
    key?: string,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (version !== undefined) headers['If-Match'] = `"${version}"`
    if (key) headers['Idempotency-Key'] = key
    let response: Response
    try {
      response = await transport(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
        credentials: 'include',
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw problem(503, method === 'GET' ? 'network-error' : 'result-unknown')
    }
    if (!response.ok) {
      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      const details = payload as {
        type?: string
        title?: string
        code?: string
        detail?: string
        errors?: Record<string, string[]>
        correlationId?: string
      } | null
      throw new ApiError({
        type: details?.type ?? 'about:blank',
        title: details?.title ?? response.statusText,
        status: response.status,
        code:
          details?.code ??
          (response.status === 501 ? 'not-implemented' : 'http-error'),
        detail: details?.detail,
        errors: details?.errors,
        correlationId:
          details?.correlationId ??
          response.headers.get('X-Correlation-ID') ??
          crypto.randomUUID(),
      })
    }
    if (response.status === 204) return undefined as T
    try {
      return (await response.json()) as T
    } catch {
      throw problem(502, 'invalid-response')
    }
  }
  function query(filters: ListFilters = {}) {
    const parameters = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined)
        parameters.set(
          key,
          typeof value === 'object' ? JSON.stringify(value) : String(value),
        )
    }
    return parameters.size ? `?${parameters}` : ''
  }
  const collectionPath = (resource: ResourceName) =>
    resource === 'changes'
      ? '/change-sets'
      : resource === 'integrations'
        ? '/admin/integrations'
        : resource === 'masters'
          ? '/admin/masters'
          : resource === 'activities'
            ? '/me/activities'
            : `/${resource}`
  return {
    searchWorkspace: (input, signal) =>
      request('/workspace-search', 'POST', input, signal),
    list: async <K extends ResourceName>(
      resource: K,
      filters: ListFilters = {},
      signal?: AbortSignal,
    ): Promise<Collection<ResourceMap[K]>> => {
      if (resource === 'processes' && filters.projectId)
        return request(
          `/projects/${id(filters.projectId)}/process-search`,
          'POST',
          filters,
          signal,
        )
      if (
        filters.projectId &&
        ['wbs', 'versions', 'resources'].includes(resource)
      )
        return request(
          `/projects/${id(filters.projectId)}/${resource}${query(filters)}`,
          'GET',
          undefined,
          signal,
        )
      return request(
        `${collectionPath(resource)}${query(filters)}`,
        'GET',
        undefined,
        signal,
      )
    },
    get: <K extends ResourceName>(
      resource: K,
      entityId: string,
      signal?: AbortSignal,
    ) =>
      request<ResourceMap[K]>(
        `${collectionPath(resource)}/${id(entityId)}`,
        'GET',
        undefined,
        signal,
      ),
    create: <K extends ResourceName>(resource: K, input: CreateInput<K>) =>
      request<ResourceMap[K]>(collectionPath(resource), 'POST', input),
    update: <K extends ResourceName>(
      resource: K,
      entityId: string,
      input: UpdateInput<K>,
    ) =>
      request<ResourceMap[K]>(
        `${collectionPath(resource)}/${id(entityId)}`,
        'PATCH',
        input,
        undefined,
        input.version,
      ),
    getDeletionImpact: (resource, entityId, signal) =>
      request(
        `${collectionPath(resource)}/${id(entityId)}/deletion-impact`,
        'GET',
        undefined,
        signal,
      ),
    delete: <K extends ResourceName>(
      resource: K,
      entityId: string,
      version: number,
    ) =>
      request<ResourceMap[K]>(
        `${collectionPath(resource)}/${id(entityId)}`,
        'DELETE',
        undefined,
        undefined,
        version,
      ),
    restore: <K extends ResourceName>(
      resource: K,
      entityId: string,
      version: number,
    ) =>
      request<ResourceMap[K]>(
        `${collectionPath(resource)}/${id(entityId)}/restorations`,
        'POST',
        {},
        undefined,
        version,
      ),
    inspectPlan: (projectId, sourceVersionId, signal) =>
      request(
        `/projects/${id(projectId)}/plan-inspections${sourceVersionId ? '?sourceVersionId=' + id(sourceVersionId) : ''}`,
        'GET',
        undefined,
        signal,
      ),
    finalizeVersion: (input) =>
      request(
        `/projects/${id(input.projectId)}/versions/${id(input.sourceVersionId)}/finalizations`,
        'POST',
        input,
        undefined,
        input.version,
        input.idempotencyKey,
      ),
    getProjectMetadata: (projectId) =>
      request(
        projectId
          ? `/projects/${id(projectId)}/metadata`
          : '/projects/metadata',
      ),
    getGenerationRules: (projectId, templateId) =>
      request(
        `/projects/${id(projectId)}/generation-rules?templateId=${id(templateId)}`,
      ),
    getProcessHistory: (processId) =>
      request(`/processes/${id(processId)}/history`),
    previewActualRelease: (input) =>
      request(
        `/projects/${id(input.projectId)}/processes/${id(input.processId)}/actual-release-previews`,
        'POST',
        input,
        undefined,
        input.version,
      ),
    getPlanDraftPolicy: (projectId) =>
      request(`/projects/${id(projectId)}/draft-plans/policy`),
    listPlanDrafts: (projectId) =>
      request(`/projects/${id(projectId)}/draft-plans`),
    createPlanDraft: (input) =>
      request(`/projects/${id(input.projectId)}/draft-plans`, 'POST', input),
    updatePlanDraft: (input) =>
      request(
        `/draft-plans/${id(input.draftId)}`,
        'PATCH',
        input,
        undefined,
        input.version,
      ),
    sharePlanDraft: (input) =>
      request(
        `/draft-plans/${id(input.draftId)}/shares`,
        'POST',
        input,
        undefined,
        input.version,
      ),
    promotePlanDraft: (input) =>
      request(
        `/draft-plans/${id(input.draftId)}/promotions`,
        'POST',
        input,
        undefined,
        input.version,
        input.idempotencyKey,
      ),
    previewChange: (input: SchedulePreviewInput) =>
      request<Change>(
        `/projects/${id(input.projectId)}/change-previews`,
        'POST',
        input,
      ),
    previewWbsChange: (input) =>
      request<Change>(
        `/projects/${id(input.projectId)}/wbs/${id(input.wbsId)}/change-previews`,
        'POST',
        input,
        undefined,
        input.version,
      ),
    submitChange: (input: SubmitChangeInput) =>
      request<Change>(
        '/change-sets',
        'POST',
        input,
        undefined,
        undefined,
        input.idempotencyKey,
      ),
    decideChange: (input: DecideChangeInput) =>
      request<Change>(
        `/change-sets/${id(input.changeId)}/decisions`,
        'POST',
        input,
        undefined,
        input.version,
        input.idempotencyKey,
      ),
    trialGeneration: (input: GenerationInput) =>
      request<Change>(
        `/projects/${id(input.projectId)}/generation-trials`,
        'POST',
        input,
      ),
    applyGeneration: (input: SubmitChangeInput) =>
      request<Change>(
        '/change-sets',
        'POST',
        input,
        undefined,
        undefined,
        input.idempotencyKey,
      ),
    previewRestore: (input: RestoreInput) =>
      request<Change>(
        `/projects/${id(input.projectId)}/restoration-previews`,
        'POST',
        input,
      ),
    compareVersions: (projectId, leftId, rightId) =>
      request<ChangeDiff[]>(
        `/projects/${id(projectId)}/version-comparisons`,
        'POST',
        { leftId, rightId },
      ),
    updateAlertResponses: (input) =>
      request<ResourceMap['alerts'][]>('/alerts/responses', 'POST', input),
    transitionAlert: (entityId, version, status) =>
      request<ResourceMap['alerts']>(
        `/alerts/${id(entityId)}/transitions`,
        'POST',
        { status },
        undefined,
        version,
      ),
    createImport: (input: ImportInput) =>
      request<Job>(
        '/imports',
        'POST',
        input,
        undefined,
        undefined,
        input.idempotencyKey,
      ),
    commitImport: (entityId, version) =>
      request<Job>(
        `/jobs/${id(entityId)}/confirmations`,
        'POST',
        {},
        undefined,
        version,
      ),
    createExport: (input: ExportInput) =>
      request<Job>(
        '/exports',
        'POST',
        input,
        undefined,
        undefined,
        input.idempotencyKey,
      ),
    retryJob: (entityId, version, key, rows) =>
      request<Job>(
        `/jobs/${id(entityId)}/retries`,
        'POST',
        { rows },
        undefined,
        version,
        key,
      ),
    downloadJob: (entityId) =>
      request<{
        content: string
        fileName: string
        mediaType: string
        contentEncoding?: 'utf8' | 'base64'
      }>(`/jobs/${id(entityId)}/content`),
    runIntegration: (entityId, version, trial) =>
      request<Job>(
        `/admin/integrations/${id(entityId)}/${trial ? 'trials' : 'runs'}`,
        'POST',
        {},
        undefined,
        version,
      ),
    testConnection: (entityId, version) =>
      request(
        `/admin/integrations/${id(entityId)}/connection-tests`,
        'POST',
        {},
        undefined,
        version,
      ),
    testMapping: (entityId, version, values) =>
      request(
        `/admin/integrations/${id(entityId)}/mapping-tests`,
        'POST',
        { values },
        undefined,
        version,
      ),
    saveIntegrationSecret: (entityId, version, secret) =>
      request<ResourceMap['integrations']>(
        `/admin/integrations/${id(entityId)}/credentials`,
        'PUT',
        { secret },
        undefined,
        version,
      ),
    trialMaster: (entityId, version, values) =>
      request<MasterTrial>(
        `/admin/masters/${id(entityId)}/trials`,
        'POST',
        { values },
        undefined,
        version,
      ),
    getMyApprovalDelegations: (signal) =>
      request<MyApprovalDelegations>(
        '/me/approval-delegations',
        'GET',
        undefined,
        signal,
      ),
    setMyApprovalDelegate: ({ policyId, version, delegate }) =>
      request<{ id: string; version: number }>(
        `/me/approval-delegations/${id(policyId)}`,
        'PUT',
        { delegate },
        undefined,
        version,
      ),
    requestMasterPublication: (input) =>
      request<Change>(
        `/admin/masters/${id(input.masterId)}/publication-requests`,
        'POST',
        input,
        undefined,
        input.version,
        input.idempotencyKey,
      ),
    uploadAttachment: (input) =>
      request<Job>(
        `/projects/${id(input.projectId)}/attachments`,
        'POST',
        input,
        undefined,
        undefined,
        input.idempotencyKey,
      ),
    setAttachmentScan: (entityId, version, status) =>
      request<Job>(
        `/attachments/${id(entityId)}/scan-results`,
        'POST',
        { status },
        undefined,
        version,
      ),
    resendNotification: (entityId, version) =>
      request<ResourceMap['alerts']>(
        `/alerts/${id(entityId)}/notification-retries`,
        'POST',
        {},
        undefined,
        version,
      ),
    duplicateProcess: (input) =>
      request<ResourceMap['processes']>(
        `/processes/${id(input.processId)}/copies`,
        'POST',
        input,
        undefined,
        input.version,
      ),
    getOperationReceipt: (key) =>
      request<OperationReceipt>(`/me/operations/${id(key)}`),
    getProjectSummary: (projectId, signal) =>
      request<ProjectSummary>(
        `/projects/${id(projectId)}/summary`,
        'GET',
        undefined,
        signal,
      ),
    getProcessMetadata: (projectId) =>
      request<ProcessMetadata>(`/projects/${id(projectId)}/process-metadata`),
    getSettingsHistory: (signal) =>
      request('/admin/settings-history', 'GET', undefined, signal),
    saveResourceHierarchy: (input) =>
      request<ResourceHierarchy>(
        '/admin/resource-hierarchy',
        'PUT',
        input,
        undefined,
        input.version,
      ),
    getMasterDefinitions: () =>
      request<MasterDefinition[]>('/admin/master-definitions'),
    getWbsMetadata: (projectId) =>
      request<WbsMetadata>(`/projects/${id(projectId)}/wbs-metadata`),
    getIntegrationDefinition: () =>
      request<IntegrationDefinition>('/admin/integration-definition'),
    getCapacity: (projectId, filters, signal) =>
      request<CapacityResult>(
        `/projects/${id(projectId)}/capacity${query(filters)}`,
        'GET',
        undefined,
        signal,
      ),
    getPreferences: (signal) =>
      request<Preferences>('/me/preferences', 'GET', undefined, signal),
    savePreferences: (input) =>
      request<Preferences>(
        '/me/preferences',
        'PUT',
        input,
        undefined,
        input.version,
      ),
    getProcessIcons: (signal) =>
      request<ProcessIconCatalog>('/process-icons', 'GET', undefined, signal),
    saveProcessIcons: (input) =>
      request<ProcessIconCatalog>(
        '/admin/process-icons',
        'PUT',
        input,
        undefined,
        input.version,
      ),
    getTerminology: (signal) =>
      request<Terminology>('/terminology', 'GET', undefined, signal),
    saveTerminology: (input) =>
      request<Terminology>(
        '/admin/terminology',
        'PUT',
        input,
        undefined,
        input.version,
      ),
    getSession: (signal) =>
      request<Session>('/me/session', 'GET', undefined, signal),
    signIn: () => request<Session>('/session/sign-in', 'POST'),
    signOut: () => request<void>('/session/sign-out', 'POST'),
  }
}

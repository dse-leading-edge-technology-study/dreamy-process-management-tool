import type { WorkspaceDatabase } from './database'
import type {
  Job,
  Master,
  Process,
  Project,
  ResourceMap,
  ResourceName,
  WorkspaceSearchGroup,
  WorkspaceSearchInput,
  WorkspaceSearchItem,
} from './types'

const normalize = (value: string) =>
  value.normalize('NFKC').trim().toLowerCase()

function numberMatch(
  row: Project | Process,
  matches: (text: string) => boolean,
) {
  for (const field of ['orderNumber', 'productionNumber'] as const) {
    const values = 'customer' in row ? row[`${field}s`] : undefined
    const attribute = row.attributes?.[field]
    const value =
      values?.find(matches) ??
      (attribute != null && matches(String(attribute))
        ? String(attribute)
        : undefined)
    if (value) return { field, value }
  }
}

export async function searchWorkspace(
  db: WorkspaceDatabase,
  { keyword, recent = [], limit = 8 }: WorkspaceSearchInput,
  resources: Map<string, Master>,
  visible: (resource: ResourceName, row: ResourceMap[ResourceName]) => boolean,
  signal?: AbortSignal,
): Promise<WorkspaceSearchGroup[]> {
  const query = normalize(keyword)
  const matches = (value: string) => normalize(value).includes(query)
  const projects = new Map(
    (await db.all('projects'))
      .filter((row) => visible('projects', row))
      .map((row) => [row.id, row]),
  )
  // History contributes only IDs. Never reuse names or numbers from a past session.
  const recency = new Map<string, number>()
  if (!query) {
    const remember = (key: string) => {
      if (!recency.has(key)) recency.set(key, recency.size)
    }
    for (const ref of recent) remember(`${ref.resource}:${ref.id}`)
    for (const row of (await db.all('activities'))
      .filter(
        (row) =>
          row.kind === 'viewed' &&
          projects.has(row.projectId) &&
          visible('activities', row),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      remember(`${row.resource}:${row.entityId}`)
  }
  signal?.throwIfAborted()
  const recentKeys = (resource: 'processes' | 'jobs') =>
    [...recency.keys()].filter((key) => key.startsWith(`${resource}:`))
  const processes = query
    ? await db.all('processes')
    : (await db.entities.bulkGet(recentKeys('processes'))).flatMap((row) =>
        row ? [row.entity as Process] : [],
      )
  signal?.throwIfAborted()
  const groups = new Map<WorkspaceSearchGroup['kind'], WorkspaceSearchGroup>()
  const rank = (item: WorkspaceSearchItem) =>
    recency.get(`${item.resource}:${item.id}`)!
  function add(item: WorkspaceSearchItem, projectId?: string | null) {
    if (!query && !recency.has(`${item.resource}:${item.id}`)) return
    if (
      query &&
      !item.match &&
      ![item.code, item.names.ja, item.names.en].some(matches)
    )
      return
    if (projectId) {
      const project = projects.get(projectId)
      if (!project) return
      item.project = {
        id: project.id,
        code: project.code,
        names: project.names,
      }
    }
    const kind = query ? item.resource : 'recent'
    const group: WorkspaceSearchGroup = groups.get(kind) ?? {
      kind,
      items: [],
      total: 0,
    }
    group.total++
    // Keep counting after the first page. An exact number outranks partial matches.
    if (query && normalize(item.code) === query) {
      group.items.unshift(item)
      if (group.items.length > limit) group.items.pop()
    } else if (!query || group.items.length < limit) group.items.push(item)
    groups.set(kind, group)
  }

  for (const row of projects.values()) {
    add({
      resource: 'projects',
      id: row.id,
      names: row.names,
      code: row.code,
      match:
        query && matches(row.customer)
          ? { field: 'customer', value: row.customer }
          : query
            ? numberMatch(row, matches)
            : undefined,
    })
  }
  for (const row of processes) {
    if (visible('processes', row) && projects.has(row.projectId))
      add(
        {
          resource: 'processes',
          id: row.id,
          names: row.names,
          code: row.code,
          match: query ? numberMatch(row, matches) : undefined,
        },
        row.projectId,
      )
  }
  // A job can hold the entire file and imported rows. Use a cursor so only
  // one such record at a time is needed to extract the document metadata.
  const jobs = query
    ? db.entities.where('resource').equals('jobs')
    : db.entities.where('key').anyOf(recentKeys('jobs'))
  await jobs.each(({ entity }) => {
    signal?.throwIfAborted()
    const job = entity as Job
    if (job.kind !== 'attachment' || !job.projectId || !visible('jobs', job))
      return
    const name = job.name || job.fileName || ''
    add(
      {
        resource: 'jobs',
        id: job.id,
        names: { ja: name, en: name },
        code: job.fileName === name ? '' : (job.fileName ?? ''),
      },
      job.projectId,
    )
  })
  for (const row of resources.values()) {
    if (visible('masters', row))
      add({
        resource: 'resources',
        id: row.id,
        names: row.names,
        code: row.code,
      })
  }
  const history = groups.get('recent')
  if (history)
    history.items = history.items
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, limit)
  return [...groups.values()]
}

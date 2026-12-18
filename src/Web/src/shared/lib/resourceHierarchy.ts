import type { LocalizedName, Master, Resource } from '../api'

type TreeResource = Master | Resource

export interface ResourceTreeNode<T extends TreeResource = Master> {
  resource: T
  children: ResourceTreeNode<T>[]
}

export function buildResourceTree<T extends TreeResource>(
  resources: readonly T[],
): ResourceTreeNode<T>[] {
  const byId = new Map(resources.map((resource) => [resource.id, resource]))
  const children = new Map<string, T[]>()
  const roots: T[] = []
  for (const resource of resources) {
    const parentId =
      'values' in resource ? resource.values.parentId : resource.parentId
    if (typeof parentId !== 'string' || !byId.has(parentId)) {
      roots.push(resource)
      continue
    }
    const siblings = children.get(parentId) ?? []
    siblings.push(resource)
    children.set(parentId, siblings)
  }

  // Each resource has one parent. A cycle has no root, so it cannot be traversed.
  const build = (resource: T): ResourceTreeNode<T> => ({
    resource,
    children: (children.get(resource.id) ?? []).map(build),
  })
  return roots.map(build)
}

export function resourceOptions(resources: readonly TreeResource[]) {
  const options: { code: string; names: LocalizedName }[] = []
  const counts = {
    ja: new Map<string, number>(),
    en: new Map<string, number>(),
  }
  const locales = ['ja', 'en'] as const
  function visit(
    nodes: ResourceTreeNode<TreeResource>[],
    parent?: LocalizedName,
  ) {
    for (const { resource, children } of nodes) {
      const names = { ja: '', en: '' }
      for (const locale of locales) {
        const name = resource.names?.[locale] || resource.name
        const path = parent ? `${parent[locale]} › ${name}` : name
        names[locale] = path
        counts[locale].set(path, (counts[locale].get(path) ?? 0) + 1)
      }
      options.push({ code: resource.id, names })
      visit(children, names)
    }
  }
  visit(buildResourceTree(resources))
  const codes = new Map(
    resources.map((resource) => [resource.id, resource.code]),
  )
  for (const option of options) {
    for (const locale of locales) {
      const path = option.names[locale]
      if ((counts[locale].get(path) ?? 0) > 1)
        option.names[locale] = `${path} (${codes.get(option.code)})`
    }
  }
  return options
}

export function wouldCreateResourceCycle(
  resources: readonly Master[],
  resourceId: string,
  parentId: string | null,
): boolean {
  if (!parentId) return false
  if (resourceId === parentId) return true

  const byId = new Map(resources.map((resource) => [resource.id, resource]))
  const visited = new Set<string>()
  let current: string | null = parentId
  while (current && !visited.has(current)) {
    if (current === resourceId) return true
    visited.add(current)
    const currentResource = byId.get(current)
    const nextParent =
      typeof currentResource?.values.parentId === 'string'
        ? currentResource.values.parentId
        : null
    current = nextParent
  }
  return false
}

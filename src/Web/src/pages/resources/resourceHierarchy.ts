import type { Master } from '../../shared/api'

export interface ResourceTreeNode {
  master: Master
  children: ResourceTreeNode[]
}

export function buildResourceTree(
  resources: readonly Master[],
): ResourceTreeNode[] {
  const byId = new Map(resources.map((resource) => [resource.id, resource]))
  const children = new Map<string, Master[]>()

  for (const resource of resources) {
    const parentId =
      typeof resource.values.parentId === 'string'
        ? resource.values.parentId
        : null
    if (!parentId || !byId.has(parentId) || parentId === resource.id) continue
    const siblings = children.get(parentId) ?? []
    siblings.push(resource)
    children.set(parentId, siblings)
  }

  const build = (
    resource: Master,
    visiting = new Set<string>(),
  ): ResourceTreeNode => {
    if (visiting.has(resource.id)) return { master: resource, children: [] }
    const nextVisiting = new Set(visiting)
    nextVisiting.add(resource.id)
    return {
      master: resource,
      children: (children.get(resource.id) ?? [])
        .filter((child) => !nextVisiting.has(child.id))
        .map((child) => build(child, nextVisiting)),
    }
  }

  return resources
    .filter((resource) => {
      const parentId =
        typeof resource.values.parentId === 'string'
          ? resource.values.parentId
          : null
      return !parentId || !byId.has(parentId)
    })
    .map((resource) => build(resource))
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

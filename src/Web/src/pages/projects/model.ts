import type { FieldDefinition, Project } from '../../shared/api/types'

const normalize = (value: string) =>
  value.normalize('NFKC').trim().toLocaleLowerCase()

export function matchesAttribute(
  project: Project,
  definition: FieldDefinition,
  condition: string,
): boolean {
  if (!condition) return true
  const value = project.attributes?.[definition.id]
  if (value === null || value === undefined || value === '') return false
  if (definition.type === 'text')
    return normalize(String(value)).includes(normalize(condition))
  if (definition.type === 'number') return value === Number(condition)
  return String(value) === condition
}

export function filterProjects(
  projects: readonly Project[],
  search: string,
  status: string,
  attributeConditions: Readonly<Record<string, string>> = {},
  attributes: readonly FieldDefinition[] = [],
  ownerId?: string,
): Project[] {
  const query = normalize(search)
  return projects.filter(
    (project) =>
      (status === 'unfinished'
        ? project.status !== 'completed'
        : !status || status === 'all' || project.status === status) &&
      (ownerId === undefined || project.ownerId === ownerId) &&
      [project.code, project.name, project.names.ja, project.names.en].some(
        (value) => value.normalize('NFKC').toLocaleLowerCase().includes(query),
      ) &&
      attributes.every((definition) =>
        matchesAttribute(
          project,
          definition,
          attributeConditions[definition.id] ?? '',
        ),
      ),
  )
}

export function retainAuthorizedSelection(
  ids: readonly string[],
  projects: readonly Project[],
): string[] {
  const authorized = new Set(projects.map((project) => project.id))
  return ids.filter((id) => authorized.has(id))
}

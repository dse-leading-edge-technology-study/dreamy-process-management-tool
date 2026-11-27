import type { Project } from '../../shared/api/types'

export function filterProjects(
  projects: readonly Project[],
  search: string,
  status: string,
): Project[] {
  const query = search.normalize('NFKC').trim().toLocaleLowerCase()
  return projects.filter(
    (project) =>
      (!status || project.status === status) &&
      [project.code, project.name, project.names.ja, project.names.en].some(
        (value) => value.normalize('NFKC').toLocaleLowerCase().includes(query),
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

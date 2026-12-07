import type { Process, Project } from '../../shared/api'

export function filterCrossProcesses(
  processes: Process[],
  projects: Project[],
  typeId: string,
  status: string,
  from: string,
  to: string,
): Process[] {
  if (!typeId || (from && to && from > to)) return []
  const projectIds = new Set(
    projects
      .filter((project) => !status || project.status === status)
      .map((project) => project.id),
  )
  return processes.filter(
    (process) =>
      projectIds.has(process.projectId) &&
      (process.typeId ?? process.typeCode) === typeId &&
      (!from || process.endDate >= from) &&
      (!to || process.startDate <= to),
  )
}

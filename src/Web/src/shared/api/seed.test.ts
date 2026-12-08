import { describe, expect, it } from 'vitest'
import { seedData } from './seed'

describe('seed data', () => {
  it('provides a realistic large project for screen verification', () => {
    const data = seedData()
    const processes = data.processes.filter((p) => p.projectId === 'project-4')
    const byId = new Map(processes.map((p) => [p.id, p]))
    const depth = (id: string): number => {
      const parent = byId.get(id)?.parentId
      return parent ? 1 + depth(parent) : 1
    }
    expect(processes.length).toBeGreaterThanOrEqual(100)
    expect(processes.length).toBeLessThanOrEqual(300)
    expect(Math.max(...processes.map((p) => depth(p.id)))).toBe(3)
    expect(data.resources.filter((r) => r.kind === 'person')).toHaveLength(10)
    const assignedIds = new Set(processes.flatMap((p) => p.resourceIds))
    expect(
      data.resources.filter(
        (r) => assignedIds.has(r.id) && r.kind === 'person',
      ),
    ).toHaveLength(10)
    expect(
      processes.some((p) => p.endDate! < '2026-11-26' && p.progress < 100),
    ).toBe(true)
    expect(
      data.projects.some((p) => /^Customer \d/.test(p.customer ?? '')),
    ).toBe(false)
    expect(new Set(data.projects.map((p) => p.startDate)).size).toBeGreaterThan(
      1,
    )
    expect(data.masters.some((m) => m.kind === 'template')).toBe(true)
  })
})

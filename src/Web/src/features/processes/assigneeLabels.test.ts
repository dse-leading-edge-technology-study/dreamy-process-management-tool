import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { createStubApi } from '../../shared/api/stub'
import { withAssigneeLabels } from './assigneeLabels'

it('disambiguates names in the active language with visible management codes, preserving choice IDs and input labels', async () => {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  try {
    const metadata = await api.getProcessMetadata('project-1')
    const people = [
      {
        id: 'resource-person-1',
        names: { ja: '佐藤 一郎', en: 'Ichiro Sato' },
      },
      {
        id: 'resource-person-2',
        names: { ja: '佐藤 一郎', en: 'Ichiro Satoh' },
      },
      {
        id: 'resource-person-3',
        names: { ja: '佐藤 一朗', en: 'Ichiro Sato' },
      },
      { id: 'resource-person-4', names: { ja: '新井', en: '' } },
      { id: 'signed-in', names: { ja: '新井', en: 'Arai' } },
    ]
    const resources = (await api.list('resources', { projectId: 'project-1' }))
      .items
    const source = { ...metadata, assignees: people }
    expect(withAssigneeLabels(source, undefined)).toBe(source)
    const result = withAssigneeLabels(source, resources)
    expect(result.assignees?.map((person) => person.id)).toEqual(
      people.map((person) => person.id),
    )
    expect(result.assignees?.map((person) => person.names.ja)).toEqual([
      '佐藤 一郎 (EMP-001)',
      '佐藤 一郎 (EMP-002)',
      '佐藤 一朗',
      '新井 (EMP-004)',
      '新井',
    ])
    expect(result.assignees?.map((person) => person.names.en)).toEqual([
      'Ichiro Sato (EMP-001)',
      'Ichiro Satoh',
      'Ichiro Sato (EMP-003)',
      '新井',
      'Arai',
    ])
    expect(people[0].names.ja).toBe('佐藤 一郎')
    expect(people[0].names.en).toBe('Ichiro Sato')
  } finally {
    await api.dispose()
  }
})

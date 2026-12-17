import { touch, type WorkspaceDatabase } from './database'
import { problem } from './errors'
import { defaultHierarchy, validLevels, isResourceKind } from './resourceLevels'
import type { Master, ResourceHierarchy } from './types'

export async function readHierarchy(db: WorkspaceDatabase) {
  const stored = await db.metadata.get('resourceHierarchy')
  return (
    (stored?.value as ResourceHierarchy | undefined) ??
    structuredClone(defaultHierarchy)
  )
}

// Called inside the same write transaction as the settings version check.
export async function saveHierarchy(
  db: WorkspaceDatabase,
  input: ResourceHierarchy,
  canRead: (master: Master) => boolean,
) {
  const current = await readHierarchy(db)
  if (current.version !== input.version) throw problem(412, 'version-conflict')
  if (
    !validLevels(input.levels) ||
    !['keep', 'promote', 'reject'].includes(input.removal) ||
    !['shared', 'separate'].includes(input.tree) ||
    !['keep', 'inherit'].includes(input.move)
  )
    throw problem(422, 'invalid-hierarchy')

  const levels = input.levels.map(({ code, names }) => ({
    code,
    names: { ja: names.ja.trim(), en: names.en.trim() },
  }))
  const active = new Set(levels.map((level) => level.code))
  const removed = current.levels.filter((level) => !active.has(level.code))
  const next: ResourceHierarchy = {
    version: current.version + 1,
    levels,
    retired: [...current.retired, ...removed].filter(
      (level) => !active.has(level.code),
    ),
    removal: input.removal,
    tree: input.tree,
    move: input.move,
  }
  if (removed.length && input.removal !== 'keep') {
    const masters = (await db.all('masters')).filter(
      (row) => row.kind === 'resource' && !row.deletedAt,
    )
    const isRemoved = (value: unknown) =>
      removed.some((level) => level.code === value)
    const affected = masters.filter((row) =>
      [row.values, row.draft?.values, row.draftValues].some((values) =>
        isRemoved(values?.resourceType),
      ),
    )
    if (affected.length && input.removal === 'reject')
      throw problem(422, 'resource-level-in-use')

    // Bypass removed levels, preserving identity, assignments and project scope.
    // Resources on a removed level remain available at the nearest retained level.
    const parents = new Map(
      masters
        .filter((row) => isRemoved(row.values.resourceType))
        .map((row) => [row.id, row.values.parentId]),
    )
    function promote(values: Master['values']) {
      let { parentId, resourceType } = values
      const seen = new Set<string>()
      while (typeof parentId === 'string' && parents.has(parentId)) {
        if (seen.has(parentId)) throw problem(422, 'invalid-hierarchy')
        seen.add(parentId)
        parentId = parents.get(parentId) ?? null
      }
      if (isRemoved(resourceType)) {
        const index = current.levels.findIndex(
          (level) => level.code === resourceType,
        )
        resourceType =
          current.levels
            .slice(0, index)
            .reverse()
            .find((level) => active.has(level.code))?.code ?? levels[0].code
      }
      if (parentId === values.parentId && resourceType === values.resourceType)
        return values
      return { ...values, parentId, resourceType }
    }
    for (const master of masters) {
      const values = promote(master.values)
      const draftValues = master.draftValues && promote(master.draftValues)
      const draft = master.draft?.values && promote(master.draft.values)
      if (
        values === master.values &&
        draftValues === master.draftValues &&
        draft === master.draft?.values
      )
        continue
      if (!canRead(master)) throw problem(403, 'forbidden')
      await db.put(
        'masters',
        touch({
          ...master,
          values,
          draftValues,
          draft: draft ? { ...master.draft, values: draft } : master.draft,
        }),
      )
      const resource = await db.read('resources', master.id)
      if (
        resource &&
        values !== master.values &&
        isResourceKind(values.resourceType)
      )
        await db.put(
          'resources',
          touch({
            ...resource,
            kind: values.resourceType,
            parentId:
              typeof values.parentId === 'string' ? values.parentId : null,
          }),
        )
    }
  }
  await db.metadata.put({ key: 'resourceHierarchy', value: next })
  return next
}

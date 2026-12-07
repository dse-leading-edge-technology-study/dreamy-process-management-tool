import Dexie from 'dexie'
import type { Entity, ResourceMap, ResourceName } from './types'
import { defaultPreferences, resourceNames, seedData } from './seed'
import { ApiError, problem } from './errors'

export interface StoredEntity {
  key: string
  resource: ResourceName
  entity: ResourceMap[ResourceName]
}
export interface Metadata {
  key: string
  value: unknown
}
export class WorkspaceDatabase extends Dexie {
  readonly entities
  readonly metadata
  constructor(name: string) {
    super(name)
    this.version(1).stores({ entities: '&key,resource', metadata: '&key' })
    this.version(2)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        await tx.table('metadata').put({ key: 'schemaVersion', value: 2 })
      })
    this.version(3)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const entities = tx.table<StoredEntity>('entities'),
          seed = seedData()
        for (const resource of resourceNames) {
          for (const fixture of seed[resource]) {
            const key = `${resource}:${fixture.id}`,
              current = await entities.get(key)
            if (!current && resource !== 'masters') continue
            const entity = (
              current ? { ...fixture, ...current.entity } : fixture
            ) as ResourceMap[ResourceName]
            await entities.put({ key, resource, entity })
          }
        }
        await tx.table('metadata').put({ key: 'schemaVersion', value: 3 })
      })
    this.version(4)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 3
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const entities = tx.table<StoredEntity>('entities')
        for (const fixture of seedData().masters) {
          const key = `masters:${fixture.id}`,
            stored = await entities.get(key)
          if (!stored) continue
          const current = stored.entity as ResourceMap['masters']
          await entities.put({
            ...stored,
            entity: {
              ...current,
              values: { ...fixture.values, ...current.values },
              schema: [
                ...(current.schema ?? []),
                ...(fixture.schema ?? []).filter(
                  (definition) =>
                    !current.schema?.some(
                      (existing) => existing.id === definition.id,
                    ),
                ),
              ],
            },
          })
        }
        await metadata.put({ key: 'schemaVersion', value: 4 })
      })
    this.version(5)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 4
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const preferences = await metadata.get('preferences')
        if (
          preferences &&
          preferences.value &&
          typeof preferences.value === 'object' &&
          !('timeFormat' in preferences.value)
        )
          await metadata.put({
            ...preferences,
            value: {
              ...preferences.value,
              timeFormat: defaultPreferences.timeFormat,
            },
          })
        const entities = tx.table<StoredEntity>('entities')
        for (const fixture of seedData().masters) {
          const stored = await entities.get(`masters:${fixture.id}`)
          if (!stored) continue
          const current = stored.entity as ResourceMap['masters']
          await entities.put({
            ...stored,
            entity: {
              ...current,
              values: { ...fixture.values, ...current.values },
              schema: [
                ...(current.schema ?? []),
                ...(fixture.schema ?? []).filter(
                  (definition) =>
                    !current.schema?.some(
                      (existing) => existing.id === definition.id,
                    ),
                ),
              ],
            },
          })
        }
        await metadata.put({ key: 'schemaVersion', value: 5 })
      })
    this.version(6)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 5
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const entities = tx.table<StoredEntity>('entities')
        for (const fixture of seedData().masters) {
          const stored = await entities.get(`masters:${fixture.id}`)
          if (!stored) continue
          const current = stored.entity as ResourceMap['masters']
          await entities.put({
            ...stored,
            entity: {
              ...current,
              ...(current.exceptions === undefined && fixture.exceptions
                ? { exceptions: fixture.exceptions }
                : {}),
              values: { ...fixture.values, ...current.values },
              schema: [
                ...(current.schema ?? []),
                ...(fixture.schema ?? []).filter(
                  (definition) =>
                    !current.schema?.some(
                      (existing) => existing.id === definition.id,
                    ),
                ),
              ],
            },
          })
        }
        await metadata.put({ key: 'schemaVersion', value: 6 })
      })
    this.version(7)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 6
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const entities = tx.table<StoredEntity>('entities')
        const stored = await entities.get('masters:master-process-type')
        const master = stored?.entity as ResourceMap['masters'] | undefined
        if (
          stored &&
          master?.kind === 'process-type' &&
          master.code === 'WORK' &&
          master.names.ja === '工程種別' &&
          master.names.en === 'Process types'
        )
          await entities.put({
            ...stored,
            entity: {
              ...master,
              names: { ja: '作業', en: 'Work' },
              name: master.name === '工程種別' ? '作業' : master.name,
            },
          })
        await metadata.put({ key: 'schemaVersion', value: 7 })
      })
    this.version(8)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 7
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const preferences = await metadata.get('preferences')
        if (
          preferences &&
          preferences.value &&
          typeof preferences.value === 'object' &&
          !('density' in preferences.value)
        )
          await metadata.put({
            ...preferences,
            value: {
              ...preferences.value,
              density: defaultPreferences.density,
            },
          })
        await metadata.put({ key: 'schemaVersion', value: 8 })
      })
    this.version(9)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 8
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const preferences = await metadata.get('preferences')
        if (
          preferences &&
          preferences.value &&
          typeof preferences.value === 'object'
        )
          await metadata.put({
            ...preferences,
            value: {
              progressFractionDigits: defaultPreferences.progressFractionDigits,
              progressRounding: defaultPreferences.progressRounding,
              ...preferences.value,
            },
          })
        await metadata.put({ key: 'schemaVersion', value: 9 })
      })
    this.version(10)
      .stores({ entities: '&key,resource', metadata: '&key' })
      .upgrade(async (tx) => {
        const metadata = tx.table<Metadata>('metadata')
        if (
          (await metadata.get('initialized')) &&
          (await metadata.get('schemaVersion'))?.value !== 9
        )
          throw problem(503, 'indexeddb-schema-incompatible')
        const entities = tx.table<StoredEntity>('entities')
        const storedResources = (
          await entities.where('resource').equals('resources').toArray()
        ).map((stored) => stored.entity as ResourceMap['resources'])
        for (const resource of storedResources) {
          const key = `masters:${resource.id}`
          if (await entities.get(key)) continue
          const kind =
            resource.kind === 'equipment'
              ? 'machine'
              : resource.kind === 'person'
                ? 'user'
                : 'group'
          await entities.put({
            key,
            resource: 'masters',
            entity: {
              ...resource,
              deletedAt: resource.deletedAt,
              kind: 'resource',
              code: resource.code,
              status: 'published',
              values: {
                resourceType: kind,
                parentId: resource.parentId,
                unit: resource.unit,
                capacity: resource.capacity,
                calendarId: resource.calendarId,
              },
              holidays: [],
              workingWeekdays: [],
              unit: resource.unit,
            },
          })
        }
        await metadata.put({ key: 'schemaVersion', value: 10 })
      })
    this.entities = this.table<StoredEntity, string>('entities')
    this.metadata = this.table<Metadata, string>('metadata')
  }
  async initialize() {
    try {
      await this.open()
      await this.transaction('rw', this.entities, this.metadata, async () => {
        if (await this.metadata.get('initialized')) {
          const schema = (await this.metadata.get('schemaVersion'))?.value
          if (schema !== 9 && schema !== 10)
            throw problem(503, 'indexeddb-schema-incompatible')
          if (schema === 9) {
            const storedResources = (
              await this.entities
                .where('resource')
                .equals('resources')
                .toArray()
            ).map((stored) => stored.entity as ResourceMap['resources'])
            for (const resource of storedResources) {
              const key = `masters:${resource.id}`
              if (await this.entities.get(key)) continue
              const kind =
                resource.kind === 'equipment'
                  ? 'machine'
                  : resource.kind === 'person'
                    ? 'user'
                    : 'group'
              await this.entities.put({
                key,
                resource: 'masters',
                entity: {
                  ...resource,
                  deletedAt: resource.deletedAt,
                  kind: 'resource',
                  code: resource.code,
                  status: 'published',
                  values: {
                    resourceType: kind,
                    parentId: resource.parentId,
                    unit: resource.unit,
                    capacity: resource.capacity,
                    calendarId: resource.calendarId,
                  },
                  holidays: [],
                  workingWeekdays: [],
                  unit: resource.unit,
                },
              })
            }
            await this.metadata.put({ key: 'schemaVersion', value: 10 })
          }
          return
        }
        const seed = seedData()
        for (const resource of resourceNames) {
          await this.entities.bulkPut(
            seed[resource].map((entity) => ({
              key: `${resource}:${entity.id}`,
              resource,
              entity,
            })),
          )
        }
        await this.metadata.bulkPut([
          { key: 'preferences', value: defaultPreferences },
          { key: 'session', value: true },
          { key: 'schemaVersion', value: 9 },
          { key: 'initialized', value: true },
        ])
      })
    } catch (error) {
      if (error instanceof ApiError) throw error
      throw problem(503, 'indexeddb-initialization-failed')
    }
  }
  async read<K extends ResourceName>(
    resource: K,
    id: string,
  ): Promise<ResourceMap[K] | undefined> {
    return (await this.entities.get(`${resource}:${id}`))?.entity as
      ResourceMap[K] | undefined
  }
  async all<K extends ResourceName>(resource: K): Promise<ResourceMap[K][]> {
    return (
      await this.entities.where('resource').equals(resource).toArray()
    ).map((row) => row.entity as ResourceMap[K])
  }
  async put<K extends ResourceName>(
    resource: K,
    entity: ResourceMap[K],
  ): Promise<void> {
    await this.entities.put({
      key: `${resource}:${entity.id}`,
      resource,
      entity,
    })
  }
}
export function touch<T extends Entity>(entity: T): T {
  return {
    ...entity,
    version: entity.version + 1,
    updatedAt: new Date().toISOString(),
  }
}

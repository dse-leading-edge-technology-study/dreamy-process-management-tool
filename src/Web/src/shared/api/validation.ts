import { z } from 'zod'
import type { ResourceMap, ResourceName } from './types'
import { problem } from './errors'

const scalar = z.union([z.string(), z.number().finite(), z.boolean(), z.null()])
const named = z.object({
  name: z.string().trim().min(1),
  names: z.object({ ja: z.string(), en: z.string() }),
  description: z.string(),
})
const ids = z.array(z.string())
const calendar = z.object({
  holidays: z.array(z.iso.date()),
  workingWeekdays: z.array(z.number().int().min(0).max(6)),
  calendarDetails: z
    .object({
      importHolidays: z.boolean(),
      holidayNames: z.record(z.iso.date(), named.shape.names),
      workingDates: z.array(z.iso.date()),
      overtime: z.record(z.iso.date(), z.number().positive().max(24)),
      leave: z.array(
        z.object({
          resourceId: z.string().min(1),
          date: z.iso.date(),
          name: z.string(),
        }),
      ),
    })
    .optional(),
})
const schemas = {
  projects: named.extend({
    code: z.string(),
    customer: z.string(),
    department: z.string().nullable().optional(),
    orderNumbers: ids.optional(),
    productionNumbers: ids.optional(),
    status: z.enum(['inquiry', 'ordered', 'active', 'completed']),
    startDate: z.string(),
    endDate: z.string(),
    ownerId: z.string(),
    memberIds: ids,
    progress: z.number().min(0).max(100),
    calendarId: z.string(),
    tags: ids,
    attributes: z.record(z.string(), scalar),
  }),
  processes: named.extend({
    projectId: z.string(),
    code: z.string(),
    parentId: z.string().nullable(),
    wbsId: z.string().nullable(),
    order: z.number(),
    status: z.enum(['not-started', 'in-progress', 'completed', 'blocked']),
    startDate: z.string(),
    endDate: z.string(),
    actualStartDate: z.string().nullable(),
    actualEndDate: z.string().nullable(),
    fixed: z.boolean(),
    progress: z.number().min(0).max(100),
    effort: z.number().nonnegative().nullable(),
    unit: z.string(),
    resourceIds: ids,
    assigneeIds: ids,
    dependencies: ids,
    milestone: z.boolean(),
    calendarId: z.string(),
    attributes: z.record(z.string(), scalar),
    source: z.enum(['manual', 'generated', 'imported']),
    generationKey: z.string().nullable(),
  }),
  wbs: named.extend({
    projectId: z.string(),
    parentId: z.string().nullable(),
    code: z.string(),
    order: z.number(),
    kind: z.enum(['task', 'milestone', 'deliverable', 'issue']),
    status: z.enum(['open', 'in-progress', 'completed']),
    startDate: z.string().nullable(),
    endDate: z.string().nullable(),
    progress: z.number().min(0).max(100).nullable(),
    assigneeIds: ids,
    processIds: ids,
    comments: ids,
  }),
  resources: named.extend({
    projectId: z.string().nullable(),
    capacity: z.number().nonnegative().nullable(),
    unit: z.string(),
    calendarId: z.string(),
  }),
  masters: named.extend({
    values: z.record(z.string(), scalar),
    ...calendar.shape,
    draft: calendar.partial().optional(),
  }),
  integrations: named.extend({
    mapping: z.record(z.string(), z.string()),
    endpoint: z.string(),
    mappingVersion: z.number().int().positive(),
    hasSecret: z.boolean(),
  }),
}
export function validateEntityShape<K extends ResourceName>(
  resource: K,
  entity: ResourceMap[K],
) {
  const schema = schemas[resource as keyof typeof schemas]
  if (!schema) return
  const result = schema.safeParse(entity)
  if (result.success) return
  const errors: Record<string, string[]> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.map(String).join('.') || 'entity'
    ;(errors[key] ??= []).push(issue.code)
  }
  throw problem(422, 'validation-failed', errors)
}

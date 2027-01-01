import { useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { usePreferences, useSavePreferences } from '../../shared/api'
import type {
  ListFilters,
  ProcessMetadata,
  SearchCondition,
  SavedView,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  Drawer,
  Field,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import {
  hasHierarchy,
  isBaselineCondition,
  type WorkspaceMode,
} from './workspace'
import { ApiFeedback } from './ApiFeedback'
import { getOptionalColumns } from './columns'
import styles from './processes.module.css'

export interface DisplaySettings {
  timeline?: SavedView['timeline']
  columns: string[]
  columnWidths: Record<string, number>
  groupBy: string
  aggregate: 'none' | 'effort' | 'progress' | 'count'
  sorts: { field: string; direction: 'asc' | 'desc' }[]
  expandedIds: string[]
  hierarchy?: SavedView['hierarchy']
}
interface SearchForm {
  search: string
  conjunction: 'and' | 'or'
  conditions: SearchCondition[]
  viewName: string
  groupBy: string
  aggregate: DisplaySettings['aggregate']
  sortField: string
  sortDirection: 'asc' | 'desc'
}
export interface SearchDrawerProps {
  filters: ListFilters
  settings: DisplaySettings
  metadata: ProcessMetadata | undefined
  mode: WorkspaceMode
  onClose: () => void
  onApply: (filters: ListFilters, settings: DisplaySettings) => void
}
export function SearchDrawer({
  filters,
  settings,
  metadata,
  mode,
  onClose,
  onApply,
}: SearchDrawerProps) {
  const { t, i18n } = useTranslation('processes')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const preferences = usePreferences(),
    save = useSavePreferences()
  const [columns, setColumns] = useState(settings.columns)
  const [extraSorts, setExtraSorts] = useState(settings.sorts.slice(1))
  const [viewError, setViewError] = useState('')
  const hierarchyActive = hasHierarchy(settings)
  const baselineSearchable = mode !== 'list' && Boolean(filters.baselineId)
  const initialConditions = filters.conditions ?? []
  const {
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { isDirty },
  } = useForm<SearchForm>({
    defaultValues: {
      search: filters.search ?? '',
      conjunction: filters.conjunction ?? 'and',
      conditions: baselineSearchable
        ? initialConditions
        : initialConditions.filter(
            (condition) => !isBaselineCondition(condition),
          ),
      viewName: '',
      groupBy: settings.groupBy,
      aggregate: settings.aggregate,
      sortField: settings.sorts[0]?.field ?? '',
      sortDirection: settings.sorts[0]?.direction ?? 'asc',
    },
  })
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'conditions',
  })
  const values = useWatch({ control, compute: (values: SearchForm) => values })
  const searchFields = [
    { id: 'name', label: t('name'), type: 'text' },
    { id: 'code', label: t('code'), type: 'text' },
    { id: 'status', label: t('status'), type: 'text' },
    { id: 'progress', label: t('progress'), type: 'number' },
    { id: 'effort', label: t('effort'), type: 'number' },
    { id: 'startDate', label: t('startDate'), type: 'date' },
    { id: 'endDate', label: t('endDate'), type: 'date' },
    ...(metadata?.fields ?? [])
      .filter(
        (field) =>
          field.id === 'dueDate' && field.searchable && field.active !== false,
      )
      .map((field) => ({
        id: field.id,
        label: field.names[locale] || field.names.ja,
        type: field.type,
      })),
    { id: 'hasWarning', label: t('warning'), type: 'boolean' },
    { id: 'isDelayed', label: t('isDelayed'), type: 'boolean' },
    ...(baselineSearchable
      ? [
          {
            id: 'baselineStartDelta',
            label: t('baselineStartDelta'),
            type: 'number',
          },
          {
            id: 'baselineEndDelta',
            label: t('baselineEndDelta'),
            type: 'number',
          },
        ]
      : []),
    ...(metadata?.attributes ?? [])
      .filter((attribute) => attribute.searchable && attribute.active !== false)
      .map((attribute) => ({
        id: `attributes.${attribute.id}`,
        label: attribute.names[locale] || attribute.names.ja,
        type: attribute.type,
      })),
  ]
  const sortFields = [
    ...searchFields.filter(({ id }) => id !== 'isDelayed'),
    ...[
      'dueDate',
      'actualStartDate',
      'actualEndDate',
      'plannedApportionedEffort',
      'barColor',
    ]
      .filter((id) => !searchFields.some((field) => field.id === id))
      .map((id) => ({ id, label: t(id) })),
  ]
  const normalized = (form: SearchForm): ListFilters => ({
    ...filters,
    search: form.search.trim() || undefined,
    conjunction: form.conjunction,
    conditions: baselineSearchable
      ? form.conditions
      : [...form.conditions, ...initialConditions.filter(isBaselineCondition)],
    sort: hierarchyActive ? undefined : form.sortField || undefined,
    direction: hierarchyActive ? undefined : form.sortDirection,
    cursor: undefined,
    sorts:
      hierarchyActive || !form.sortField
        ? []
        : [
            { field: form.sortField, direction: form.sortDirection },
            ...extraSorts.filter((sort) => sort.field),
          ],
  })
  const display = (form: SearchForm): DisplaySettings => ({
    ...settings,
    columns,
    groupBy: form.groupBy,
    aggregate: form.aggregate,
    sorts: !form.sortField
      ? []
      : [
          { field: form.sortField, direction: form.sortDirection },
          ...extraSorts.filter((sort) => sort.field),
        ],
  })
  const apply = handleSubmit((form) => onApply(normalized(form), display(form)))
  const saveView = handleSubmit(async (form) => {
    if (!form.viewName.trim()) {
      setViewError(t('required'))
      return
    }
    if (!preferences.data) return
    const view: SavedView = {
      id: crypto.randomUUID(),
      name: form.viewName.trim(),
      resource: 'processes',
      filters: normalized(form),
      columns,
      mode,
      groupBy: form.groupBy,
      aggregate: form.aggregate,
      columnWidths: settings.columnWidths,
      timeline: settings.timeline,
      expandedIds: settings.expandedIds,
      hierarchy: settings.hierarchy,
      sorts: display(form).sorts,
    }
    try {
      await save.mutateAsync((latest) => ({
        ...latest,
        views: [...latest.views, view],
      }))
      setViewError('')
      reset(form)
    } catch {
      /* mutation state retains the error and all form values */
    }
  })
  return (
    <Drawer
      open
      title={t('search')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('close')}</Button>
          <Button variant="primary" onClick={() => void apply()}>
            {t('apply')}
          </Button>
        </>
      }
    >
      <form onSubmit={apply} noValidate>
        <Controller
          name="search"
          control={control}
          render={({ field }) => (
            <Field
              label={t('name')}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <Controller
          name="conjunction"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('conjunction')}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'and', label: t('and') },
                { value: 'or', label: t('or') },
              ]}
            />
          )}
        />
        {fields.map((condition, index) => {
          const type =
            searchFields.find(
              (field) => field.id === values.conditions[index]?.field,
            )?.type ?? 'text'
          const operators =
            type === 'number' || type === 'date'
              ? ['eq', 'gte', 'lte', 'empty', 'notEmpty']
              : type === 'boolean' || type === 'select'
                ? ['eq', 'empty', 'notEmpty']
                : ['contains', 'eq', 'startsWith', 'empty', 'notEmpty']
          const empty =
            values.conditions[index]?.operator === 'empty' ||
            values.conditions[index]?.operator === 'notEmpty'
          const definition = metadata?.attributes.find(
            (attribute) =>
              `attributes.${attribute.id}` === values.conditions[index]?.field,
          )
          return (
            <div className={styles.condition} key={condition.id}>
              <Controller
                name={`conditions.${index}.field`}
                control={control}
                rules={{ required: t('required') }}
                render={({ field, fieldState }) => (
                  <SelectField
                    label={`${t('field')} ${index + 1}`}
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value)
                      setValue(`conditions.${index}.value`, '')
                      setValue(`conditions.${index}.operator`, 'eq')
                    }}
                    options={searchFields.map((field) => ({
                      value: field.id,
                      label: field.label,
                    }))}
                    error={fieldState.error?.message}
                    required
                  />
                )}
              />
              <Controller
                name={`conditions.${index}.operator`}
                control={control}
                render={({ field }) => (
                  <SelectField
                    label={`${t('operator')} ${index + 1}`}
                    value={field.value}
                    onChange={field.onChange}
                    options={operators.map((operator) => ({
                      value: operator,
                      label: t(operator === 'empty' ? 'emptyValue' : operator),
                    }))}
                  />
                )}
              />
              {!empty && (
                <Controller
                  name={`conditions.${index}.value`}
                  control={control}
                  rules={{
                    validate: (value) =>
                      empty ||
                      (type === 'number'
                        ? (typeof value === 'number' &&
                            Number.isFinite(value)) ||
                          t('invalidNumber')
                        : (value !== '' && value != null) || t('required')),
                  }}
                  render={({ field, fieldState }) =>
                    type === 'boolean' || type === 'select' ? (
                      <SelectField
                        label={`${t('value')} ${index + 1}`}
                        value={String(field.value ?? '')}
                        onChange={(value) =>
                          field.onChange(
                            type === 'boolean' ? value === 'true' : value,
                          )
                        }
                        error={fieldState.error?.message}
                        options={
                          type === 'boolean'
                            ? [
                                { value: 'true', label: t('booleanTrue') },
                                { value: 'false', label: t('booleanFalse') },
                              ]
                            : (definition?.options ?? []).map((option) => ({
                                value: option.code,
                                label: option.names[locale] || option.names.ja,
                              }))
                        }
                      />
                    ) : (
                      <Field
                        key={values.conditions[index]?.field}
                        label={`${t('value')} ${index + 1}`}
                        value={String(field.value ?? '')}
                        onChange={(value) =>
                          field.onChange(
                            type === 'number'
                              ? value === ''
                                ? null
                                : Number(value)
                              : value,
                          )
                        }
                        type={
                          type === 'date'
                            ? 'date'
                            : type === 'number'
                              ? 'number'
                              : 'text'
                        }
                        error={fieldState.error?.message}
                      />
                    )
                  }
                />
              )}
              <Button
                variant="ghost"
                aria-label={`${t('removeCondition')} ${index + 1}`}
                onClick={() => remove(index)}
              >
                −
              </Button>
            </div>
          )
        })}
        <Button
          onClick={() =>
            append({ field: 'name', operator: 'contains', value: '' })
          }
        >
          {t('addCondition')}
        </Button>
        <hr className={styles.separator} />
        <Controller
          name="groupBy"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('group')}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: '', label: t('none') },
                { value: 'status', label: t('status') },
                { value: 'typeCode', label: t('type') },
                { value: 'assigneeIds', label: t('assignees') },
              ]}
            />
          )}
        />
        <Controller
          name="aggregate"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('aggregate')}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'none', label: t('none') },
                { value: 'effort', label: t('sum') },
                { value: 'progress', label: t('average') },
                { value: 'count', label: t('count') },
              ]}
            />
          )}
        />
        <Controller
          name="sortField"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('sort')}
              value={field.value}
              onChange={field.onChange}
              disabled={hierarchyActive}
              options={[
                { value: '', label: t('none') },
                ...sortFields.map((field) => ({
                  value: field.id,
                  label: field.label,
                })),
              ]}
            />
          )}
        />
        <Controller
          name="sortDirection"
          control={control}
          render={({ field }) => (
            <SelectField
              label={t('direction')}
              value={field.value}
              onChange={field.onChange}
              disabled={hierarchyActive}
              options={[
                { value: 'asc', label: t('ascending') },
                { value: 'desc', label: t('descending') },
              ]}
            />
          )}
        />
        {extraSorts.map((sort, index) => (
          <div className={styles.condition} key={index}>
            <SelectField
              label={`${t('sort')} ${index + 2}`}
              value={sort.field}
              onChange={(field) =>
                setExtraSorts((sorts) =>
                  sorts.map((sort, i) =>
                    i === index ? { ...sort, field } : sort,
                  ),
                )
              }
              disabled={hierarchyActive}
              options={sortFields.map((field) => ({
                value: field.id,
                label: field.label,
              }))}
            />
            <SelectField
              label={`${t('direction')} ${index + 2}`}
              value={sort.direction}
              onChange={(direction) =>
                setExtraSorts((sorts) =>
                  sorts.map((sort, i) =>
                    i === index
                      ? {
                          ...sort,
                          direction: direction === 'desc' ? 'desc' : 'asc',
                        }
                      : sort,
                  ),
                )
              }
              disabled={hierarchyActive}
              options={[
                { value: 'asc', label: t('ascending') },
                { value: 'desc', label: t('descending') },
              ]}
            />
            <Button
              onClick={() =>
                setExtraSorts((sorts) =>
                  sorts.filter((_sort, i) => i !== index),
                )
              }
            >
              {t('removeSort')}
            </Button>
          </div>
        ))}
        <Button
          disabled={hierarchyActive}
          disabledReason={t('common:disabledReasons.hierarchy')}
          onClick={() =>
            setExtraSorts((sorts) => [
              ...sorts,
              { field: 'name', direction: 'asc' },
            ])
          }
        >
          {t('addSort')}
        </Button>
        {hierarchyActive && <p role="status">{t('hierarchySort')}</p>}
        <fieldset>
          <legend>{t('columns')}</legend>
          {getOptionalColumns(metadata?.attributes ?? []).map((column) => (
            <CheckboxField
              key={column.id}
              label={column.names?.[locale] || column.names?.ja || t(column.id)}
              checked={columns.includes(column.id)}
              onChange={(checked) =>
                setColumns(
                  checked
                    ? [...columns, column.id]
                    : columns.filter((id) => id !== column.id),
                )
              }
            />
          ))}
        </fieldset>
        <hr className={styles.separator} />
        <Controller
          name="viewName"
          control={control}
          render={({ field }) => (
            <Field
              label={t('viewName')}
              value={field.value}
              onChange={field.onChange}
              error={viewError}
            />
          )}
        />
        <Toolbar>
          <Button
            disabled={!preferences.data}
            disabledReason={t('common:disabledReasons.loading')}
            pending={save.isPending}
            onClick={() => void saveView()}
          >
            {t('saveView')}
          </Button>
          {!isDirty && save.isSuccess && (
            <span role="status">{t('saved')}</span>
          )}
        </Toolbar>
        <ApiFeedback preference error={save.error ?? preferences.error} />
      </form>
    </Drawer>
  )
}

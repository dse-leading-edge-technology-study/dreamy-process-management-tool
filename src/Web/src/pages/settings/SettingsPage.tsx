import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useCollectionPages,
  usePreferences,
  useSavePreferences,
  type Preferences,
} from '../../shared/api'
import { useUnsavedChanges } from '../../shared/hooks/useUnsavedChanges'
import { useTheme } from '../../shared/hooks/useTheme'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import formLayout from '../../shared/ui/form-layout.module.css'
import { namespace } from './messages'

function PreferencesForm({ preferences }: { preferences: Preferences }) {
  const { t, i18n } = useTranslation(namespace)
  const { t: common } = useTranslation('common')
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const save = useSavePreferences()
  const projects = useCollectionPages('projects')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const [draft, setDraft] = useState(preferences)
  const [base, setBase] = useState(preferences)
  const [saved, setSaved] = useState(false)
  const [zoneError, setZoneError] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const dirty = [
    'locale',
    'timeZone',
    'theme',
    'dateFormat',
    'timeFormat',
    'numberFormat',
    'progressFractionDigits',
    'progressRounding',
    'density',
    'processSort',
    'ganttOpening',
    'weekStartsOn',
    'capacityProjectId',
    'capacityChart',
    'capacityAxis',
  ].some(
    (key) => draft[key as keyof Preferences] !== base[key as keyof Preferences],
  )
  const discard = useUnsavedChanges(dirty)
  const change = <K extends keyof Preferences>(
    key: K,
    value: Preferences[K],
  ) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setSaved(false)
    save.reset()
  }
  const timeZones = [
    ...new Set([
      preferences.timeZone,
      'UTC',
      ...Intl.supportedValuesOf('timeZone'),
    ]),
  ].sort()
  const submit = async () => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: draft.timeZone }).format()
      setZoneError(false)
    } catch {
      setZoneError(true)
      return
    }
    try {
      const next = await save.mutateAsync((latest) => ({
        ...latest,
        capacityProjectId:
          draft.capacityProjectId !== base.capacityProjectId
            ? draft.capacityProjectId
            : latest.capacityProjectId,
        capacityChart:
          draft.capacityChart !== base.capacityChart
            ? draft.capacityChart
            : latest.capacityChart,
        capacityAxis:
          draft.capacityAxis !== base.capacityAxis
            ? draft.capacityAxis
            : latest.capacityAxis,
        locale: draft.locale !== base.locale ? draft.locale : latest.locale,
        timeZone:
          draft.timeZone !== base.timeZone ? draft.timeZone : latest.timeZone,
        theme: draft.theme !== base.theme ? draft.theme : latest.theme,
        dateFormat:
          draft.dateFormat !== base.dateFormat
            ? draft.dateFormat
            : latest.dateFormat,
        timeFormat:
          draft.timeFormat !== base.timeFormat
            ? draft.timeFormat
            : latest.timeFormat,
        numberFormat:
          draft.numberFormat !== base.numberFormat
            ? draft.numberFormat
            : latest.numberFormat,
        progressFractionDigits:
          draft.progressFractionDigits !== base.progressFractionDigits
            ? draft.progressFractionDigits
            : latest.progressFractionDigits,
        progressRounding:
          draft.progressRounding !== base.progressRounding
            ? draft.progressRounding
            : latest.progressRounding,
        density:
          draft.density !== base.density ? draft.density : latest.density,
        processSort:
          draft.processSort !== base.processSort
            ? draft.processSort
            : latest.processSort,
        ganttOpening:
          draft.ganttOpening !== base.ganttOpening
            ? draft.ganttOpening
            : latest.ganttOpening,
        weekStartsOn:
          draft.weekStartsOn !== base.weekStartsOn
            ? draft.weekStartsOn
            : latest.weekStartsOn,
      }))
      setDraft(next)
      setBase(next)
      setTheme(next.theme)
      await i18n.changeLanguage(next.locale)
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }
  return (
    <Card>
      <form
        className={formLayout.form}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <fieldset className={formLayout.section}>
          <legend>{t('general')}</legend>
          <SelectField
            native
            label={t('locale')}
            disabled={save.isPending}
            name="locale"
            value={draft.locale}
            onChange={(value) =>
              change('locale', value as Preferences['locale'])
            }
            options={[
              { value: 'ja', label: t('japanese') },
              { value: 'en', label: t('english') },
            ]}
          />
          <SelectField
            native
            label={t('timeZone')}
            disabled={save.isPending}
            name="timeZone"
            value={draft.timeZone}
            onChange={(value) => change('timeZone', value)}
            options={timeZones.map((value) => ({ value, label: value }))}
            error={zoneError ? t('invalidZone') : undefined}
          />
          <SelectField
            native
            label={t('theme')}
            disabled={save.isPending}
            name="theme"
            value={draft.theme}
            onChange={(value) => change('theme', value as Preferences['theme'])}
            options={['light', 'dark', 'system'].map((value) => ({
              value,
              label: t(value),
            }))}
          />
          <SelectField
            native
            label={t('density')}
            disabled={save.isPending}
            name="density"
            value={draft.density}
            onChange={(value) =>
              change('density', value as Preferences['density'])
            }
            options={(['compact', 'standard'] as const).map((value) => ({
              value,
              label: t(value),
            }))}
          />
          <SelectField
            native
            label={t('processSort')}
            name="processSort"
            value={draft.processSort ?? 'hierarchy'}
            onChange={(value) =>
              change(
                'processSort',
                value === 'startDate' || value === 'endDate'
                  ? value
                  : undefined,
              )
            }
            disabled={save.isPending}
            options={[
              { value: 'hierarchy', label: t('hierarchy') },
              { value: 'startDate', label: t('startDate') },
              { value: 'endDate', label: t('endDate') },
            ]}
          />
          <SelectField
            native
            label={t('ganttOpening')}
            name="ganttOpening"
            value={draft.ganttOpening ?? 'today'}
            onChange={(value) =>
              change(
                'ganttOpening',
                value === 'start' || value === 'previous' ? value : undefined,
              )
            }
            disabled={save.isPending}
            options={[
              { value: 'today', label: t('today') },
              { value: 'start', label: t('projectStart') },
              { value: 'previous', label: t('previous') },
            ]}
          />
        </fieldset>
        <fieldset className={formLayout.section}>
          <legend>{t('formats')}</legend>
          <SelectField
            native
            label={t('dateFormat')}
            disabled={save.isPending}
            name="dateFormat"
            value={draft.dateFormat}
            onChange={(value) =>
              change('dateFormat', value as Preferences['dateFormat'])
            }
            options={['yyyy-MM-dd', 'dd/MM/yyyy', 'MM/dd/yyyy'].map(
              (value) => ({ value, label: value }),
            )}
          />
          <SelectField
            native
            label={t('timeFormat')}
            disabled={save.isPending}
            name="timeFormat"
            value={draft.timeFormat}
            onChange={(value) =>
              change('timeFormat', value as Preferences['timeFormat'])
            }
            options={[
              { value: 'HH:mm', label: t('time24') },
              { value: 'h:mm a', label: t('time12') },
            ]}
          />
          <SelectField
            native
            label={t('numberFormat')}
            disabled={save.isPending}
            name="numberFormat"
            value={draft.numberFormat}
            onChange={(value) =>
              change('numberFormat', value as Preferences['numberFormat'])
            }
            options={(['ja', 'en'] as const).map((value) => ({
              value,
              label: `${t(value === 'ja' ? 'japanese' : 'english')} (${new Intl.NumberFormat(value).format(1234.5)})`,
            }))}
          />
          <SelectField
            native
            label={t('weekStart')}
            disabled={save.isPending}
            name="weekStartsOn"
            value={String(draft.weekStartsOn)}
            onChange={(value) => change('weekStartsOn', Number(value) as 0 | 1)}
            options={[
              { value: '1', label: t('monday') },
              { value: '0', label: t('sunday') },
            ]}
          />
          <SelectField
            native
            label={t('progressFractionDigits')}
            disabled={save.isPending}
            name="progressFractionDigits"
            value={String(draft.progressFractionDigits ?? 1)}
            onChange={(value) =>
              change('progressFractionDigits', Number(value) as 0 | 1 | 2)
            }
            options={[0, 1, 2].map((value) => ({
              value: String(value),
              label: t('fractionDigits', { count: value }),
            }))}
          />
          <SelectField
            native
            label={t('progressRounding')}
            disabled={save.isPending}
            name="progressRounding"
            value={draft.progressRounding ?? 'round'}
            onChange={(value) =>
              change(
                'progressRounding',
                value as Preferences['progressRounding'],
              )
            }
            options={[
              { value: 'round', label: t('round') },
              { value: 'truncate', label: t('truncate') },
            ]}
          />
        </fieldset>
        <fieldset className={formLayout.section}>
          <legend>{t('capacityDefaults')}</legend>
          {projects.isError ? (
            <ErrorState onRetry={() => void projects.refetch()} />
          ) : projects.isPending ? (
            <p role="status">{t('loading')}</p>
          ) : (
            <SelectField
              native
              label={t('capacityScope')}
              name="capacityProjectId"
              value={draft.capacityProjectId ?? ''}
              onChange={(value) =>
                change('capacityProjectId', value || undefined)
              }
              disabled={save.isPending}
              options={[
                { value: '', label: t('allProjects') },
                ...(draft.capacityProjectId &&
                !projects.data.some(
                  (project) => project.id === draft.capacityProjectId,
                )
                  ? [
                      {
                        value: draft.capacityProjectId,
                        label: t('unavailableProject'),
                        disabled: true,
                      },
                    ]
                  : []),
                ...projects.data.map((project) => ({
                  value: project.id,
                  label: `${project.code} · ${project.names?.[locale] || project.name}`,
                })),
              ]}
            />
          )}
          <SelectField
            native
            label={t('capacityChart')}
            name="capacityChart"
            value={draft.capacityChart ?? 'effort'}
            onChange={(value) =>
              change('capacityChart', value === 'ratio' ? value : undefined)
            }
            disabled={save.isPending}
            options={[
              { value: 'effort', label: t('effortChart') },
              { value: 'ratio', label: t('ratioChart') },
            ]}
          />
          <SelectField
            native
            label={t('capacityAxis')}
            name="capacityAxis"
            value={draft.capacityAxis ?? 'resource'}
            onChange={(value) =>
              change('capacityAxis', value === 'shared' ? value : undefined)
            }
            disabled={save.isPending}
            options={[
              { value: 'resource', label: t('perResource') },
              { value: 'shared', label: t('sharedAxis') },
            ]}
          />
        </fieldset>
        {save.isError && <ErrorState title={t('error')} />}
        {saved && <p role="status">{t('saved')}</p>}
        <Toolbar className={formLayout.actions}>
          <Button
            disabled={save.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              if (dirty) setConfirmCancel(true)
              else navigate('/projects')
            }}
          >
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            pending={save.isPending}
            disabled={!dirty}
            disabledReason={t('common:disabledReasons.unchanged')}
          >
            {t(save.isPending ? 'saving' : 'save')}
          </Button>
        </Toolbar>
      </form>
      <ConfirmDialog
        title={common('discardTitle')}
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => {
          discard()
          setDraft(preferences)
          navigate('/projects')
        }}
        confirmLabel={common('discard')}
        cancelLabel={common('keepEditing')}
        danger
      >
        {common('discardDescription')}
      </ConfirmDialog>
    </Card>
  )
}

export default function SettingsPage() {
  const { t } = useTranslation(namespace)
  const preferences = usePreferences()
  return (
    <>
      <PageHeader title={t('title')} />
      {preferences.isPending ? (
        <EmptyState title={t('loading')} />
      ) : preferences.isError ? (
        <ErrorState onRetry={() => void preferences.refetch()} />
      ) : (
        <PreferencesForm preferences={preferences.data} />
      )}
    </>
  )
}

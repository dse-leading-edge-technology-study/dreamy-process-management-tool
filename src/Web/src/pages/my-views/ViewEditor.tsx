import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import {
  useSavePreferences,
  type MyView,
  type MyViewPanel,
} from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, Dialog, Field, IconButton, SelectField } from '../../shared/ui'
import styles from './myViews.module.css'

const available: MyViewPanel[] = [
  'processes',
  'warnings',
  'load',
  'contributors',
]

export function ViewEditor({
  initial,
  saved,
  onClose,
  onSaved,
}: {
  initial: MyView
  saved: MyView[]
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const { t } = useTranslation('myViews')
  const [baseline] = useState(() =>
    saved.find((item) => item.id === initial.id),
  )
  const [name, setName] = useState(initial.name)
  const nameField = useRef<HTMLInputElement>(null)
  const [attempted, setAttempted] = useState(false)
  const [columns, setColumns] = useState(initial.columns)
  const [panels, setPanels] = useState(initial.panels)
  const mutation = useSavePreferences()
  const trimmed = name.trim()
  const duplicate = (item: MyView) =>
    item.id !== initial.id && item.name === trimmed
  const error = !trimmed
    ? t('required')
    : saved.some(duplicate)
      ? t('duplicate')
      : undefined
  const move = (index: number, delta: number) => {
    const next = [...panels]
    next.splice(index + delta, 0, ...next.splice(index, 1))
    setPanels(next)
  }
  const save = async () => {
    setAttempted(true)
    if (error) {
      nameField.current?.focus()
      return
    }
    if (!panels.length || mutation.isPending) return
    const id = initial.id || crypto.randomUUID()
    const item = {
      ...initial,
      id,
      name: trimmed,
      columns,
      panels,
      resourceId:
        panels.includes('load') || panels.includes('contributors')
          ? initial.resourceId
          : '',
    }
    try {
      await mutation.mutateAsync((latest) => {
        const items = latest.myViews?.items ?? []
        if (items.some(duplicate)) throw new Error('Duplicate view')
        // A 412 retry may bring back a concurrent edit of this same layout.
        if (
          baseline &&
          JSON.stringify(items.find((view) => view.id === id)) !==
            JSON.stringify(baseline)
        )
          throw new Error('View changed')
        return {
          ...latest,
          myViews: {
            activeId: id,
            items: [...items.filter((view) => view.id !== id), item],
          },
        }
      })
      onSaved(id)
    } catch {
      /* The dialog keeps the draft and displays the mutation error. */
    }
  }
  return (
    <Dialog
      open
      title={t(initial.id ? 'edit' : 'create')}
      onClose={onClose}
      dirty={
        initial.name !== name ||
        initial.columns !== columns ||
        initial.panels !== panels
      }
      pending={mutation.isPending}
      footer={
        <>
          {mutation.isError && <span role="alert">{t('failed')}</span>}
          <Button
            pending={mutation.isPending}
            onClick={() => void save()}
            variant="primary"
            disabled={!panels.length}
            disabledReason={t('needPanel')}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <div className={styles.editor}>
        <Field
          ref={nameField}
          label={t('name')}
          required
          value={name}
          onChange={setName}
          error={attempted ? error : undefined}
          disabled={mutation.isPending}
        />
        <SelectField
          label={t('layout')}
          value={String(columns)}
          disabled={mutation.isPending}
          options={[
            { value: '1', label: t('single') },
            { value: '2', label: t('double') },
          ]}
          onChange={(value) => setColumns(value === '1' ? 1 : 2)}
        />
        <fieldset disabled={mutation.isPending} className={styles.order}>
          {panels.map((panel, index) => {
            const label = t(panel)
            return (
              <div key={panel} className={styles.row}>
                <strong>{label}</strong>
                {index > 0 && (
                  <IconButton
                    label={t('up', { panel: label })}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={16} />
                  </IconButton>
                )}
                {index + 1 < panels.length && (
                  <IconButton
                    label={t('down', { panel: label })}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={16} />
                  </IconButton>
                )}
                <IconButton
                  label={t('remove', { panel: label })}
                  onClick={() =>
                    setPanels(panels.filter((item) => item !== panel))
                  }
                >
                  <X size={16} />
                </IconButton>
              </div>
            )
          })}
          {panels.length === 0 && <p role="alert">{t('needPanel')}</p>}
          <div className={styles.row}>
            {available
              .filter((item) => !panels.includes(item))
              .map((item) => (
                <Button key={item} onClick={() => setPanels([...panels, item])}>
                  {t('add', { panel: t(item) })}
                </Button>
              ))}
          </div>
        </fieldset>
        <p>{t('saveConditions')}</p>
      </div>
    </Dialog>
  )
}

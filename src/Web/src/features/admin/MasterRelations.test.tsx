import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { i18n } from '../../shared/i18n'
import type {
  Master,
  TemplateChild,
  MasterResourceRelation,
} from '../../shared/api'
import {
  TemplateChildrenEditor,
  ResourceRelationsEditor,
} from './MasterRelations'

afterEach(cleanup)
const template = {
  id: 'child-template',
  names: { ja: '子', en: 'Child template' },
  inputDefinitions: [{ id: 'output', names: { ja: '出力', en: 'Output' } }],
} as Master
it('edits typed template relationships, field mappings, quantity and order', async () => {
  await i18n.changeLanguage('en')
  const changed = vi.fn()
  function Harness() {
    const [rows, setRows] = useState<TemplateChild[]>([])
    return (
      <TemplateChildrenEditor
        children={rows}
        templates={[template]}
        sourceFields={[{ id: 'input', names: { ja: '入力', en: 'Input' } }]}
        disabled={false}
        onChange={(value) => {
          changed(value)
          setRows(value)
        }}
      />
    )
  }
  render(<Harness />)
  fireEvent.click(
    screen.getByRole('button', { name: 'Add child relationship' }),
  )
  fireEvent.change(screen.getByLabelText(/Child template 1/), {
    target: { value: 'child-template' },
  })
  fireEvent.change(screen.getByLabelText('Relationship 1'), {
    target: { value: 'reference' },
  })
  fireEvent.change(screen.getByLabelText('Source field 1'), {
    target: { value: 'input' },
  })
  fireEvent.change(screen.getByLabelText('Target field 1'), {
    target: { value: 'output' },
  })
  fireEvent.change(screen.getByLabelText('Quantity 1'), {
    target: { value: '2' },
  })
  expect(changed.mock.lastCall![0][0]).toMatchObject({
    templateId: 'child-template',
    relationship: 'reference',
    sourceField: 'input',
    targetField: 'output',
    quantity: 2,
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Add child relationship' }),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Move relationship up 2' }),
  )
  expect(changed.mock.lastCall![0][1].templateId).toBe('child-template')
  fireEvent.click(screen.getByRole('button', { name: 'Remove relationship 1' }))
  expect(changed.mock.lastCall![0]).toHaveLength(1)
})
it('edits typed inclusion and concurrent user memberships using authorized candidates', async () => {
  await i18n.changeLanguage('en')
  const changed = vi.fn()
  function Harness() {
    const [rows, setRows] = useState<MasterResourceRelation[]>([])
    return (
      <ResourceRelationsEditor
        relations={rows}
        resources={[
          {
            id: 'team1',
            name: 'Assembly',
            names: { ja: '組立', en: 'Assembly' },
          },
        ]}
        users={[{ id: 'worker1', name: 'Worker' }]}
        disabled={false}
        onChange={(value) => {
          changed(value)
          setRows(value)
        }}
      />
    )
  }
  render(<Harness />)
  fireEvent.click(
    screen.getByRole('button', { name: 'Add resource relationship' }),
  )
  fireEvent.change(screen.getByLabelText(/Resource 1/), {
    target: { value: 'team1' },
  })
  fireEvent.change(screen.getByLabelText('Membership type 1'), {
    target: { value: 'concurrent' },
  })
  fireEvent.change(screen.getByLabelText('Member user 1'), {
    target: { value: 'worker1' },
  })
  expect(changed.mock.lastCall![0][0]).toMatchObject({
    kind: 'concurrent',
    targetResourceId: 'team1',
    userId: 'worker1',
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove resource relationship 1' }),
  )
  expect(changed.mock.lastCall![0]).toEqual([])
})

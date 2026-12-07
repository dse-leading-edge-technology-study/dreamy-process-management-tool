import { useState } from 'react'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { FieldDefinition } from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import { AttributeDefinitions } from './AttributeDefinitions'
import * as messages from './messages'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)

it.each([
  {
    language: 'ja',
    addFieldLabel: '属性を追加',
    fieldTypeLabel: '型',
    options: ['文字列', '数値', '真偽値', '日付', '選択肢'],
  },
  {
    language: 'en',
    addFieldLabel: 'Add attribute',
    fieldTypeLabel: 'Type',
    options: ['Text', 'Number', 'Boolean', 'Date', 'Options'],
  },
])(
  'shows localized attribute type names in $language',
  async ({ language, addFieldLabel, fieldTypeLabel, options }) => {
    await i18n.changeLanguage(language)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: addFieldLabel }))
    const fieldType = screen.getByLabelText(new RegExp(`^${fieldTypeLabel}`))
    expect(
      within(fieldType)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(options)
  },
)

function Harness() {
  const [definitions, setDefinitions] = useState<FieldDefinition[]>([])
  return (
    <>
      <AttributeDefinitions
        definitions={definitions}
        onChange={setDefinitions}
        disabled={false}
      />
      <output data-testid="definitions">{JSON.stringify(definitions)}</output>
    </>
  )
}

it('edits common attribute identity, constraints, localized options, and order without losing values', async () => {
  await i18n.changeLanguage('en')
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: 'Add attribute' }))
  fireEvent.change(screen.getByLabelText(/Attribute ID/), {
    target: { value: 'length' },
  })
  fireEvent.change(screen.getByLabelText(/Japanese name/), {
    target: { value: '長さ' },
  })
  fireEvent.change(screen.getByLabelText('English name'), {
    target: { value: 'Length' },
  })
  fireEvent.change(screen.getByLabelText(/Type/), {
    target: { value: 'number' },
  })
  fireEvent.change(screen.getByLabelText('Decimal precision'), {
    target: { value: '2' },
  })
  fireEvent.change(screen.getByLabelText('Maximum length'), {
    target: { value: '20' },
  })
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'm' } })
  fireEvent.change(screen.getByLabelText('Minimum'), {
    target: { value: '-100' },
  })
  fireEvent.change(screen.getByLabelText('Maximum'), {
    target: { value: '1000' },
  })
  fireEvent.change(screen.getByLabelText('Default value'), {
    target: { value: '-2.5' },
  })
  fireEvent.change(screen.getByLabelText('Validation expression'), {
    target: { value: 'value < limit' },
  })
  fireEvent.change(screen.getByLabelText('Reference master'), {
    target: { value: 'units' },
  })
  fireEvent.change(screen.getByLabelText('Valid from'), {
    target: { value: '2026-11-26' },
  })
  fireEvent.change(screen.getByLabelText('Valid to'), {
    target: { value: '2027-11-26' },
  })
  fireEvent.click(screen.getByLabelText('Required'))
  fireEvent.click(screen.getByLabelText('Editable'))
  fireEvent.click(screen.getByLabelText('Searchable'))
  fireEvent.change(screen.getByLabelText('Active'), {
    target: { value: 'false' },
  })
  fireEvent.change(screen.getByLabelText('Excel importable'), {
    target: { value: 'true' },
  })
  fireEvent.change(screen.getByLabelText('Excel exportable'), {
    target: { value: 'false' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add attribute' }))
  const second = screen.getByRole('group', { name: 'Attribute ID 2' })
  fireEvent.change(within(second).getByLabelText(/Attribute ID/), {
    target: { value: 'kind' },
  })
  fireEvent.change(within(second).getByLabelText(/Japanese name/), {
    target: { value: '種類' },
  })
  fireEvent.change(within(second).getByLabelText(/Type/), {
    target: { value: 'select' },
  })
  fireEvent.click(within(second).getByRole('button', { name: 'Add attribute' }))
  const options = within(second).getByRole('group', { name: 'Options' })
  fireEvent.change(within(options).getByLabelText(/Common code/), {
    target: { value: 'a' },
  })
  fireEvent.change(within(options).getByLabelText(/Japanese name/), {
    target: { value: '種別 A' },
  })
  fireEvent.change(within(options).getByLabelText('English name'), {
    target: { value: 'Type A' },
  })
  fireEvent.change(within(second).getByLabelText('Default value'), {
    target: { value: 'a' },
  })
  fireEvent.click(within(second).getByRole('button', { name: 'Move up' }))
  let values = JSON.parse(screen.getByTestId('definitions').textContent!)
  expect(values[0]).toMatchObject({
    id: 'kind',
    defaultValue: 'a',
    options: [{ code: 'a', names: { ja: '種別 A', en: 'Type A' } }],
  })
  expect(values[1]).toMatchObject({
    id: 'length',
    precision: 2,
    minimum: -100,
    maximum: 1000,
    defaultValue: '-2.5',
    required: true,
    editable: false,
    searchable: false,
    active: false,
    excelImportable: true,
    excelExportable: false,
  })
  const first = screen.getByRole('group', { name: '種類 1' })
  fireEvent.click(within(first).getByRole('button', { name: 'Move down' }))
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Remove attribute' }).at(-1)!,
  )
  values = JSON.parse(screen.getByTestId('definitions').textContent!)
  expect(values[1].options).toEqual([])
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Remove attribute' }).at(-1)!,
  )
  expect(
    JSON.parse(screen.getByTestId('definitions').textContent!),
  ).toHaveLength(1)
})

it('chooses project targets and the per-attribute copy setting only for attribute masters', async () => {
  await i18n.changeLanguage('ja')
  function TargetHarness() {
    const [definitions, setDefinitions] = useState<FieldDefinition[]>([])
    return (
      <>
        <AttributeDefinitions
          definitions={definitions}
          onChange={setDefinitions}
          disabled={false}
          targetSelectable
        />
        <output data-testid="definitions">{JSON.stringify(definitions)}</output>
      </>
    )
  }
  render(<TargetHarness />)
  fireEvent.click(screen.getByRole('button', { name: '属性を追加' }))
  const target = screen.getByLabelText(/^対象/)
  expect(target).toHaveValue('process')
  const copy = /工程を作成したときに案件の値をコピーする/
  expect(screen.queryByLabelText(copy)).not.toBeInTheDocument()
  fireEvent.change(target, { target: { value: 'project' } })
  expect(screen.getByLabelText(copy)).toBeChecked()
  fireEvent.click(screen.getByLabelText(copy))
  expect(
    JSON.parse(screen.getByTestId('definitions').textContent!)[0],
  ).toMatchObject({ target: 'project', copyToProcess: false })
})

it('hides the target choice outside attribute masters', () => {
  render(<Harness />)
  fireEvent.click(
    screen.getByRole('button', { name: /^(属性を追加|Add attribute)$/ }),
  )
  expect(screen.getByLabelText(/^(属性 ID|Attribute ID)/)).toBeVisible()
  expect(screen.queryByLabelText(/^(対象|Target)/)).not.toBeInTheDocument()
})

it('warns when a published attribute is moved to another target', async () => {
  await i18n.changeLanguage('ja')
  const published: FieldDefinition = {
    id: 'model',
    names: { ja: '型式', en: 'Model' },
    type: 'text',
    required: false,
    editable: true,
    searchable: true,
    defaultValue: null,
  }
  function PublishedHarness() {
    const [definitions, setDefinitions] = useState([published])
    return (
      <AttributeDefinitions
        definitions={definitions}
        onChange={setDefinitions}
        disabled={false}
        targetSelectable
        publishedDefinitions={[published]}
      />
    )
  }
  render(<PublishedHarness />)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/^対象/), {
    target: { value: 'project' },
  })
  expect(screen.getByRole('alert')).toHaveTextContent(
    '公開済みの属性の対象は変更できません',
  )
  fireEvent.click(screen.getByRole('button', { name: '属性を追加' }))
  const rows = screen.getAllByLabelText(/^対象/)
  fireEvent.change(screen.getAllByLabelText(/^属性 ID/)[1], {
    target: { value: 'model' },
  })
  fireEvent.change(rows[0], { target: { value: 'process' } })
  fireEvent.change(rows[1], { target: { value: 'project' } })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

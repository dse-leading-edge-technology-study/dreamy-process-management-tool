import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  Button,
  Card,
  CheckboxField,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  FilterBar,
  IconButton,
  ListPageHeader,
  MoreMenu,
  PageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
  Toolbar,
} from './index'

describe('controlled foundation components', () => {
  it('explains unavailable actions on keyboard focus and hover without activating them', async () => {
    const click = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(
      <Button disabled disabledReason="Select a process first" onClick={click}>
        Edit process
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Edit process' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('Select a process first')
    await user.tab()
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Select a process first',
    )
    await user.keyboard('{Enter} ')
    expect(click).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.hover(button.parentElement!)
    expect(screen.getByRole('tooltip')).toBeVisible()
    await user.unhover(button.parentElement!)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    rerender(
      <Button disabledReason="Select a process first" onClick={click}>
        Edit process
      </Button>,
    )
    expect(
      screen.getByRole('button', { name: 'Edit process' }),
    ).not.toHaveAccessibleDescription()
    await user.click(screen.getByRole('button', { name: 'Edit process' }))
    expect(click).toHaveBeenCalledOnce()
  })
  it('explains pending actions even when no selection reason is provided', async () => {
    render(<Button pending>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(
      '処理中です。完了するまでお待ちください。',
    )
  })
  it('supports native selects and labelled text/checkbox values', async () => {
    const select = vi.fn(),
      text = vi.fn(),
      check = vi.fn()
    render(
      <>
        <SelectField
          native
          label="Language"
          name="locale"
          value="ja"
          onChange={select}
          options={[
            { value: 'ja', label: '日本語' },
            { value: 'en', label: 'English' },
          ]}
        />
        <TextAreaField
          label="Notes"
          value=""
          onChange={text}
          error="Missing"
          required
        />
        <CheckboxField label="Enabled" checked={false} onChange={check} />
      </>,
    )
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'en')
    await userEvent.type(screen.getByRole('textbox', { name: 'Notes' }), 'x')
    await userEvent.click(screen.getByLabelText('Enabled'))
    expect(select).toHaveBeenCalledWith('en')
    expect(text).toHaveBeenCalledWith('x')
    expect(check).toHaveBeenCalledWith(true)
    expect(
      screen.getByRole('textbox', { name: 'Notes' }),
    ).toHaveAccessibleDescription('Missing')
  })
  it('sorts numerically, toggles visible selection, and invokes a semantic row action', async () => {
    const select = vi.fn(),
      click = vi.fn()
    const rows = [
      { id: 'a', name: 'A', amount: 10 },
      { id: 'b', name: 'B', amount: 2 },
    ]
    render(
      <DataTable
        tableId="test"
        rows={rows}
        rowKey={(row) => row.id}
        columns={[
          { key: 'name', label: 'Name', render: (row) => row.name },
          {
            key: 'amount',
            label: 'Amount',
            kind: 'number',
            sortable: true,
          },
        ]}
        selectedIds={['a', 'hidden']}
        onSelectionChange={select}
        onRowClick={click}
        caption="Records"
      />,
    )
    expect(screen.getByRole('button', { name: /Amount/ })).toHaveStyle({
      textAlign: 'right',
    })
    await userEvent.click(screen.getByRole('button', { name: /Amount/ }))
    expect(
      within(screen.getAllByRole('row')[1]).getByRole('button', { name: 'B' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('checkbox', { name: 'すべて選択' }))
    expect(select).toHaveBeenLastCalledWith(['a', 'hidden', 'b'])
    await userEvent.click(screen.getByRole('checkbox', { name: 'aを選択' }))
    expect(select).toHaveBeenLastCalledWith(['hidden'])
    await userEvent.click(screen.getByRole('button', { name: 'A' }))
    expect(click).toHaveBeenCalledWith(rows[0])
    await userEvent.click(screen.getByRole('button', { name: /Amount/ }))
    expect(
      within(screen.getAllByRole('row')[1]).getByRole('button', { name: 'A' }),
    ).toBeVisible()
  })
  it('right-aligns clickable numeric values in the first column', () => {
    render(
      <DataTable
        tableId="test"
        rows={[
          { id: 'a', version: 2 },
          { id: 'b', version: 10 },
        ]}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'version',
            label: 'Version',
            kind: 'number',
            render: (row) => String(row.version),
          },
        ]}
        onRowClick={() => {}}
      />,
    )

    expect(screen.getByRole('button', { name: '2' })).toHaveStyle({
      textAlign: 'right',
    })
  })
  it('exposes semantic column kinds and a fixed selection column', () => {
    render(
      <DataTable
        tableId="test"
        rows={[{ id: 'a', name: 'A', progress: 10 }]}
        rowKey={(row) => row.id}
        columns={[
          { key: 'name', label: 'Name', kind: 'name' },
          { key: 'progress', label: 'Progress', kind: 'number' },
          { key: 'actions', label: 'Actions', kind: 'actions' },
        ]}
        onSelectionChange={() => {}}
      />,
    )
    expect(screen.getByRole('columnheader', { name: 'Name' })).toHaveAttribute(
      'data-kind',
      'name',
    )
    expect(
      screen.getByRole('columnheader', { name: 'Progress' }),
    ).toHaveAttribute('data-kind', 'number')
    expect(
      screen.getByRole('columnheader', { name: 'Actions' }),
    ).toHaveAttribute('data-kind', 'actions')
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute(
      'data-kind',
      'selection',
    )
  })
  it('keeps fixed column widths and gives the leftover width to the growing column', () => {
    render(
      <DataTable
        tableId="test"
        rows={[{ id: 'a', code: 'A-1', name: 'A' }]}
        rowKey={(row) => row.id}
        columns={[
          { key: 'code', label: 'Code', kind: 'code', width: 110 },
          { key: 'name', label: 'Name', kind: 'name', width: 240, grow: true },
        ]}
        onSelectionChange={() => {}}
      />,
    )
    const code = screen.getByRole('columnheader', { name: 'Code' })
    const name = screen.getByRole('columnheader', { name: 'Name' })
    expect(code).not.toHaveAttribute('data-grow')
    expect(code.style.width).toBe('110px')
    expect(name).toHaveAttribute('data-grow', 'true')
    expect(name.style.width).toBe('')
    expect(name.style.minWidth).toBe('240px')
    expect(screen.getByRole('cell', { name: 'A' })).toHaveAttribute(
      'data-grow',
      'true',
    )
  })
  it('shows a sort indicator only on the active column and supports keyboard sorting', async () => {
    const user = userEvent.setup()
    render(
      <DataTable
        tableId="test"
        rows={[
          { id: 'b', amount: 2 },
          { id: 'a', amount: 10 },
        ]}
        rowKey={(row) => row.id}
        columns={[
          { key: 'id', label: 'ID', sortable: true },
          { key: 'amount', label: 'Amount', sortable: true },
          { key: 'other', label: 'Other' },
        ]}
      />,
    )
    const id = screen.getByRole('button', { name: 'ID' })
    const amount = screen.getByRole('button', { name: 'Amount' })
    const idHeader = screen.getByRole('columnheader', { name: 'ID' })
    const amountHeader = screen.getByRole('columnheader', { name: 'Amount' })
    expect(id).toHaveTextContent(/^ID$/)
    expect(amount).toHaveTextContent(/^Amount$/)
    expect(idHeader).not.toHaveAttribute('aria-sort')
    expect(amountHeader).not.toHaveAttribute('aria-sort')
    expect(
      screen.getByRole('columnheader', { name: 'Other' }),
    ).not.toHaveAttribute('aria-sort')

    await user.tab()
    expect(id).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(id).toHaveTextContent('ID ▲')
    expect(idHeader).toHaveAttribute('aria-sort', 'ascending')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('a')
    await user.keyboard(' ')
    expect(id).toHaveTextContent('ID ▼')
    expect(idHeader).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('b')

    await user.click(amount)
    expect(id).toHaveTextContent(/^ID$/)
    expect(idHeader).not.toHaveAttribute('aria-sort')
    expect(amount).toHaveTextContent('Amount ▲')
    expect(amountHeader).toHaveAttribute('aria-sort', 'ascending')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('b')
  })
  it('deselects all while preserving offscreen selections and renders empty tables', async () => {
    const change = vi.fn()
    const { rerender } = render(
      <DataTable
        tableId="test"
        rows={[{ id: 'a' }]}
        rowKey={(row) => row.id}
        columns={[{ key: 'id', label: 'ID' }]}
        selectedIds={['a', 'hidden']}
        onSelectionChange={change}
      />,
    )
    await userEvent.click(screen.getByRole('checkbox', { name: 'すべて選択' }))
    expect(change).toHaveBeenCalledWith(['hidden'])
    rerender(
      <DataTable
        tableId="test"
        rows={[]}
        rowKey={(row: { id: string }) => row.id}
        columns={[{ key: 'id', label: 'ID' }]}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      '該当するデータがありません',
    )
  })
  it('uses supplied row labels for accessible selection without changing selected IDs', async () => {
    const change = vi.fn()
    const rows = [{ id: 'opaque-1', name: 'Readable name' }]
    render(
      <DataTable
        tableId="test"
        rows={rows}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.name}
        columns={[{ key: 'name', label: 'Name' }]}
        onSelectionChange={change}
      />,
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Readable nameを選択' }),
    )
    expect(change).toHaveBeenCalledWith(['opaque-1'])
    expect(
      screen.queryByRole('checkbox', { name: 'opaque-1を選択' }),
    ).not.toBeInTheDocument()
  })
  it('dismisses a clean drawer and prevents dismissing a pending confirmation', async () => {
    const close = vi.fn(),
      confirm = vi.fn()
    const { rerender } = render(
      <Drawer
        title="Details"
        open
        onClose={close}
        footer={<Button>Save</Button>}
      >
        Content
      </Drawer>,
    )
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(close).toHaveBeenCalledOnce()
    rerender(
      <ConfirmDialog
        title="Delete"
        open
        onClose={close}
        onConfirm={confirm}
        pending
      >
        Record
      </ConfirmDialog>,
    )
    await userEvent.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: '確認' })).toBeDisabled()
    rerender(
      <ConfirmDialog title="Delete" open onClose={close} onConfirm={confirm}>
        Record
      </ConfirmDialog>,
    )
    await userEvent.click(screen.getByRole('button', { name: '確認' }))
    expect(confirm).toHaveBeenCalledOnce()
  })
  it('provides states, badges, names, and composed page regions without product copy', async () => {
    const retry = vi.fn()
    render(
      <>
        <PageHeader
          title="Work"
          subtitle="Project"
          actions={<IconButton label="Add">+</IconButton>}
        >
          <Toolbar>
            <Button size="compact">Filter</Button>
          </Toolbar>
        </PageHeader>
        <Card
          title="Summary"
          actions={<Button size="standard">Refresh</Button>}
        >
          <StatusBadge status="completed" />
          <StatusBadge status="warning" />
          <StatusBadge status="failed" />
          <StatusBadge status="custom" label="Custom" />
        </Card>
        <EmptyState description="Nothing" action={<Button>Create</Button>} />
        <ErrorState onRetry={retry} />
      </>,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Work')
    expect(screen.getByRole('button', { name: 'Add' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(screen.getByText('完了')).toBeVisible()
    expect(screen.getByText('Custom')).toBeVisible()
  })
  it('respects disabled options and preserves labels/errors in native and Aria selectors', async () => {
    const change = vi.fn()
    render(
      <>
        <SelectField
          native
          id="native"
          required
          label="Type"
          error="Choose a type"
          value=""
          onChange={change}
          placeholder="Choose"
          options={[{ value: 'a', label: 'A', disabled: true }]}
        />
        <SelectField
          label="Kind"
          value="b"
          onChange={change}
          error="Invalid kind"
          options={[
            { value: 'a', label: 'A', disabled: true },
            { value: 'b', label: 'B' },
          ]}
        />
        <Field
          id="fixed"
          label="Date"
          type="date"
          value="2026-11-03"
          onChange={change}
          required
          disabled
        />
        <TextAreaField
          id="notes"
          label="Read only"
          value="Note"
          onChange={change}
          readOnly
        />
      </>,
    )
    expect(
      screen.getByRole('combobox', { name: 'Type' }),
    ).toHaveAccessibleDescription('Choose a type')
    expect(screen.getByRole('option', { name: 'A' })).toBeDisabled()
    expect(screen.getByLabelText(/Date/)).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Kind/ }))
    expect(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'A' }),
    ).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    expect(
      screen.getByRole('button', { name: /Kind/ }),
    ).toHaveAccessibleDescription('Invalid kind')
  })
  it('synchronizes pane scroll and sorts nullable derived values without losing table semantics', async () => {
    const scroll = vi.fn()
    const { container } = render(
      <DataTable
        tableId="test"
        scrollTop={50}
        scrollLeft={30}
        onScrollChange={scroll}
        rows={[
          { id: 'a', value: null },
          { id: 'b', value: '10' },
          { id: 'c', value: '2' },
        ]}
        rowKey={(row) => row.id}
        columns={[
          {
            key: 'value',
            label: 'Value',
            sortable: true,
            sortValue: (row) => row.value,
          },
          { key: 'id', label: 'ID' },
        ]}
      />,
    )
    const viewport = container.firstElementChild as HTMLElement
    expect(viewport.scrollTop).toBe(50)
    expect(viewport.scrollLeft).toBe(30)
    fireEvent.scroll(viewport, { target: { scrollTop: 100, scrollLeft: 60 } })
    expect(scroll).toHaveBeenCalledWith({ scrollTop: 100, scrollLeft: 60 })
    await userEvent.click(screen.getByRole('button', { name: /Value/ }))
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('a')
    await userEvent.click(screen.getByRole('button', { name: /Value/ }))
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('10')
  })
  it('handles escape dismissal and custom state recovery slots', async () => {
    const close = vi.fn()
    const { rerender } = render(
      <ConfirmDialog title="Confirm" open onClose={close} onConfirm={() => {}}>
        Question
      </ConfirmDialog>,
    )
    await userEvent.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
    rerender(
      <>
        <EmptyState title="Empty" />
        <ErrorState
          title="Failure"
          description="Unavailable"
          action={<Button>Restore</Button>}
        />
        <Card>Content</Card>
        <PageHeader title="Title" />
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Unavailable')
    expect(screen.getByRole('button', { name: 'Restore' })).toBeVisible()
  })
})

describe('ListPageHeader', () => {
  it('orders actions as refresh, secondary, then the single primary action at the end', async () => {
    const refresh = vi.fn()
    render(
      <ListPageHeader
        title="Jobs"
        summary="3 items"
        onRefresh={refresh}
        actions={<Button>Export</Button>}
        primaryAction={<Button variant="primary">New import</Button>}
        filters={
          <FilterBar>
            <Field label="Search" value="" onChange={() => {}} type="search" />
          </FilterBar>
        }
      />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Jobs')
    const buttons = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
    expect(buttons).toEqual(['最新の情報に更新', 'Export', 'New import'])
    expect(screen.getByText('3 items')).toHaveAttribute('aria-live', 'polite')
    await userEvent.click(
      screen.getByRole('button', { name: '最新の情報に更新' }),
    )
    expect(refresh).toHaveBeenCalledOnce()
  })
  it('shows the clear button only while filters are active and keeps focus in the bar', async () => {
    function Filters() {
      const [value, setValue] = useState('')
      return (
        <FilterBar active={Boolean(value)} onClear={() => setValue('')}>
          <Field
            label="Search"
            value={value}
            onChange={setValue}
            type="search"
          />
        </FilterBar>
      )
    }
    render(<Filters />)
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Search'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(screen.getByLabelText('Search')).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
  })
})

describe('MoreMenu', () => {
  it('keeps the menu open for a sibling timeline scroll but closes it if the anchor moves', async () => {
    const user = userEvent.setup()
    render(
      <section data-testid="page">
        <MoreMenu>
          <Button>Restore</Button>
        </MoreMenu>
        <div data-testid="timeline" />
      </section>,
    )
    const trigger = screen.getByRole('button', { name: 'その他の操作' })
    await user.click(trigger)
    fireEvent.scroll(screen.getByTestId('timeline'))
    expect(screen.getByRole('button', { name: 'Restore' })).toHaveFocus()
    fireEvent.scroll(screen.getByTestId('page'))
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
    await user.click(trigger)
    fireEvent.scroll(window)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('renders outside overflow containers, flips above and clamps inside the viewport', async () => {
    const user = userEvent.setup()
    const box = (values: Partial<DOMRect>) =>
      ({
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        ...values,
      }) as DOMRect
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.hasAttribute('aria-expanded'))
          return box({
            top: 740,
            bottom: 772,
            left: 1000,
            right: 1030,
            width: 30,
            height: 32,
          })
        if (this.getAttribute('role') === 'group')
          return box({ width: 120, height: 60 })
        return box({})
      })
    window.innerHeight = 780
    window.innerWidth = 1024
    render(
      <div style={{ overflow: 'auto' }} data-testid="scroller">
        <MoreMenu>
          <Button>Delete</Button>
        </MoreMenu>
      </div>,
    )
    await user.click(screen.getByRole('button', { name: 'その他の操作' }))
    const panel = screen.getByRole('group')
    expect(screen.getByTestId('scroller')).not.toContainElement(panel)
    expect(Number.parseFloat(panel.style.top)).toBeLessThan(740)
    expect(Number.parseFloat(panel.style.left) + 120).toBeLessThanOrEqual(1024)
    spy.mockRestore()
  })

  it('focuses a disabled-reason wrapper first and does not advertise a popup role', async () => {
    const user = userEvent.setup()
    render(
      <MoreMenu>
        <Button disabled disabledReason="No permission">
          Delete
        </Button>
      </MoreMenu>,
    )
    const trigger = screen.getByRole('button', { name: 'その他の操作' })
    expect(trigger).not.toHaveAttribute('aria-haspopup')
    await user.click(trigger)
    const wrapper = screen.getByRole('group', { name: 'Delete' })
    await waitFor(() => expect(wrapper).toHaveFocus())
    await user.keyboard('{Escape}')
    await user.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
  })

  it('moves focus into the menu, closes on Escape and Tab, and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    render(
      <MoreMenu>
        <Button>Delete</Button>
      </MoreMenu>,
    )
    const trigger = screen.getByRole('button', { name: 'その他の操作' })
    await user.click(trigger)
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await user.keyboard('{Tab}')
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

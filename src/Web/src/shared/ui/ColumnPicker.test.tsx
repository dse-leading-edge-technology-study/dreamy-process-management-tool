import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ColumnPicker, type ColumnPickerProps } from './index'

const options = [
  { id: 'name', label: 'Name', required: true },
  { id: 'status', label: 'Status' },
  { id: 'start', label: 'Start' },
]

function Picker({
  initialValue = ['status'],
  ...props
}: Partial<ColumnPickerProps> & { initialValue?: string[] }) {
  const [value, setValue] = useState(initialValue)
  return (
    <>
      <ColumnPicker
        options={options}
        value={value}
        defaultValue={['status']}
        onChange={setValue}
        {...props}
      />
      <output aria-label="value">{value.join(',')}</output>
      <button type="button">Outside</button>
    </>
  )
}

describe('ColumnPicker', () => {
  it('opens a checkbox menu from the keyboard and keeps it open while toggling', async () => {
    const user = userEvent.setup()
    render(<Picker />)
    const trigger = screen.getByRole('button', { name: '表示列' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    const menu = within(await screen.findByRole('menu', { name: '表示列' }))
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const name = menu.getByRole('menuitemcheckbox', { name: 'Name' })
    expect(name).toHaveFocus()
    expect(name).toHaveAttribute('aria-checked', 'true')
    expect(name).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard(' ')
    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      'status',
    )
    await user.keyboard('{ArrowDown}{ArrowDown}')
    const start = menu.getByRole('menuitemcheckbox', { name: 'Start' })
    expect(start).toHaveFocus()
    await user.keyboard(' ')
    expect(start).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      'status,start',
    )
    await user.keyboard('{Home}')
    expect(name).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(
      menu.getByRole('menuitem', { name: '初期の表示に戻す' }),
    ).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('resets to the default columns and closes on an outside click', async () => {
    const user = userEvent.setup()
    render(<Picker />)
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const reset = screen.getByRole('menuitem', { name: '初期の表示に戻す' })
    expect(reset).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Status' }))
    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      /^$/,
    )
    expect(reset).not.toHaveAttribute('aria-disabled')
    await user.click(reset)
    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      'status',
    )
    expect(screen.getByRole('menu')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('restores a removed column to its original position', async () => {
    const user = userEvent.setup()
    render(
      <Picker
        initialValue={['status', 'start']}
        defaultValue={['status', 'start']}
      />,
    )
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const status = screen.getByRole('menuitemcheckbox', { name: 'Status' })
    await user.click(status)
    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      'start',
    )

    await user.click(status)

    expect(screen.getByRole('status', { name: 'value' })).toHaveTextContent(
      'status,start',
    )
    expect(
      screen.getByRole('menuitem', { name: '初期の表示に戻す' }),
    ).toHaveAttribute('aria-disabled', 'true')
  })

  it('runs extra commands after closing so dialogs return focus to the trigger', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn(() =>
      expect(
        screen.getByRole('button', { name: 'Gantt columns' }),
      ).toHaveFocus(),
    )
    render(
      <Picker
        compact
        label="Gantt columns"
        actions={[{ label: 'Order and width', onSelect }]}
      />,
    )
    const trigger = screen.getByRole('button', { name: 'Gantt columns' })
    expect(trigger).toHaveAttribute('title', 'Gantt columns')
    trigger.focus()
    await user.keyboard('{ArrowUp}')
    const action = screen.getByRole('menuitem', { name: 'Order and width' })
    expect(action).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('moves to the last item with End and closes on Tab', async () => {
    const user = userEvent.setup()
    render(
      <Picker actions={[{ label: 'Order and width', onSelect: vi.fn() }]} />,
    )
    const trigger = screen.getByRole('button', { name: '表示列' })
    await user.click(trigger)
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Name' }),
    ).toHaveFocus()
    await user.keyboard('{End}')
    expect(
      screen.getByRole('menuitem', { name: 'Order and width' }),
    ).toHaveFocus()
    await user.keyboard('{Tab}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus()
  })

  it('exposes why items cannot be used as visible text and descriptions', async () => {
    const user = userEvent.setup()
    render(<Picker />)
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const name = screen.getByRole('menuitemcheckbox', { name: 'Name' })
    expect(name).toHaveAccessibleDescription('常に表示')
    expect(name).toHaveTextContent('常に表示')
    const reset = screen.getByRole('menuitem', { name: '初期の表示に戻す' })
    expect(reset).toHaveAccessibleDescription('初期の表示です')
    expect(reset).toHaveTextContent('初期の表示です')
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Start' }))
    expect(reset).not.toHaveAccessibleDescription()
  })

  it('does not change columns while disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Picker disabled onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const start = screen.getByRole('menuitemcheckbox', { name: 'Start' })
    expect(start).toHaveAttribute('aria-disabled', 'true')
    expect(start).toHaveAccessibleDescription(
      '処理中です。完了するまでお待ちください。',
    )
    await user.click(start)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('announces saving outside the menu and keeps choices available', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const view = render(<Picker onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const menu = screen.getByRole('menu')
    const items = () =>
      Array.from(menu.children, (child) => child.getAttribute('role'))
    const before = items()
    const status = screen.getByText('', { selector: '[role="status"]' })
    expect(status).toBeEmptyDOMElement()
    view.rerender(<Picker saving onChange={onChange} />)
    expect(status).toHaveTextContent('保存しています…')
    expect(menu).not.toContainElement(status)
    expect(menu).not.toHaveAttribute('aria-busy')
    expect(items()).toEqual(before)
    const start = screen.getByRole('menuitemcheckbox', { name: 'Start' })
    expect(start).not.toHaveAttribute('aria-disabled')
    await user.click(start)
    expect(onChange).toHaveBeenCalledOnce()
    view.rerender(<Picker onChange={onChange} />)
    expect(status).toBeEmptyDOMElement()
    view.rerender(<Picker disabled disabledReason="読み込み中です" />)
    expect(
      within(menu).getByText('読み込み中です', { selector: 'p' }),
    ).toBeVisible()
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Start' }),
    ).toHaveAccessibleDescription('読み込み中です')
  })
})

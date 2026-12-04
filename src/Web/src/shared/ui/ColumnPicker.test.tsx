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

function Picker(props: Partial<ColumnPickerProps>) {
  const [value, setValue] = useState(['status'])
  return (
    <>
      <ColumnPicker
        options={options}
        value={value}
        defaultValue={['status']}
        onChange={setValue}
        {...props}
      />
      <output>{value.join(',')}</output>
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
    expect(screen.getByRole('status')).toHaveTextContent('status')
    await user.keyboard('{ArrowDown}{ArrowDown}')
    const start = menu.getByRole('menuitemcheckbox', { name: 'Start' })
    expect(start).toHaveFocus()
    await user.keyboard(' ')
    expect(start).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('status,start')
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
    expect(screen.getByRole('status')).toHaveTextContent(/^$/)
    expect(reset).not.toHaveAttribute('aria-disabled')
    await user.click(reset)
    expect(screen.getByRole('status')).toHaveTextContent('status')
    expect(screen.getByRole('menu')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('menu')).toBeNull()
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

  it('does not change columns while disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Picker disabled onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: '表示列' }))
    const start = screen.getByRole('menuitemcheckbox', { name: 'Start' })
    expect(start).toHaveAttribute('aria-disabled', 'true')
    await user.click(start)
    expect(onChange).not.toHaveBeenCalled()
  })
})

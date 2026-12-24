import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button, ConfirmDialog, Dialog, Field, SelectField } from './index'

describe('shared controls', () => {
  it('reports string values, associates errors, and prevents pending actions', async () => {
    const onChange = vi.fn()
    render(
      <>
        <Field label="Name" value="" onChange={onChange} error="Required" />
        <Button pending>Save</Button>
      </>,
    )
    await userEvent.type(screen.getByLabelText('Name'), 'a')
    expect(onChange).toHaveBeenCalledWith('a')
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(
      'Required',
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
  it('selects an accessible option', async () => {
    const onChange = vi.fn()
    render(
      <SelectField
        label="Status"
        value="open"
        onChange={onChange}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ]}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /Status/ }))
    await userEvent.click(screen.getByRole('option', { name: 'Closed' }))
    expect(onChange).toHaveBeenCalledWith('closed')
  })
  it('confirms dirty dismissal without losing the form and restores focus', async () => {
    function Example() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <Button onClick={() => setOpen(true)}>Edit</Button>
          <Dialog
            title="Edit record"
            open={open}
            dirty
            onClose={() => setOpen(false)}
          >
            <Field label="Name" value="Draft" onChange={() => {}} />
          </Dialog>
        </>
      )
    }
    render(<Example />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit record' })
    await userEvent.keyboard('{Escape}')
    expect(
      await screen.findByRole('dialog', { name: '変更を破棄しますか？' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '編集を続ける' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Draft')
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    )
    await userEvent.keyboard('{Escape}')
    await userEvent.click(await screen.findByRole('button', { name: '破棄' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus(),
    )
  })
  it('does not retain an abandoned discard prompt after an external close and reopen', async () => {
    const { rerender } = render(
      <Dialog title="Edit" open dirty onClose={() => {}}>
        Draft
      </Dialog>,
    )
    await userEvent.keyboard('{Escape}')
    expect(
      screen.getByRole('dialog', { name: '変更を破棄しますか？' }),
    ).toBeVisible()
    rerender(
      <Dialog title="Edit" open={false} dirty onClose={() => {}}>
        Draft
      </Dialog>,
    )
    rerender(
      <Dialog title="Edit" open dirty onClose={() => {}}>
        Draft
      </Dialog>,
    )
    expect(
      screen.queryByRole('dialog', { name: '変更を破棄しますか？' }),
    ).not.toBeInTheDocument()
  })
  it.each([
    ['confirm', 'close'],
    ['confirm', 'unmount'],
    ['dialog', 'close'],
    ['dialog', 'unmount'],
  ])(
    'restores focus inside a remaining parent dialog when confirmation disables its opener (%s, %s)',
    async (kind, behavior) => {
      function Proposal() {
        const [confirming, setConfirming] = useState(false)
        const [accepted, setAccepted] = useState(false)
        const accept = () => {
          setAccepted(true)
          setConfirming(false)
        }
        return (
          <Dialog
            title="Proposal"
            open
            onClose={() => {}}
            footer={
              <>
                <Button
                  disabled={accepted}
                  disabledReason="Already approved"
                  onClick={() => setConfirming(true)}
                >
                  Approve
                </Button>
                <Button>Refresh</Button>
              </>
            }
          >
            Proposal details
            {(behavior !== 'unmount' || !accepted) &&
              (kind === 'dialog' ? (
                <Dialog
                  title="Confirm approval"
                  open={confirming}
                  onClose={() => setConfirming(false)}
                  footer={<Button onClick={accept}>Accept</Button>}
                >
                  Approve this proposal?
                </Dialog>
              ) : (
                <ConfirmDialog
                  title="Confirm approval"
                  open={confirming}
                  onClose={() => setConfirming(false)}
                  onConfirm={accept}
                  confirmLabel="Accept"
                >
                  Approve this proposal?
                </ConfirmDialog>
              ))}
          </Dialog>
        )
      }
      render(<Proposal />)
      await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
      await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
      expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus(),
      )
      await userEvent.tab()
      expect(screen.getByRole('dialog', { name: 'Proposal' })).toContainElement(
        document.activeElement as HTMLElement,
      )
    },
  )
})

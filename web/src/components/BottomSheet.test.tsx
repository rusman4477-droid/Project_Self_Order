import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { BottomSheet } from './BottomSheet'
import { Button } from './Button'

function SheetExample() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Buka panel</Button>
      <BottomSheet open={open} title="Opsi pesanan" onClose={() => setOpen(false)}>
        <Button>Simpan</Button>
      </BottomSheet>
    </>
  )
}

describe('BottomSheet', () => {
  it('moves focus into the panel and restores it after Escape', async () => {
    const user = userEvent.setup()
    render(<SheetExample />)

    const trigger = screen.getByRole('button', { name: 'Buka panel' })
    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Opsi pesanan' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Tutup' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})

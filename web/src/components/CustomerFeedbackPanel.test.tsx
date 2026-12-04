import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerFeedbackPanel } from './CustomerFeedbackPanel'
import { OrderRequestError } from '../services/orderData'

function renderPanel(
  onSubmit: (rating: number, comment: string) => Promise<void> = vi.fn(),
) {
  const onSubmitted = vi.fn()
  const onClose = vi.fn()
  const view = render(
    <CustomerFeedbackPanel
      mapsUrl="https://maps.google.com/?q=Makan+Kuy"
      mapsLoading={false}
      mapsError={false}
      onRetryMaps={vi.fn()}
      onClose={onClose}
      onSubmit={onSubmit}
      onSubmitted={onSubmitted}
    />,
  )
  return { ...view, onClose, onSubmitted }
}

describe('customer feedback panel', () => {
  afterEach(() => {
    cleanup()
  })

  it('labels every rating and keeps the Google Maps action independent of rating', async () => {
    const user = userEvent.setup()
    renderPanel()

    const mapLink = screen.getByRole('link', {
      name: 'Tulis ulasan di Google Maps',
    })
    expect(mapLink).toHaveAttribute('href', 'https://maps.google.com/?q=Makan+Kuy')
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(5)

    const mapPosition = mapLink.compareDocumentPosition(
      screen.getByRole('group', { name: 'Pilih rating' }),
    )
    expect(mapPosition & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    for (let index = 0; index < radios.length; index += 1) {
      await user.click(radios[index])
      expect(radios[index]).toBeChecked()
      expect(mapLink).toHaveAttribute('href', 'https://maps.google.com/?q=Makan+Kuy')
      expect(screen.getByRole('button', { name: 'Kirim masukan' })).toBeInTheDocument()
    }
  })

  it('supports keyboard rating selection and a nonblocking close action', async () => {
    const user = userEvent.setup()
    const { onClose } = renderPanel()
    const firstRating = screen.getByRole('radio', { name: '1 bintang' })
    firstRating.focus()
    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('radio', { name: '2 bintang' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Tutup panel masukan' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('preserves the comment after a connection failure and retries successfully', async () => {
    const user = userEvent.setup()
    const onSubmit = vi
      .fn<(rating: number, comment: string) => Promise<void>>()
      .mockRejectedValueOnce(new TypeError('network offline'))
      .mockResolvedValueOnce()
    const { onSubmitted } = renderPanel(onSubmit)

    await user.click(screen.getByRole('radio', { name: '4 bintang' }))
    const comment = screen.getByLabelText('Komentar privat (opsional)')
    await user.type(comment, 'Penyajian baik')
    await user.click(screen.getByRole('button', { name: 'Kirim masukan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Masukan belum terkirim. Periksa koneksi, lalu coba lagi.',
    )
    expect(comment).toHaveValue('Penyajian baik')

    await user.click(screen.getByRole('button', { name: 'Kirim masukan' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Terima kasih, masukanmu sudah terkirim.',
    )
    expect(onSubmit).toHaveBeenNthCalledWith(2, 4, 'Penyajian baik')
    expect(onSubmitted).toHaveBeenCalledOnce()
  })

  it('shows a friendly message when a concurrent submission already won', async () => {
    const user = userEvent.setup()
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new OrderRequestError('FEEDBACK_ALREADY_SUBMITTED', 'already submitted'),
      )
    const { onSubmitted } = renderPanel(onSubmit)

    await user.click(screen.getByRole('radio', { name: '5 bintang' }))
    await user.click(screen.getByRole('button', { name: 'Kirim masukan' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Masukan untuk pesanan ini sudah terkirim. Terima kasih.',
    )
    expect(onSubmitted).toHaveBeenCalledOnce()
    expect(
      within(screen.getByRole('region', { name: 'Bagaimana pengalamanmu?' })).getByRole(
        'link',
        { name: 'Tulis ulasan di Google Maps' },
      ),
    ).toBeInTheDocument()
  })

  it('limits comments to 500 Unicode characters and hides the map action when unconfigured', () => {
    const view = render(
      <CustomerFeedbackPanel
        mapsUrl={null}
        mapsLoading={false}
        mapsError={false}
        onRetryMaps={vi.fn()}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onSubmitted={vi.fn()}
      />,
    )
    const comment = screen.getByLabelText('Komentar privat (opsional)')
    fireEvent.change(comment, { target: { value: '🍜'.repeat(501) } })

    expect(comment).toHaveValue('🍜'.repeat(500))
    expect(screen.getByText('500/500 karakter')).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Tulis ulasan di Google Maps' }),
    ).not.toBeInTheDocument()
    view.unmount()
  })
})

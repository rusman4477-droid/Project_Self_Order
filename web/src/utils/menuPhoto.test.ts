import { describe, expect, it } from 'vitest'
import {
  getMenuPhotoError,
  getMenuPhotoExtension,
  MENU_PHOTO_MAX_BYTES,
} from './menuPhoto'

describe('menu photo validation', () => {
  it('rejects source images larger than 2 MB before upload', () => {
    const file = new File([new Uint8Array(MENU_PHOTO_MAX_BYTES + 1)], 'menu.jpg', {
      type: 'image/jpeg',
    })

    expect(getMenuPhotoError(file)).toBe('Ukuran foto maksimal 2 MB.')
  })

  it('rejects formats outside JPG, PNG, and WebP', () => {
    const file = new File(['image'], 'menu.gif', { type: 'image/gif' })

    expect(getMenuPhotoError(file)).toBe('Pilih foto berformat JPG, PNG, atau WebP.')
  })

  it('maps supported result formats to safe file extensions', () => {
    expect(getMenuPhotoExtension('image/jpeg')).toBe('jpg')
    expect(getMenuPhotoExtension('image/png')).toBe('png')
    expect(getMenuPhotoExtension('image/webp')).toBe('webp')
    expect(() => getMenuPhotoExtension('image/gif')).toThrow(
      'Format foto hasil pemrosesan tidak didukung.',
    )
  })
})

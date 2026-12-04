import { teks } from '../teks/id'

export const MENU_PHOTO_MAX_BYTES = 2 * 1024 * 1024
const MENU_PHOTO_MAX_DIMENSION = 1600
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const photoText = teks.pages.adminMenu

export function getPublicMenuPhotoUrl(imagePath: string | null): string | null {
  if (!imagePath) return null

  try {
    const url = new URL(imagePath)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return imagePath
    }
  } catch {
    const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
    const segments = imagePath.split('/').filter(Boolean)
    if (
      !projectUrl ||
      segments.length === 0 ||
      segments.some((segment) => segment === '.' || segment === '..')
    ) {
      return null
    }

    return `${projectUrl}/storage/v1/object/public/menu-photos/${segments
      .map(encodeURIComponent)
      .join('/')}`
  }

  return null
}

export function getMenuPhotoError(file: File): string | null {
  if (!allowedTypes.has(file.type)) {
    return photoText.photoTypeInvalid
  }
  if (file.size > MENU_PHOTO_MAX_BYTES) {
    return photoText.photoTooLarge
  }
  if (file.size === 0) {
    return photoText.photoEmpty
  }
  return null
}

export function getMenuPhotoExtension(type: string): string {
  if (type === 'image/jpeg') return 'jpg'
  if (type === 'image/png') return 'png'
  if (type === 'image/webp') return 'webp'
  throw new Error(photoText.photoFormatUnsupported)
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(photoText.photoResizeError))
          return
        }
        resolve(blob)
      },
      type,
      quality,
    )
  })
}

export async function resizeMenuPhoto(file: File): Promise<File> {
  const validationError = getMenuPhotoError(file)
  if (validationError) throw new Error(validationError)

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(photoText.photoOpenError)
  }

  try {
    const scale = Math.min(
      1,
      MENU_PHOTO_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
    )
    let width = Math.max(1, Math.round(bitmap.width * scale))
    let height = Math.max(1, Math.round(bitmap.height * scale))

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error(photoText.photoProcessError)
      context.drawImage(bitmap, 0, 0, width, height)

      const qualities =
        file.type === 'image/png' ? [undefined] : [0.88, 0.78, 0.68, 0.58]
      for (const quality of qualities) {
        const blob = await encodeCanvas(canvas, file.type, quality)
        if (!allowedTypes.has(blob.type)) {
          throw new Error(photoText.photoFormatUnsupported)
        }
        if (blob.size <= MENU_PHOTO_MAX_BYTES) {
          return new File([blob], `foto-menu.${getMenuPhotoExtension(blob.type)}`, {
            type: blob.type,
            lastModified: file.lastModified,
          })
        }
      }

      if (Math.max(width, height) <= 256) break
      width = Math.max(1, Math.round(width * 0.8))
      height = Math.max(1, Math.round(height * 0.8))
    }
  } finally {
    bitmap.close()
  }

  throw new Error(photoText.photoTooLargeAfterResize)
}

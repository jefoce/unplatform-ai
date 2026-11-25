import type { MaskFilesResult } from '@/core/api/masks'
import { apiDelete, ApiError, apiPost } from '@/lib/fetcher'

/**
 * Saves the editor mask PNGs and returns the stored ids.
 */
export async function saveMaskFiles(pngs: string[]): Promise<string[]> {
  if (pngs.length === 0) {
    return []
  }

  const result = await apiPost<MaskFilesResult>('/api/masks', { pngs })

  return result.ids
}

export async function deleteMaskFiles(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return
  }

  await apiDelete<void>('/api/masks', { ids })
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      resolve(String(reader.result))
    }

    reader.onerror = () => {
      reject(reader.error ?? new Error('Mask file could not be read'))
    }

    reader.readAsDataURL(blob)
  })
}

export function maskFileUrl(id: string): string {
  return `/api/masks/${encodeURIComponent(id)}`
}

/**
 * Loads stored masks back into PNG data URLs.
 * Throws ApiError when a file is missing.
 */
export async function loadMaskFiles(ids: string[]): Promise<string[]> {
  return Promise.all(
    ids.map(async (id) => {
      const response = await fetch(maskFileUrl(id), {
        credentials: 'same-origin',
      })

      if (!response.ok) {
        throw new ApiError({ status: response.status, message: 'Mask file is missing' })
      }

      return blobToDataUrl(await response.blob())
    }),
  )
}

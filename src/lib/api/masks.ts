import { isEmpty } from 'lodash-es'

import type { MaskFilesResult, MaskUploadResult } from '@/core/api/masks'
import { apiDelete, ApiError, apiPost, apiRequest } from '@/lib/fetcher'

/**
 * Saves the editor mask PNGs and returns the stored ids.
 */
export async function saveMaskFiles(pngs: string[]): Promise<string[]> {
  if (isEmpty(pngs)) {
    return []
  }

  const result = await apiPost<MaskFilesResult>('/api/masks', { pngs })

  return result.ids
}

/**
 * Uploads one mask PNG as a raw body and returns its stored id.
 * The raw body skips the 1 MiB JSON cap.
 */
export async function uploadMaskPng(dataUrl: string, signal?: AbortSignal): Promise<string> {
  const result = await apiRequest<MaskUploadResult>('/api/masks/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: dataUrlToBlob(dataUrl),
    signal,
  })

  return result.id
}

export async function deleteMaskFiles(ids: string[]): Promise<void> {
  if (isEmpty(ids)) {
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

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const header = dataUrl.slice(0, comma)
  const mime = header.match(/^data:(.*?);base64$/)?.[1] ?? 'image/png'
  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return new Blob([bytes], { type: mime })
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

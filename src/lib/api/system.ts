import type { MediaKind } from '@/core/media/media-types'
import type { FolderItem } from '@/core/schemas/folder-item'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { SystemCapabilities } from '@/core/types'
import { apiPost, fetcher } from '@/lib/fetcher'

import { SYSTEM_CAPABILITIES_KEY } from './swr-keys'

/**
 * OS dialog support for the current server.
 */
export function fetchSystemCapabilities(): Promise<SystemCapabilities> {
  return fetcher<SystemCapabilities>(SYSTEM_CAPABILITIES_KEY)
}

export function chooseFiles(kinds: MediaKind[], isMultiple: boolean): Promise<UploadItem[]> {
  return apiPost<UploadItem[]>('/api/system/choose-files', { kinds, multiple: isMultiple })
}

export function chooseFolder(): Promise<FolderItem | null> {
  return apiPost<FolderItem | null>('/api/system/choose-folder', {})
}

/** Exchanges a session token for the browser cookie. */
export function startSession(token: string): Promise<void> {
  return apiPost<void>('/api/session', { token })
}

import { isNil, noop } from 'lodash-es'

import type { ClipboardPayload } from '@/core/clipboard'
import { DOWNLOAD_STAGGER_MS } from '@/core/constants'
import type { ExportTargetBody } from '@/core/editor/api'
import type { FolderItem } from '@/core/schemas/folder-item'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { fetchClipboardPng } from '@/lib/api/clipboard'
import { chooseEditorExportTarget, editorExportFileUrl } from '@/lib/api/editor'
import { downloadMediaUrl, downloadRefUrl } from '@/lib/api/media-urls'
import {
  chooseFiles as chooseFilesFromServer,
  chooseFolder as chooseFolderFromServer,
  fetchSystemCapabilities,
} from '@/lib/api/system'

import { canWriteBrowserClipboard } from './clipboard-support'
import type { ImageSaveRef, Platform, UpdateListener } from './types'
import type { AppInfo, InstallResult } from './update-schemas'

const RELEASE_URL = 'https://github.com/jefoce/unplatform-ai/releases/latest'
const NOTICES_URL = 'https://github.com/jefoce/unplatform-ai/blob/HEAD/THIRD_PARTY_NOTICES.md'
const LICENSE_URL = 'https://github.com/jefoce/unplatform-ai/blob/HEAD/LICENSE'
const LICENSES_URL = 'https://github.com/jefoce/unplatform-ai/raw/HEAD/THIRD_PARTY_LICENSES.txt'

/** Download URL built from the record alone, no history feature import. */
function downloadUrl(record: GenerationRecord): string {
  const file = record.output?.video ?? `${record.id}.mp4`

  return downloadMediaUrl(file, true)
}

/** One anchor click, used by single and batch downloads. */
function clickDownload(url: string): void {
  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = ''
  anchor.click()
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function noFileDrop(): Promise<() => void> {
  return noop
}

export const browserPlatform: Platform = {
  kind: 'browser',

  canChooseFiles: async () => {
    return (await fetchSystemCapabilities()).chooseFiles
  },

  chooseFiles: ({ kinds, multiple: isMultiple }): Promise<UploadItem[]> => {
    return chooseFilesFromServer(kinds, isMultiple)
  },

  chooseFolder: (): Promise<FolderItem | null> => {
    return chooseFolderFromServer()
  },

  requestNotifications: async () => {
    if (typeof Notification === 'undefined') {
      return
    }

    if (Notification.permission !== 'default') {
      return
    }

    await Notification.requestPermission().catch(() => {})
  },

  notify: async (title: string, body: string) => {
    if (typeof Notification === 'undefined') {
      return
    }

    if (Notification.permission !== 'granted') {
      return
    }

    new Notification(title, { body })
  },

  openExternal: async (url: string) => {
    window.open(url, '_blank', 'noopener')
  },

  openNotices: async () => {
    window.open(NOTICES_URL, '_blank', 'noopener')
  },

  openLicense: async () => {
    window.open(LICENSE_URL, '_blank', 'noopener')
  },

  openThirdPartyLicenses: async () => {
    window.open(LICENSES_URL, '_blank', 'noopener')
  },

  saveVideo: async (record: GenerationRecord) => {
    clickDownload(downloadUrl(record))

    return true
  },

  chooseTimelineTarget: async (target: ExportTargetBody) => {
    if (!(await fetchSystemCapabilities()).chooseFiles) {
      return { path: null }
    }

    const path = await chooseEditorExportTarget(target)

    if (isNil(path)) {
      return null
    }

    return { path }
  },

  downloadTimelineExport: (jobId: string) => {
    clickDownload(editorExportFileUrl(jobId))
  },

  saveVideos: async (records: GenerationRecord[]) => {
    for (const [index, record] of records.entries()) {
      if (index > 0) {
        await wait(DOWNLOAD_STAGGER_MS)
      }

      clickDownload(downloadUrl(record))
    }

    return { saved: records.length, skipped: 0, duplicates: 0 }
  },

  saveImages: async (refs: ImageSaveRef[]) => {
    for (const [index, ref] of refs.entries()) {
      if (index > 0) {
        await wait(DOWNLOAD_STAGGER_MS)
      }

      clickDownload(downloadRefUrl(`images/${ref.file}`))
    }

    return { saved: refs.length, skipped: 0, duplicates: 0 }
  },

  copyClipboard: async (payload: ClipboardPayload) => {
    if (payload.surface !== 'browser' || !canWriteBrowserClipboard()) {
      throw new Error('Copy is not supported in the browser')
    }

    const blob = await fetchClipboardPng(payload.pngUrl)
    let png = blob

    if (blob.type !== 'image/png') {
      png = new Blob([blob], { type: 'image/png' })
    }

    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  },

  onFileDrop: noFileDrop,

  appInfo: async (): Promise<AppInfo> => {
    return {
      version: process.env.NEXT_PUBLIC_APP_VERSION ?? '',
      installKind: 'browser',
      autoCheck: false,
      lastCheck: null,
    }
  },

  checkUpdate: async () => {
    return null
  },

  installUpdate: async (_onProgress: UpdateListener): Promise<InstallResult> => {
    return { cancelled: true }
  },

  setAutoCheck: async () => {},

  openReleasePage: async () => {
    window.open(RELEASE_URL, '_blank', 'noopener')
  },
}

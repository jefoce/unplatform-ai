import type { ClipboardPayload } from '@/core/clipboard'
import type { ExportTargetBody } from '@/core/editor/api'
import type { KindExtensions } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import type { FolderItem } from '@/core/schemas/folder-item'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import type { AppInfo, AppUpdate, InstallResult, UpdateProgress } from './update-schemas'

export interface ChooseFilesParams {
  kinds: MediaKind[]
  multiple: boolean
  extensions?: KindExtensions
}

export interface SaveResult {
  saved: number
  skipped: number
  duplicates: number
  folder?: string
}

/** One saved image output, with the browser file ref and the base name for the save dialog. */
export interface ImageSaveRef {
  recordId: string
  outputId: string
  file: string
  name: string
}

/** `path` is null where the system has no save dialog, so the file goes to the downloads. */
export interface TimelineTarget {
  path: string | null
}

export type UpdateListener = (progress: UpdateProgress) => void

export interface Platform {
  kind: 'browser' | 'desktop'

  /** Native file dialog, true when choose* works. */
  canChooseFiles(): Promise<boolean>
  chooseFiles(params: ChooseFilesParams): Promise<UploadItem[]>
  chooseFolder(): Promise<FolderItem | null>

  /** Ask once, on the first Generate. */
  requestNotifications(): Promise<void>
  notify(title: string, body: string): Promise<void>
  openExternal(url: string): Promise<void>

  /** Opens the bundled third-party notices on desktop, the GitHub copy in the browser. */
  openNotices(): Promise<void>

  /**
   * Opens the bundled license on desktop, the GitHub copy in the browser.
   */
  openLicense(): Promise<void>

  /**
   * Opens the uncompressed third-party license texts.
   */
  openThirdPartyLicenses(): Promise<void>

  /** Saves a finished video where the user picks, false when the dialog is cancelled. */
  saveVideo(record: GenerationRecord): Promise<boolean>

  /** Asks where a timeline export goes, null when the dialog is cancelled. */
  chooseTimelineTarget(target: ExportTargetBody): Promise<TimelineTarget | null>

  /** Downloads a finished timeline export that has no place of its own. */
  downloadTimelineExport(jobId: string): void

  /** Saves many videos into one folder. Browser starts a staggered download per file. */
  saveVideos(records: GenerationRecord[]): Promise<SaveResult>

  /**
   * Saves many images into one folder. Browser starts a staggered download per file.
   */
  saveImages(refs: ImageSaveRef[]): Promise<SaveResult>

  /**
   * Writes one clipboard payload to the native or browser clipboard.
   */
  copyClipboard(payload: ClipboardPayload): Promise<void>

  /**
   * Desktop only: real paths of files dropped on the window. Browser returns a no-op unsubscribe.
   */
  onFileDrop(handler: FileDropHandler): Promise<() => void>

  appInfo(): Promise<AppInfo>
  checkUpdate(): Promise<AppUpdate | null>
  installUpdate(onProgress: UpdateListener): Promise<InstallResult>
  setAutoCheck(isOn: boolean): Promise<void>
  openReleasePage(): Promise<void>
}

interface FileDropOverEvent {
  type: 'over'
  x: number
  y: number
}

interface FileDropDropEvent {
  type: 'drop'
  x: number
  y: number
  paths: string[]
}

interface FileDropLeaveEvent {
  type: 'leave'
}

type FileDropEvent = FileDropOverEvent | FileDropDropEvent | FileDropLeaveEvent

type FileDropHandler = (event: FileDropEvent) => void

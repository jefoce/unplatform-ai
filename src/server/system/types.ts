import 'server-only'

import type { MediaKind } from '@/core/media/media-types'

interface ChooseFilesOptions {
  kinds: MediaKind[]
  multiple: boolean
  prompt: string
}

interface ChooseFolderOptions {
  prompt: string
}

interface ChooseSavePathOptions {
  prompt: string

  /** File name with its extension, already safe for a file system. */
  name: string
}

export interface SystemAdapter {
  canChooseFiles(): Promise<boolean>
  chooseFiles(opts: ChooseFilesOptions): Promise<string[]>
  chooseFolder(opts: ChooseFolderOptions): Promise<string | null>

  /** Null when the dialog was cancelled. The system asks before it replaces a file. */
  chooseSavePath(opts: ChooseSavePathOptions): Promise<string | null>
  reveal(path: string): Promise<void>
}

import type { UploadsById } from '@/core/api/uploads'
import type {
  ImageAspectChoice,
  ImageBackground,
  ImageComplexity,
  ImageQuality,
} from '@/core/presets/image/types'
import type { LocalRun } from '@/core/schemas/local-run'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { RememberModelParams } from '@/features/generator/store/store-state'

import type { ImageDraft } from './image-draft-schema'
import type { MaskActions } from './mask-store-types'

export interface ImageGeneratorState extends ImageDraft, MaskActions {
  masks: string[]
  maskSavedPrompt: string | null
  uploadsById: UploadsById
  setPreset: (id: string) => void
  rememberModel: (params: RememberModelParams) => void
  setPrompt: (prompt: string) => void
  setCount: (count: number) => void
  setAspectRatio: (aspectRatio: ImageAspectChoice) => void
  setResolution: (resolution: string | null) => void
  setQuality: (quality: ImageQuality | null) => void
  setBackground: (background: ImageBackground | null) => void
  setComplexity: (complexity: ImageComplexity | null) => void
  setSeed: (seed: number | null) => void
  setLocal: (local: LocalRun | null | undefined) => void
  addReferences: (items: UploadItem[]) => void
  replaceReferences: (items: UploadItem[]) => void
  removeReference: (id: string) => void
  moveReference: (fromId: string, toId: string) => void
  replaceReference: (id: string, item: UploadItem) => void
  upsertUploads: (items: UploadItem[]) => void
}

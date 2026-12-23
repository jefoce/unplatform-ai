import type { MaskDoc } from '@/core/mask/areas'
import type {
  ImageAspectChoice,
  ImageBackground,
  ImageComplexity,
  ImageQuality,
} from '@/core/presets/image/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

export interface ImageDefaults {
  count: number
  aspectRatio: ImageAspectChoice
  resolution: string | null
  quality: ImageQuality | null
  background: ImageBackground | null
  complexity: ImageComplexity | null
  seed: number | null
}

export interface ImageDraftValues extends ImageGenerationInput {
  maskDoc: MaskDoc | null
}

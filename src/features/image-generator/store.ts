'use client'

import { isNil, keyBy, pick, uniqBy } from 'lodash-es'
import { toast } from 'sonner'
import { z } from 'zod'

import type { UploadsById } from '@/core/api/uploads'
import { type MaskDoc, MaskDocSchema } from '@/core/mask/areas'
import { PRESET_ICONS } from '@/core/presets/common/icon'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import type {
  ImageAspectChoice,
  ImageBackground,
  ImageComplexity,
  ImageQuality,
} from '@/core/presets/image/types'
import { ImageInputSchema } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { RememberModelParams } from '@/features/generator/store/store-state'
import { moveOrder } from '@/features/shared/references/move-order'
import { createDraftStore } from '@/lib/create-draft-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import {
  clampImageCount,
  imageDefaults,
  imageDraftForPreset,
  migrateImageDraft,
  normalizedImageDraft,
} from './image-draft'
import { discardMaskFiles } from './mask-doc'
import { currentImagePreset, imageReferenceMax } from './preset'
import { createMaskActions, type MaskActions } from './store-mask-actions'
import { createPromptAction } from './store-prompt'
import { clampReferences } from './store-references'

const ImageDraftSchema = ImageInputSchema.omit({ maskRefIds: true }).extend({
  maskPrimaryImageId: z.string().nullable().default(null),
  maskDoc: MaskDocSchema.nullable().default(null),
  modelTitle: z.string().nullable().default(null),
  modelBadge: z.string().nullable().default(null),
  modelIcon: z.enum(PRESET_ICONS).default('sparkles'),
})

interface MaskDocField {
  maskDoc: MaskDoc | null
}

type ImageDraft = Omit<z.infer<typeof ImageDraftSchema>, 'maskDoc'> & MaskDocField

interface ImageGeneratorState extends ImageDraft, MaskActions {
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
  addReferences: (items: UploadItem[]) => void
  replaceReferences: (items: UploadItem[]) => void
  removeReference: (id: string) => void
  moveReference: (fromId: string, toId: string) => void
  replaceReference: (id: string, item: UploadItem) => void
  upsertUploads: (items: UploadItem[]) => void
}

const INITIAL_PRESET = currentImagePreset('')

const INITIAL: ImageDraft = {
  presetId: INITIAL_PRESET.id,
  prompt: '',
  ...imageDefaults(INITIAL_PRESET),
  references: [],
  maskPrimaryImageId: null,
  maskDoc: null,
  modelTitle: null,
  modelBadge: null,
  modelIcon: 'sparkles',
}

/** Draft shared by the floating image prompt bar. */
/* eslint-disable max-lines-per-function -- one draft store owns every image action */
export const useImageGeneratorStore = createDraftStore<ImageGeneratorState, ImageDraft>({
  name: STORAGE_KEYS.imageDraft,
  version: 1,
  schema: ImageDraftSchema,
  migrate: migrateImageDraft,
  create: (set, get) => {
    return {
      ...INITIAL,
      masks: [],
      maskSavedPrompt: null,
      uploadsById: {},
      ...createMaskActions(set, get),
      setPreset: (id) => {
        const preset = findImagePreset(id)

        if (!preset) {
          if (isCustomPresetId(id)) {
            set({ presetId: id })
          }

          return
        }

        const previous = get()
        const draft = imageDraftForPreset(previous, preset)
        const hasMask = !isNil(draft.maskPrimaryImageId)

        if (!hasMask) {
          discardMaskFiles(previous.maskDoc)
        }

        let nextMaskDoc: MaskDoc | null = null
        let nextMasks: string[] = []

        if (hasMask) {
          nextMaskDoc = draft.maskDoc
          nextMasks = draft.masks ?? []
        }

        set({
          ...draft,
          maskPrimaryImageId: draft.maskPrimaryImageId,
          maskDoc: nextMaskDoc,
          masks: nextMasks,
        })

        if (draft.references.length < previous.references.length) {
          toast(`Kept the first ${draft.references.length} references`)
        }
      },
      rememberModel: (params) => {
        const { id, title, badge, icon } = params

        set((state) => {
          if (state.presetId !== id) {
            return {}
          }

          return { modelTitle: title, modelBadge: badge, modelIcon: icon }
        })
      },
      ...createPromptAction(set),
      setCount: (count) => {
        set({ count: clampImageCount(count) })
      },
      setAspectRatio: (aspectRatio) => {
        set({ aspectRatio })
      },
      setResolution: (resolution) => {
        set({ resolution })
      },
      setQuality: (quality) => {
        set({ quality })
      },
      setBackground: (background) => {
        set({ background })
      },
      setComplexity: (complexity) => {
        set({ complexity })
      },
      setSeed: (seed) => {
        set({ seed })
      },
      addReferences: (items) => {
        const state = get()
        const preset = currentImagePreset(state.presetId)

        const { accepted, skipped, reason } = clampReferences({
          items,
          references: state.references,
          max: imageReferenceMax(preset),
        })

        set({
          references: [
            ...state.references,
            ...accepted.map((item) => {
              return item.id
            }),
          ],
          uploadsById: { ...state.uploadsById, ...keyBy(accepted, 'id') },
        })

        if (skipped > 0) {
          const suffix = skipped === 1 ? '' : 's'

          toast(`Skipped ${skipped} file${suffix} (${reason ?? 'unsupported file'})`)
        }
      },
      replaceReferences: (items) => {
        const state = get()
        const preset = currentImagePreset(state.presetId)

        const images = uniqBy(items, 'id')
          .filter((item) => {
            return item.kind === 'image'
          })
          .slice(0, imageReferenceMax(preset))

        set({
          references: images.map((item) => {
            return item.id
          }),
          uploadsById: { ...state.uploadsById, ...keyBy(images, 'id') },
        })
      },
      removeReference: (id) => {
        set((state) => {
          return {
            references: state.references.filter((reference) => {
              return reference !== id
            }),
          }
        })
      },
      moveReference: (fromId, toId) => {
        set((state) => {
          const from = state.references.indexOf(fromId)
          const to = state.references.indexOf(toId)

          if (from < 0 || to < 0 || from === to) {
            return state
          }

          return {
            references: moveOrder({ orderNow: state.references, activeId: fromId, overId: toId }),
          }
        })
      },
      replaceReference: (id, item) => {
        set((state) => {
          return {
            references: state.references.map((reference) => {
              if (reference === id) {
                return item.id
              }

              return reference
            }),
            uploadsById: { ...state.uploadsById, [item.id]: item },
          }
        })
      },
      upsertUploads: (items) => {
        set((state) => {
          return { uploadsById: { ...state.uploadsById, ...keyBy(items, 'id') } }
        })
      },
    }
  },
  partialize: (state) => {
    return {
      presetId: state.presetId,
      prompt: state.prompt,
      count: state.count,
      aspectRatio: state.aspectRatio,
      resolution: state.resolution,
      quality: state.quality,
      background: state.background,
      complexity: state.complexity ?? null,
      references: state.references,
      maskPrimaryImageId: state.maskPrimaryImageId,
      maskDoc: state.maskDoc,
      ...pick(state, ['masks', 'maskMode', 'maskSourceRecordId']),
      seed: state.seed,
      modelTitle: state.modelTitle,
      modelBadge: state.modelBadge,
      modelIcon: state.modelIcon,
    }
  },
  normalize: normalizedImageDraft,
})
/* eslint-enable max-lines-per-function */

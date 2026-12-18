'use client'

import { isNil, omit } from 'lodash-es'
import { toast } from 'sonner'
import { z } from 'zod'

import { normalizeForPreset } from '@/core/normalize-input'
import { DEFAULT_VIDEO_PRESET_ID, findPreset, getPreset } from '@/core/presets'
import { PRESET_ICONS } from '@/core/presets/common/icon'
import { isCustomPresetId } from '@/core/presets/custom'
import { reuseInputFor } from '@/core/presets/reuse-input'
import {
  FrameSlotsSchema,
  GENERATOR_TABS,
  VideoQualitySchema,
} from '@/core/schemas/generation-record'
import { createDraftStore } from '@/lib/create-draft-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { createGeneratorState } from './store-actions'
import { inputFromState } from './store-draft'
import type { GeneratorState } from './store-state'

const PromptMapSchema = z.object({ frames: z.string(), references: z.string() })

const DraftSchema = z.object({
  presetId: z.string(),
  tab: z.enum(GENERATOR_TABS),
  prompts: PromptMapSchema,
  audio: z.boolean(),
  duration: z.number(),
  aspectRatio: z.string(),
  resolution: z.string(),
  quality: VideoQualitySchema.nullable().default(null),
  frames: FrameSlotsSchema,
  references: z.array(z.string()),
  seed: z.number().nullable(),
  modelTitle: z.string().nullable().default(null),
  modelBadge: z.string().nullable().default(null),
  modelIcon: z.enum(PRESET_ICONS).default('sparkles'),
})

/** Reapplies the preset rules to a restored draft. */
function normalizeDraft(state: GeneratorState): Partial<GeneratorState> {
  const found = findPreset(state.presetId)

  if (isNil(found) && isCustomPresetId(state.presetId)) {
    return {}
  }

  const draft = inputFromState(state)
  const resolved = reuseInputFor(draft).result

  const preset = findPreset(resolved.presetId) ?? getPreset(DEFAULT_VIDEO_PRESET_ID)

  const { input, notes } = normalizeForPreset({
    input: draft,
    preset,
    uploads: state.uploadsById,
  })

  if (notes.length > 0) {
    toast(notes.join(' · '))
  }

  const { prompt, ...rest } = input

  return {
    ...rest,
    prompts: { ...state.prompts, [input.tab]: prompt },
  }
}

export const useGeneratorStore = createDraftStore<GeneratorState, z.infer<typeof DraftSchema>>({
  name: STORAGE_KEYS.videoDraft,
  version: 3,
  schema: DraftSchema,
  create: createGeneratorState,
  partialize: (state) => {
    return omit(state, ['uploadsById', 'activeCount'])
  },
  normalize: normalizeDraft,
})

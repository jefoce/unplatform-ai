'use client'

import { isNil, omit } from 'lodash-es'
import { z } from 'zod'

import { normalizeForPreset } from '@/core/normalize-input'
import { DEFAULT_VIDEO_PRESET_ID, findPreset, getPreset } from '@/core/presets'
import { PRESET_ICONS } from '@/core/presets/common/icon'
import { isCustomPresetId } from '@/core/presets/custom'
import { resolveReuseModel } from '@/core/presets/model-successors'
import { FrameSlotsSchema, GENERATOR_TABS } from '@/core/schemas/generation-record'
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

  const resolved = resolveReuseModel({
    kind: 'video',
    modelId: state.presetId,
    options: {
      aspectRatio: state.aspectRatio,
      resolution: state.resolution,
      duration: state.duration,
      audio: state.audio,
    },
  })

  const preset = findPreset(resolved.presetId) ?? getPreset(DEFAULT_VIDEO_PRESET_ID)

  const { input } = normalizeForPreset({
    input: inputFromState(state),
    preset,
    uploads: state.uploadsById,
  })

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

'use client'

import { isEmpty, isNil, omit } from 'lodash-es'
import { toast } from 'sonner'
import { z } from 'zod'

import { isNonEmptyString, isRecord } from '@/core/guards'
import { normalizeForPreset } from '@/core/normalize-input'
import { DEFAULT_VIDEO_PRESET_ID, findPreset, getPreset } from '@/core/presets'
import { PRESET_ICONS } from '@/core/presets/common/icon'
import { isCustomPresetId } from '@/core/presets/custom'
import { reuseInputFor } from '@/core/presets/reuse-input'
import { VIDEO_QUALITIES } from '@/core/presets/video/types'
import { FrameSlotsSchema, GENERATOR_TABS } from '@/core/schemas/generation-record'
import { LocalRunSchema } from '@/core/schemas/local-run'
import { storedEnum } from '@/core/schemas/stored-enum'
import { createDraftStore } from '@/lib/create-draft-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { createGeneratorState } from './store-actions'
import { inputFromState } from './store-draft'
import type { GeneratorState } from './store-state'

const PromptMapSchema = z.object({
  frames: z.string(),
  references: z.string(),
  edit: z.string().default(''),
  unknown: z.string().default(''),
})

const ParkedSchema = z.object({
  presetId: z.string(),
  audio: z.boolean(),
  duration: z.number(),
  aspectRatio: z.string(),
  resolution: z.string(),
  quality: storedEnum(VIDEO_QUALITIES).nullable().default(null),
  references: z.array(z.string()),
  seed: z.number().nullable(),
  local: LocalRunSchema.nullable().default(null),
  modelTitle: z.string().nullable().default(null),
  modelBadge: z.string().nullable().default(null),
  modelIcon: z.enum(PRESET_ICONS).default('sparkles'),
})

const DraftSchema = ParkedSchema.extend({
  tab: storedEnum(GENERATOR_TABS),
  prompts: PromptMapSchema,
  parked: ParkedSchema.nullable().default(null),
  frames: FrameSlotsSchema,
  editSource: z.string().nullable().optional(),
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

  if (!isEmpty(notes)) {
    toast(notes.join(' · '))
  }

  const { prompt, ...rest } = input

  return {
    ...rest,
    prompts: { ...state.prompts, [input.tab]: prompt },
  }
}

/**
 * Fills the audio preference from the preset for drafts saved before it existed.
 */
function migrateDraft(value: unknown): unknown {
  if (!isRecord(value)) {
    return value
  }

  if (!isNil(value.audio)) {
    return value
  }

  let presetId = DEFAULT_VIDEO_PRESET_ID

  if (isNonEmptyString(value.presetId)) {
    presetId = value.presetId
  }

  const preset = findPreset(presetId) ?? getPreset(DEFAULT_VIDEO_PRESET_ID)

  return { ...value, audio: preset.audio.default }
}

export const useGeneratorStore = createDraftStore<GeneratorState, z.infer<typeof DraftSchema>>({
  name: STORAGE_KEYS.videoDraft,
  version: 3,
  schema: DraftSchema,
  create: createGeneratorState,
  partialize: (state) => {
    return omit(state, ['uploadsById', 'activeCount'])
  },
  migrate: migrateDraft,
  normalize: normalizeDraft,
})

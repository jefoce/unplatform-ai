'use client'

import { isEmpty, isEqual, isNil, keyBy, omit, pick } from 'lodash-es'
import { toast } from 'sonner'

import { normalizeForPreset } from '@/core/normalize-input'
import { DEFAULT_VIDEO_PRESET_ID, findPreset, getPreset } from '@/core/presets'
import { isCustomPresetId } from '@/core/presets/custom'
import { canonicalizePrompt, referenceSlots } from '@/core/prompt-tokens'

import { inputFromState, sideFor } from './store-draft'
import { clampReferenceDuration } from './store-helpers'
import type { GeneratorGetState, GeneratorSetState, GeneratorState } from './store-state'

type LoadActions = Pick<GeneratorState, 'loadInput' | 'normalizeLoaded'>

/** Loading a saved input and normalizing the current draft. */
export function createLoadActions(set: GeneratorSetState, get: GeneratorGetState): LoadActions {
  return {
    loadInput: (input, uploads) => {
      const cache = { ...get().uploadsById, ...keyBy(uploads, 'id') }
      const found = findPreset(input.presetId)

      if (isNil(found) && isCustomPresetId(input.presetId)) {
        set((state) => {
          return {
            ...sideFor(state, input.tab),
            ...omit(input, 'prompt'),
            prompts: { ...state.prompts, [input.tab]: input.prompt },
            uploadsById: cache,
          }
        })

        return []
      }

      const preset = found ?? getPreset(DEFAULT_VIDEO_PRESET_ID)

      if (!found) {
        toast(`Model no longer available, switched to ${preset.title}`)
      }

      const { input: normalized, notes } = normalizeForPreset({ input, preset, uploads: cache })
      const duration = clampReferenceDuration({ input: normalized, uploads: cache, preset })

      set((state) => {
        return {
          ...sideFor(state, input.tab),
          ...omit(normalized, 'prompt'),
          duration,
          prompts: { ...state.prompts, [input.tab]: input.prompt },
          uploadsById: cache,
        }
      })

      return notes
    },
    normalizeLoaded: () => {
      const state = get()
      const found = findPreset(state.presetId)

      if (isNil(found) && isCustomPresetId(state.presetId)) {
        return
      }

      const preset = found ?? getPreset(DEFAULT_VIDEO_PRESET_ID)

      const { input, notes } = normalizeForPreset({
        input: inputFromState(state),
        preset,
        uploads: state.uploadsById,
      })

      if (!isEmpty(notes)) {
        toast(notes.join(' · '))
      }

      const duration = clampReferenceDuration({ input, uploads: state.uploadsById, preset })

      const { counts } = referenceSlots(input.references, (id) => {
        return state.uploadsById[id]?.kind
      })

      // The images belong to the side on show, so only its prompt can name them.
      const tab = state.tab === 'edit' ? 'edit' : 'references'
      const prompts = { ...state.prompts, [tab]: canonicalizePrompt(state.prompts[tab], counts) }
      const next = omit({ ...input, duration, prompts }, 'prompt')

      if (!isEqual(pick(state, Object.keys(next)), next)) {
        set(next)
      }
    },
  }
}

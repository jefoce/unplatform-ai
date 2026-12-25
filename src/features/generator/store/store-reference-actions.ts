'use client'

import { getPreset } from '@/core/presets'
import { presetForTab } from '@/core/video-edit/edit-preset'

import { inputFromState } from './store-draft'
import { clampReferenceDuration, kindCounts } from './store-helpers'
import type { GeneratorSetState, GeneratorState } from './store-state'

type ReferenceActions = Pick<
  GeneratorState,
  'addReferences' | 'replaceReference' | 'removeReference'
>

/** Reference add, replace and remove actions, kept out of the store creator. */
export function createReferenceActions(set: GeneratorSetState): ReferenceActions {
  return {
    addReferences: (items) => {
      set((state) => {
        const preset = presetForTab(getPreset(state.presetId), state.tab)
        const uploadsById = { ...state.uploadsById }
        const references = [...state.references]
        const counts = kindCounts(references, uploadsById)

        for (const item of items) {
          uploadsById[item.id] = item

          if (references.includes(item.id)) {
            continue
          }

          if (item.kind !== 'unknown' && counts[item.kind] >= preset.references[item.kind]) {
            continue
          }

          references.push(item.id)

          if (item.kind !== 'unknown') {
            counts[item.kind] += 1
          }
        }

        const duration = clampReferenceDuration({
          input: inputFromState({ ...state, references }),
          uploads: uploadsById,
          preset,
        })

        return { references, uploadsById, duration }
      })
    },
    replaceReference: (id, upload) => {
      set((state) => {
        // The slot is gone, or the upload already has its own slot.
        const hasSlot = state.references.includes(id)
        const isTaken = upload.id !== id && state.references.includes(upload.id)

        if (!hasSlot || isTaken) {
          return state
        }

        const uploadsById = { ...state.uploadsById, [upload.id]: upload }

        const references = state.references.map((ref) => {
          const nextRef = ref === id ? upload.id : ref

          return nextRef
        })

        const preset = presetForTab(getPreset(state.presetId), state.tab)

        const duration = clampReferenceDuration({
          input: inputFromState({ ...state, references }),
          uploads: uploadsById,
          preset,
        })

        return { references, uploadsById, duration }
      })
    },
    removeReference: (id) => {
      set((state) => {
        const references = state.references.filter((ref) => {
          return ref !== id
        })

        const preset = presetForTab(getPreset(state.presetId), state.tab)

        const duration = clampReferenceDuration({
          input: inputFromState({ ...state, references }),
          uploads: state.uploadsById,
          preset,
        })

        return { references, duration }
      })
    },
  }
}

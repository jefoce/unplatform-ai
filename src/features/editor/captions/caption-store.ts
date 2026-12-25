'use client'

import { isNil } from 'lodash-es'

import { useEditorStore } from '../editor-store'
import { captionTargets } from './make-captions'

/** Clips that captions would listen to right now. */
export function useCaptionCount(): number {
  return useEditorStore((state) => {
    if (isNil(state.project)) {
      return 0
    }

    const picked = [state.selectedId ?? '', ...state.extraIds]

    return captionTargets(state.project, picked).length
  })
}

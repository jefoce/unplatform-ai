import { createContext, useContext } from 'react'

import type { StageEditor } from './stage-editor'

export const EditorContext = createContext<StageEditor | null>(null)

/** The editor of the open scene, null until 3D has loaded. */
export function useStageEditor(): StageEditor | null {
  return useContext(EditorContext)
}

import type { MediaKind } from '../media/media-types'
import type { ToolSource } from '../schemas/tool-record'

/**
 * Input picked for a tool run in the prompt bar.
 */
export interface ToolModeInput {
  source: ToolSource
  title: string
  mediaKind: MediaKind
  recordId: string | null
  versionId: string | null
}

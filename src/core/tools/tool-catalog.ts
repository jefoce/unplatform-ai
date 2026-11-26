import type { ToolKind } from '../edits/tool-availability'
import type { MediaKind } from '../media/media-types'
import type { UpaiToolOption } from '../protocol/upai-tools'
import type { ToolRole } from './tool-types'

export interface ToolCatalogEntry {
  label: string
  verb: string
  media: MediaKind
  roles: ToolRole[]
  models: string[]
  options: UpaiToolOption[]
}

export type ToolCatalog = Record<ToolKind, ToolCatalogEntry>

import type { UpaiSizeMap } from '../protocol/upai'

export interface ToolSizeTable {
  defaultResolution: string
  defaultAspectRatio: string
  sizes: UpaiSizeMap
}

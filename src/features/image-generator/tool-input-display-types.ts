import type { ImageGridItem } from '@/lib/feed/output-items'

/**
 * Readable input slot data for a tool run.
 */
export interface ToolInputDisplay {
  title: string | null
  thumbSrc: string | null
  versionCount: number
  versionNumber: number | null
  imageItem: ImageGridItem | null
}

import type { ImageGridItem } from '@/lib/feed/output-items'

/**
 * Upload metadata a tool editor needs to open on the input.
 */
export interface ToolInputUpload {
  uploadId: string
  src: string
  width: number
  height: number
  hasAlpha: boolean
}

/**
 * Readable input slot data for a tool run.
 */
export interface ToolInputDisplay {
  title: string | null
  thumbSrc: string | null
  versionCount: number
  versionNumber: number | null
  imageItem: ImageGridItem | null
  upload: ToolInputUpload | null
}

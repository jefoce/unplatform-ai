import type { ViewerZoom } from './zoom-math'

const viewerZooms = new Map<string, ViewerZoom>()

/**
 * Key for one history record, shared by the details stage and the compare overlay.
 */
export function recordZoomKey(recordId: string): string {
  return `record:${recordId}`
}

/**
 * Key for one preview item, shared while the preview modal stays open.
 */
export function previewZoomKey(itemId: string): string {
  return `preview:${itemId}`
}

/**
 * Last zoom and pan for a key, if it was still open.
 */
export function getViewerZoom(key: string): ViewerZoom | undefined {
  return viewerZooms.get(key)
}

/**
 * Stores the zoom and pan for a key.
 */
export function setViewerZoom(key: string, zoom: ViewerZoom): void {
  viewerZooms.set(key, zoom)
}

/**
 * Drops every stored view when the viewer closes.
 */
export function clearViewerZooms(): void {
  viewerZooms.clear()
}

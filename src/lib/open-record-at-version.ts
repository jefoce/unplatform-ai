import type { RecordKind } from '@/core/feed/grid-item'

export interface OpenRecordAtVersionParams {
  recordId: string
  versionId: string
  kind: RecordKind

  /**
   * Feed item the viewer selects, so navigation uses the clicked card's id.
   * Defaults to the record id.
   */
  selectedId?: string
}

type OpenRecordAtVersionHandler = (params: OpenRecordAtVersionParams) => void

const handlers = new Set<OpenRecordAtVersionHandler>()

/**
 * Lets a mounted viewer answer open requests.
 * Returns the unregister function.
 */
export function registerOpenRecordAtVersion(handler: OpenRecordAtVersionHandler): () => void {
  handlers.add(handler)

  return () => {
    handlers.delete(handler)
  }
}

/**
 * Opens one record at one edit version in the mounted viewer.
 */
export function openRecordAtVersion(params: OpenRecordAtVersionParams): void {
  for (const handler of handlers) {
    handler(params)
  }
}

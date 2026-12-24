/** Bytes on disk by model id, for models that are not in the list yet. */
export type MlxSpareBytes = Readonly<Record<string, number>>

interface PlannedDownload {
  id: string
  bytes: number
}

/** What a download still has to fetch. Files that are there already are used. */
export function bytesLeftOf(download: PlannedDownload, spareBytes: MlxSpareBytes): number {
  const { id, bytes } = download

  return Math.max(bytes - (spareBytes[id] ?? 0), 0)
}

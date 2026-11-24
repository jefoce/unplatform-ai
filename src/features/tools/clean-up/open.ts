interface OpenCleanUpParams {
  recordId: string
  versionId: string
}

/**
 * Opens the clean up panel on an edit version.
 * Not implemented yet, the tools menu calls it once the panel lands.
 */
export function openCleanUp(params: OpenCleanUpParams): void {
  throw new Error(`openCleanUp is not implemented for ${params.versionId}`)
}

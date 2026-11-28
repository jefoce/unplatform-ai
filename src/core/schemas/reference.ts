/**
 * One media reference, optionally pinned to one version of its record.
 */
export interface MediaRef {
  id: string
  versionId?: string
  refVersionId?: string | null
}

interface RefVersionParams {
  versionId?: string | null
  refVersionId?: string | null
}

/**
 * Version a reference is pinned to.
 * Mask refs carry `refVersionId`, newer refs carry `versionId`.
 */
export function refVersionId(params: RefVersionParams): string | null {
  const { versionId, refVersionId } = params

  return versionId ?? refVersionId ?? null
}

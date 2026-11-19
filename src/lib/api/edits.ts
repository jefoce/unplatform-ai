import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { apiDelete, apiPatch, apiPost, fetcher } from '@/lib/fetcher'

import { withQuery } from './query'
import { editStackKey } from './swr-keys'

/**
 * @public
 */
export function getEditStack(recordId: string): Promise<EditStack> {
  return fetcher<EditStack>(editStackKey(recordId))
}

interface SetEditCoverParams {
  recordId: string
  versionId: string
}

/**
 * @public
 */
export function setEditCover(params: SetEditCoverParams): Promise<EditStack> {
  const { recordId, versionId } = params

  return apiPatch<EditStack>(`${editStackKey(recordId)}/cover`, { coverId: versionId })
}

interface RemoveEditVersionParams {
  recordId: string
  versionId: string
  hasChildren: boolean
}

/**
 * @public
 */
export function removeEditVersion(params: RemoveEditVersionParams): Promise<void> {
  const { recordId, versionId, hasChildren } = params
  const url = `${editStackKey(recordId)}/versions/${encodeURIComponent(versionId)}`
  const confirm = hasChildren ? '1' : undefined

  return apiDelete<void>(withQuery(url, { confirm }))
}

/**
 * @public
 */
export function removeEditStack(recordId: string): Promise<void> {
  return apiDelete<void>(editStackKey(recordId))
}

interface DetachEditVersionParams {
  recordId: string
  versionId: string
}

export interface DetachEditVersionResult {
  recordId: string
}

interface SetEditVersionEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

export interface EditVersionEdgeResult {
  file: string
  edge: ToolEdgeMode
}

/**
 * Rebuilds one alpha version from its stored mask.
 * @public
 */
export function setEditVersionEdge(
  params: SetEditVersionEdgeParams,
): Promise<EditVersionEdgeResult> {
  const { recordId, versionId, edge } = params
  const url = `${editStackKey(recordId)}/versions/${encodeURIComponent(versionId)}/alpha`

  return apiPost<EditVersionEdgeResult>(url, { edge })
}

/**
 * @public
 */
export function detachEditVersion(
  params: DetachEditVersionParams,
): Promise<DetachEditVersionResult> {
  const { recordId, versionId } = params

  return apiPost<DetachEditVersionResult>(`${editStackKey(recordId)}/detach`, { versionId })
}

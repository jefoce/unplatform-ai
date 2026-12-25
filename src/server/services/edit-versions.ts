import 'server-only'

import { isNil, uniq } from 'lodash-es'
import { z } from 'zod'

import { versionsRemovedBy } from '@/core/edits/full-output'
import { editDeleteRules, removeEditVersion } from '@/core/edits/version-delete'
import { setEditCover } from '@/core/edits/version-tree'
import { isNonEmptyString } from '@/core/guards'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { syncRecordEditSummary } from '@/server/edits/record-summary'
import { HttpError } from '@/server/errors'
import { removeEditVersionFiles } from '@/server/fs/edit-files'
import { jsonResponse, zodError } from '@/server/http'
import { assertNoPendingJobUsesRecord } from '@/server/jobs/record-delete-guard'
import { cancelToolsForRecords } from '@/server/jobs/tool-queue'
import { discardAttachedGeneration } from '@/server/jobs/video-edit-result'
import { readEditStack, updateEditStack } from '@/server/repos/edit-stacks'
import { readJsonBody } from '@/server/request-guard'
import { discardAttachedImage } from '@/server/services/image-actions'

const CoverParamsSchema = z.object({ 'record-id': z.uuid() })
const CoverBodySchema = z.object({ coverId: z.uuid() })

const VersionParamsSchema = z.object({
  'record-id': z.uuid(),
  'version-id': z.uuid(),
})

const VersionQuerySchema = z.object({
  confirm: z.enum(['1', 'true']).optional(),
})

interface EditCoverRouteParams {
  'record-id': string
}

export interface EditCoverRouteContext {
  params: Promise<EditCoverRouteParams>
}

interface EditVersionRouteParams {
  'record-id': string
  'version-id': string
}

export interface EditVersionRouteContext {
  params: Promise<EditVersionRouteParams>
}

interface DeletableParams {
  recordId: string
  versionId: string
  confirm: string | undefined
}

function assertDeletable(params: DeletableParams, stack: EditStack): void {
  const { versionId, confirm } = params

  const version = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(version)) {
    throw new HttpError(404, 'Version not found')
  }

  const rules = editDeleteRules(stack, versionId)

  if (!rules.canDelete) {
    throw new HttpError(400, 'The original version cannot be deleted')
  }

  if (rules.requiresConfirm && isNil(confirm)) {
    throw new HttpError(409, 'Version has children. Confirm to delete it.')
  }
}

function discardedGenerationIds(removed: readonly EditVersion[], remaining: EditStack): string[] {
  const keptGenerationIds = new Set(
    remaining.versions
      .map((entry) => {
        return entry.generationId
      })
      .filter(isNonEmptyString),
  )

  return uniq(
    removed
      .map((entry) => {
        return entry.generationId
      })
      .filter(isNonEmptyString),
  ).filter((generationId) => {
    return !keptGenerationIds.has(generationId)
  })
}

interface CancelRemovedToolsParams {
  recordId: string
  versionId: string
  generationIds: readonly string[]
}

async function cancelRemovedTools(params: CancelRemovedToolsParams): Promise<void> {
  const { recordId, versionId, generationIds } = params
  const attempts = [cancelToolsForRecords({ recordIds: [recordId], versionId })]

  for (const generationId of generationIds) {
    attempts.push(cancelToolsForRecords({ recordIds: [generationId] }))
  }

  const results = await Promise.allSettled(attempts)

  for (const result of results) {
    if (result.status === 'rejected') {
      throw result.reason
    }
  }
}

interface ClearRemovedParams {
  recordId: string
  removed: EditVersion[]
  remaining: EditStack
}

async function clearRemovedVersions(params: ClearRemovedParams): Promise<void> {
  const { recordId, removed, remaining } = params

  for (const version of removed) {
    await removeEditVersionFiles(recordId, version)
  }

  const generationIds = discardedGenerationIds(removed, remaining)

  for (const generationId of generationIds) {
    await discardAttachedImage(generationId)
    await discardAttachedGeneration(generationId)
  }
}

export async function patchEditCover(
  request: Request,
  context: EditCoverRouteContext,
): Promise<Response> {
  const params = CoverParamsSchema.safeParse(await context.params)

  if (!params.success) {
    return zodError(params.error)
  }

  const body = CoverBodySchema.safeParse(await readJsonBody(request))

  if (!body.success) {
    return zodError(body.error)
  }

  const { 'record-id': recordId } = params.data
  const { coverId } = body.data
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    throw new HttpError(404, 'Edit stack not found')
  }

  const version = stack.versions.find((entry) => {
    return entry.id === coverId
  })

  if (isNil(version)) {
    throw new HttpError(400, 'Version not found')
  }

  const next = await updateEditStack(recordId, (current) => {
    return setEditCover(current, coverId)
  })

  if (isNil(next)) {
    throw new HttpError(400, 'Only a completed version can be the cover')
  }

  await syncRecordEditSummary(recordId)

  return jsonResponse(next)
}

export async function deleteEditVersion(
  request: Request,
  context: EditVersionRouteContext,
): Promise<Response> {
  const params = VersionParamsSchema.safeParse(await context.params)

  if (!params.success) {
    return zodError(params.error)
  }

  const query = VersionQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))

  if (!query.success) {
    return zodError(query.error)
  }

  const { 'record-id': recordId, 'version-id': versionId } = params.data
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    throw new HttpError(404, 'Edit stack not found')
  }

  assertDeletable({ recordId, versionId, confirm: query.data.confirm }, stack)

  const removed = versionsRemovedBy(stack.versions, versionId)

  for (const version of removed) {
    await assertNoPendingJobUsesRecord({ recordId, versionId: version.id })
  }

  const planned = removeEditVersion(stack, versionId)

  if (isNil(planned)) {
    throw new HttpError(409, 'The stack changed. Reload and try again.')
  }

  await cancelRemovedTools({
    recordId,
    versionId,
    generationIds: discardedGenerationIds(removed, planned),
  })

  const next = await updateEditStack(recordId, (current) => {
    return removeEditVersion(current, versionId)
  })

  if (isNil(next)) {
    throw new HttpError(409, 'The stack changed. Reload and try again.')
  }

  await clearRemovedVersions({ recordId, removed, remaining: next })
  await syncRecordEditSummary(recordId)

  return new Response(null, { status: 204 })
}

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { editDeleteRules, removeEditVersion } from '@/core/edits/version-tree'
import { isNonEmptyString } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { removeEditVersionFiles } from '@/server/edits/edit-files'
import { syncRecordEditSummary } from '@/server/edits/record-summary'
import { HttpError } from '@/server/errors'
import { errorResponse, zodError } from '@/server/http'
import { cancelToolsForSource } from '@/server/jobs/tool-queue'
import { readEditStack, updateEditStack } from '@/server/repos/edit-stacks'
import { assertLocalRequest } from '@/server/request-guard'
import { discardAttachedImage } from '@/server/services/image-actions'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({
  'record-id': z.uuid(),
  'version-id': z.uuid(),
})

const QuerySchema = z.object({
  confirm: z.enum(['1', 'true']).optional(),
})

interface EditVersionRouteParams {
  'record-id': string
  'version-id': string
}

interface EditVersionRouteContext {
  params: Promise<EditVersionRouteParams>
}

async function discardGenerationOf(version: EditVersion): Promise<void> {
  if (!isNonEmptyString(version.generationId)) {
    return
  }

  await discardAttachedImage(version.generationId)
}

export async function DELETE(request: Request, context: EditVersionRouteContext) {
  try {
    assertLocalRequest(request)
    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const query = QuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))

    if (!query.success) {
      return zodError(query.error)
    }

    const { 'record-id': recordId, 'version-id': versionId } = params.data
    const stack = await readEditStack(recordId)

    if (isNil(stack)) {
      throw new HttpError(404, 'Edit stack not found')
    }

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

    if (rules.requiresConfirm && isNil(query.data.confirm)) {
      throw new HttpError(409, 'Version has children. Confirm to delete it.')
    }

    const next = await updateEditStack(recordId, (current) => {
      return removeEditVersion(current, versionId)
    })

    if (isNil(next)) {
      throw new HttpError(409, 'The stack changed. Reload and try again.')
    }

    await cancelToolsForSource({ recordId, versionId })
    await removeEditVersionFiles(recordId, version)
    await discardGenerationOf(version)
    await syncRecordEditSummary(recordId)

    return new Response(null, { status: 204 })
  } catch (error) {
    return errorResponse(error)
  }
}

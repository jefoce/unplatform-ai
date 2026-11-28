import { isNil } from 'lodash-es'
import { z } from 'zod'

import { HttpError } from '@/server/errors'
import { writeFileAtomic } from '@/server/fs/atomic-file'
import { resolveMediaRef } from '@/server/fs/media-ref'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { readEditStack } from '@/server/repos/edit-stacks'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { withLock } from '@/server/sync/lock'
import { applyStoredMask } from '@/server/tools/matting/stored-mask'

export const dynamic = 'force-dynamic'

const ParamsSchema = z.object({
  'record-id': z.uuid(),
  'version-id': z.uuid(),
})

const BodySchema = z.object({
  edge: z.enum(['soft', 'hard']),
})

interface EditAlphaRouteParams {
  'record-id': string
  'version-id': string
}

interface EditAlphaRouteContext {
  params: Promise<EditAlphaRouteParams>
}

async function fileFor(ref: string): Promise<string> {
  const resolved = await resolveMediaRef(ref.split('/'))

  return resolved.absolutePath
}

export async function POST(request: Request, context: EditAlphaRouteContext) {
  try {
    assertLocalRequest(request)

    const params = ParamsSchema.safeParse(await context.params)

    if (!params.success) {
      return zodError(params.error)
    }

    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { 'record-id': recordId, 'version-id': versionId } = params.data

    return await withLock(recordId, async () => {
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

      const maskRef = version.masks?.[0]

      if (!version.hasAlpha || isNil(maskRef)) {
        throw new HttpError(400, 'This version has no stored alpha mask')
      }

      const source = await fileFor(version.file)
      const mask = await fileFor(maskRef)

      const result = await applyStoredMask({ source, mask, edge: body.data.edge })

      await writeFileAtomic(source, result.data)

      return jsonResponse({ file: version.file, edge: body.data.edge })
    })
  } catch (error) {
    return errorResponse(error)
  }
}

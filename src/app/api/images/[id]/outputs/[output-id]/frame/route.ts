import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { getImage } from '@/server/repos/images'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { createLinkUpload } from '@/server/services/uploads'
import { withLock } from '@/server/sync/lock'
import { resolveRefVersion } from '@/server/tools/source'

const FrameBodySchema = z.object({
  versionId: z.string().min(1).optional(),
})

interface FrameParams {
  id: string
  'output-id': string
}

interface FrameRouteContext {
  params: Promise<FrameParams>
}

/** Links a saved output into uploads, so the video tab can use it as a frame. */
export async function POST(request: Request, { params }: FrameRouteContext) {
  try {
    assertLocalRequest(request)
    const { id, 'output-id': outputId } = await params

    const raw = await readJsonBody(request).catch(() => {
      return {}
    })

    const body = FrameBodySchema.safeParse(raw)

    if (!body.success) {
      return zodError(body.error)
    }

    return await withLock(id, async () => {
      const record = await getImage(id)

      if (!record) {
        return jsonError({ status: 404, error: 'Image not found' })
      }

      const versionId = body.data.versionId

      const output = record.outputs.find((item) => {
        return item.id === outputId
      })

      if (isNil(versionId)) {
        if (isNil(output)) {
          return jsonError({ status: 404, error: 'Output not found' })
        }

        if (output.status !== 'saved') {
          return jsonError({ status: 409, error: 'Image is not saved' })
        }
      }

      const source = await resolveRefVersion({
        ref: { id, versionId },
        kind: 'image',
        action: 'Frame',
        outputId,
      })

      const file = source.file

      if (isNil(file)) {
        return jsonError({ status: 409, error: 'Image is not saved' })
      }

      const stats = await fs.stat(file).catch(() => {
        return null
      })

      if (stats?.isFile() !== true) {
        return jsonError({ status: 404, error: 'Image file not found' })
      }

      const item = await createLinkUpload({
        absPath: file,
        sourceRecordId: id,
        refVersionId: source.parentVersionId,
        sourceOutputId: outputId,
      })

      return jsonResponse(item, { status: 201 })
    })
  } catch (error) {
    return errorResponse(error)
  }
}

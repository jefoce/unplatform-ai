import { isNil } from 'lodash-es'
import { z } from 'zod'

import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { folderForPath } from '@/server/repos/folders'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { consumeNativePick } from '@/server/services/native-picks'
import { createGenerationLinkUpload, createLinkUpload } from '@/server/services/uploads'

const FolderLinkSchema = z.object({ folderId: z.string().min(1), relPath: z.string().min(1) })

const AbsPathLinkSchema = z.object({ absPath: z.string().min(1) })

const GenerationLinkSchema = z.object({
  generationId: z.string().min(1),
  versionId: z.string().min(1).optional(),
})

const BodySchema = z.union([FolderLinkSchema, AbsPathLinkSchema, GenerationLinkSchema])

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const input = body.data

    if ('generationId' in input) {
      return jsonResponse(await createGenerationLinkUpload(input.generationId, input.versionId), {
        status: 201,
      })
    }

    if ('absPath' in input) {
      const match = await folderForPath(input.absPath)

      if (isNil(match) && !consumeNativePick(input.absPath)) {
        throw new HttpError(403, 'Path is not in a connected folder')
      }

      return jsonResponse(await createLinkUpload({ absPath: input.absPath }), { status: 201 })
    }

    const item = await createLinkUpload({
      absPath: '',
      folderId: input.folderId,
      relPath: input.relPath,
    })

    return jsonResponse(item, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

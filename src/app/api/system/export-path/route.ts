import { z } from 'zod'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import { errorResponse } from '@/server/http'
import { parentJsonRoute } from '@/server/parent-guard'
import { assertLocalRequest } from '@/server/request-guard'
import { rememberExportFolder, rememberPickedPath } from '@/server/services/export-tokens'

const ExportFileSchema = z.object({ path: z.string().trim().min(1) })

const ExportFolderSchema = z.object({
  folder: z.string().trim().min(1),
  uses: z.number().int().min(1).max(HISTORY_BATCH_MAX),
})

const BodySchema = z.union([ExportFileSchema, ExportFolderSchema])

/**
 * Desktop parent only: registers the path or folder its dialog returned.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await parentJsonRoute({
      request,
      schema: BodySchema,
      apply: async (body) => {
        if ('folder' in body) {
          rememberExportFolder(body.folder, body.uses)

          return
        }

        await rememberPickedPath(body.path)
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

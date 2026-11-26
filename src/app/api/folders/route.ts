import { z } from 'zod'

import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { addFolder, listFolders } from '@/server/repos/folders'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { consumeNativePick } from '@/server/services/native-picks'

const BodySchema = z.object({ path: z.string().trim().min(1) })

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listFolders())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    if (!consumeNativePick(body.data.path)) {
      throw new HttpError(403, 'Folder must come from the system picker')
    }

    return jsonResponse(await addFolder(body.data), { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

import { isNil } from 'lodash-es'

import { CleanUpPreviewRequestSchema } from '@/core/tools/clean-up-preview'
import { streamFile } from '@/server/fs/range-response'
import { cancelledResponse, errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { readCleanUpWorkingFile, runCleanUpPreview } from '@/server/tools/clean-up/preview'
import { toolErrorResponse } from '@/server/tools/common'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = CleanUpPreviewRequestSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const result = await runCleanUpPreview({ request: body.data, signal: request.signal })

    return jsonResponse(result)
  } catch (error) {
    if (request.signal.aborted) {
      return cancelledResponse()
    }

    return toolErrorResponse(error)
  }
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const token = new URL(request.url).searchParams.get('token')

    if (isNil(token)) {
      return jsonError({ status: 404, error: 'Preview not found' })
    }

    const file = await readCleanUpWorkingFile(token)

    if (isNil(file)) {
      return jsonError({ status: 404, error: 'Preview not found' })
    }

    return await streamFile({
      absPath: file,
      request,
      opts: { cacheControl: 'no-store' },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

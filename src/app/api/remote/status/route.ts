import { isNil } from 'lodash-es'

import { errorResponse, jsonResponse } from '@/server/http'
import { trackedRemoteBytes } from '@/server/remote/remote-cap'
import { listUploads } from '@/server/repos/uploads'
import { assertLocalRequest } from '@/server/request-guard'
import { secretsReadyForRead } from '@/server/secrets'
import { getObjectStore } from '@/server/storage/registry'

/** Tells the client whether cloud storage exists, so validation can warn early. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    await secretsReadyForRead()

    return jsonResponse({
      configured: !isNil(getObjectStore()),
      mock: Boolean(process.env.REMOTE_MOCK?.trim()),
      storedBytes: trackedRemoteBytes(await listUploads()),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

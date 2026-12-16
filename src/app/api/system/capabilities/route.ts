import { isNonEmptyString } from '@/core/guards'
import type { SystemCapabilities } from '@/core/types'
import { isToolModelMockMode } from '@/server/config/mock-mode'
import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { getSystem } from '@/server/system'

function isE2EModelDownloadMock(): boolean {
  if (process.env.E2E !== '1') {
    return false
  }

  return isNonEmptyString(process.env.E2E_MODEL_DOWNLOAD?.trim())
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const hasDialog = await getSystem().canChooseFiles()

    const result: SystemCapabilities = {
      chooseFiles: hasDialog,
      chooseFolder: hasDialog,
      platform: process.platform,
      mockTools: isToolModelMockMode() && !isE2EModelDownloadMock(),
    }

    return jsonResponse(result)
  } catch (error) {
    return errorResponse(error)
  }
}

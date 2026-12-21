import { enginePlatformKey, isEnginePlatformSupported } from '@/core/engines/engine-pack'
import { getCudaProbe } from '@/server/engines/cuda-probe'
import { listEnginePackViews } from '@/server/engines/status'
import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    const platform = enginePlatformKey(process.platform, process.arch)
    const isSupported = isEnginePlatformSupported(platform)
    const [probe, packs] = await Promise.all([getCudaProbe(), listEnginePackViews(platform)])

    return jsonResponse({ platform, supported: isSupported, probe, packs })
  } catch (error) {
    return errorResponse(error)
  }
}

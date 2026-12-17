import { EngineDeviceSettingSchema } from '@/core/settings/engine-device'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { readEngineDevice, writeEngineDevice } from '@/server/settings/store'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(readEngineDevice())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PUT(request: Request) {
  try {
    assertLocalRequest(request)
    const body = EngineDeviceSettingSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    writeEngineDevice(body.data)

    return jsonResponse(body.data)
  } catch (error) {
    return errorResponse(error)
  }
}

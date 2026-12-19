import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { listImageHistory } from '@/server/services/history-list'
import { submitImage } from '@/server/services/image-submit'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return await listImageHistory(request)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await submitImage(request)
  } catch (error) {
    return errorResponse(error)
  }
}

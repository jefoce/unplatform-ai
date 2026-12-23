import { errorResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { submitGeneration } from '@/server/services/generation-submit'
import { listGenerationHistory } from '@/server/services/history-list'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return await listGenerationHistory(request)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)

    return await submitGeneration(request)
  } catch (error) {
    return errorResponse(error)
  }
}

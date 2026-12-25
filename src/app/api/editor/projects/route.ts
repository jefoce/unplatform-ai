import { listEditorProjects } from '@/server/editor/projects'
import { errorResponse, jsonResponse } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listEditorProjects())
  } catch (error) {
    return errorResponse(error)
  }
}

import { isNil } from 'lodash-es'

import { ToolAvailableQuerySchema } from '@/core/api/tools'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { assertLocalRequest } from '@/server/request-guard'
import { listAvailableTools } from '@/server/services/tool-availability'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)
    const url = new URL(request.url)
    const query = ToolAvailableQuerySchema.safeParse(Object.fromEntries(url.searchParams))

    if (!query.success) {
      return zodError(query.error)
    }

    const tools = await listAvailableTools()
    const { role, kind } = query.data

    const filtered = tools.filter((tool) => {
      if (!isNil(role) && tool.role !== role) {
        return false
      }

      if (!isNil(kind) && tool.kind !== kind) {
        return false
      }

      return true
    })

    return jsonResponse(filtered)
  } catch (error) {
    return errorResponse(error)
  }
}

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { ToolCreateSchema } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { startTool } from '@/server/jobs/tool-queue'
import { listTools, saveTool } from '@/server/repos/tools'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    assertLocalRequest(request)

    return jsonResponse(await listTools())
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request)
    const body = ToolCreateSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { role, engine, source, fromVersionId, inputs, binding, sessionId } = body.data

    if (engine === 'custom' && isNil(binding)) {
      throw new HttpError(400, 'A custom tool needs a binding')
    }

    const now = new Date().toISOString()

    const record: ToolRecord = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      role,
      engine,
      source,
      fromVersionId,
      inputs,
      binding,
      status: 'queued',
      cost: {
        currency: 'USD',
        estimatedUsd: binding?.pricing.usd ?? 0,
        actualUsd: null,
        priceSource: 'unknown',
      },
      outputs: [],
      sessionId,
    }

    const saved = await saveTool(record)

    void startTool(saved.id).catch((error) => {
      console.error('[unplatform-ai] tool start failed', error)
    })

    return jsonResponse(saved, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}

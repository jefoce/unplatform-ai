import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { ToolCreateSchema } from '@/core/api/tools'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import { isVideoToolRole } from '@/core/tools/tool-types'
import { HttpError } from '@/server/errors'
import { errorResponse, jsonResponse, zodError } from '@/server/http'
import { startTool } from '@/server/jobs/tool-queue'
import { listTools, saveTool } from '@/server/repos/tools'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { toolEstimate } from '@/server/services/tool-estimate'
import { assertToolAvailable } from '@/server/tools/availability'
import { toolErrorResponse } from '@/server/tools/common'
import { setEngineDeviceOverride } from '@/server/tools/onnx/engine-process'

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

    const { role, engine, source, fromVersionId, inputs, toolOptions, binding, sessionId } =
      body.data

    const { origin, destination, engineDevice } = body.data

    setEngineDeviceOverride(engineDevice ?? null)

    if (engine === 'custom' && isNil(binding)) {
      throw new HttpError(400, 'A custom tool needs a binding')
    }

    if (isRecordSource(source)) {
      const kind = toolKindForRole(role)

      if (!isNil(kind)) {
        await assertToolAvailable({
          kind,
          recordId: source.recordId,
          versionId: fromVersionId ?? null,
          isVideo: isVideoToolRole(role),
        })
      }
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
      toolOptions,
      binding,
      status: 'queued',
      cost: {
        currency: 'USD',
        estimatedUsd: await toolEstimate(binding),
        actualUsd: null,
        priceSource: 'unknown',
      },
      outputs: [],
      sessionId,
      origin,
      destination: destination ?? 'version',
    }

    const saved = await saveTool(record)

    void startTool(saved.id).catch((error) => {
      console.error('[unplatform-ai] tool start failed', error)
    })

    return jsonResponse(saved, { status: 201 })
  } catch (error) {
    return toolErrorResponse(error)
  }
}

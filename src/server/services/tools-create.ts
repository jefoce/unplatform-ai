import 'server-only'

import { randomUUID } from 'node:crypto'

import { isEmpty, isNil } from 'lodash-es'

import { type ToolCreateBody, ToolCreateSchema } from '@/core/api/tools'
import { newToolCostFields } from '@/core/pricing/source'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import {
  type ToolInputs,
  ToolInputSchemaByRole,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { HttpError } from '../errors'
import { jsonResponse, zodError } from '../http'
import { startTool } from '../jobs/tool-queue'
import { saveTool } from '../repos/tools'
import { readJsonBody } from '../request-guard'
import { secretsReady } from '../secrets'
import { assertToolAvailable } from '../tools/availability'
import { toolErrorResponse } from '../tools/common'
import { idempotencyKeyOf, withIdempotency } from './idempotency'
import { toolEstimate } from './tool-estimate'

function scaleOf(inputs: ToolInputs, kind: ToolKind | null): UpscaleScale | null {
  if (kind !== 'upscale') {
    return null
  }

  const parsed = UpscaleToolInputSchema.safeParse(inputs)

  if (!parsed.success) {
    return null
  }

  return parsed.data.scale
}

/**
 * A mask run must carry the uploaded mask ids before it reaches the queue.
 * Returns the ids to store, or undefined for a tool that takes no mask.
 */
function maskIdsFor(body: ToolCreateBody): string[] | undefined {
  const { role, engine, masks } = body
  const isCustomCleanUp = role === 'clean_up' && engine === 'custom'
  const hasMaskRun = role === 'inpaint' || isCustomCleanUp

  if (hasMaskRun && isEmpty(masks)) {
    throw new HttpError(400, 'A mask is required for this tool')
  }

  if (isEmpty(masks)) {
    return undefined
  }

  return masks
}

/**
 * Validates a tool create request, builds its record and starts its queue run.
 */
export async function createToolFromRequest(request: Request): Promise<Response> {
  try {
    await secretsReady()
    const body = ToolCreateSchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { role, engine, source, fromVersionId, inputs, toolOptions, binding, sessionId } =
      body.data

    const roleInputs = ToolInputSchemaByRole[role].safeParse(inputs)

    if (!roleInputs.success) {
      return zodError(roleInputs.error)
    }

    const { origin, destination } = body.data

    if (engine === 'custom' && isNil(binding)) {
      throw new HttpError(400, 'A custom tool needs a binding')
    }

    const recordMasks = maskIdsFor(body.data)

    const kind = toolKindForRole(role)
    const isRecord = isRecordSource(source)
    const recordId = isRecord ? source.recordId : null

    if (!isNil(kind)) {
      await assertToolAvailable({
        kind,
        recordId,
        versionId: fromVersionId ?? null,
        isVideo: isVideoToolRole(role),
        scale: scaleOf(inputs, kind),
      })
    }

    const estimate = await toolEstimate(binding)

    const saved = await withIdempotency({
      key: idempotencyKeyOf(request),
      isReplay: true,
      run: async () => {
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
          masks: recordMasks,
          toolOptions,
          binding,
          status: 'queued',
          cost: {
            currency: 'USD',
            ...newToolCostFields({ engine, estimate }),
          },
          outputs: [],
          sessionId,
          origin,
          destination: destination ?? 'version',
        }

        const created = await saveTool(record)

        void startTool(created.id).catch((error) => {
          console.error('[unplatform-ai] tool start failed', error)
        })

        return created
      },
    })

    return jsonResponse(saved, { status: 201 })
  } catch (error) {
    return toolErrorResponse(error)
  }
}

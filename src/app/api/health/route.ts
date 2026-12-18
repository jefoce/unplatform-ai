import { isNil } from 'lodash-es'

import { appVersion } from '@/core/app-version'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { isDemoMode } from '@/server/config/mock-mode'
import { errorResponse, jsonResponse } from '@/server/http'
import { downloadQueueIds } from '@/server/jobs/download-queue'
import { imageSendingCount } from '@/server/jobs/image-submit-queue'
import { isBooted } from '@/server/jobs/poller'
import { sendingCount } from '@/server/jobs/submit-queue'
import { listGenerations } from '@/server/repos/generations'
import { listActiveTools } from '@/server/repos/tools'
import { assertLocalRequest } from '@/server/request-guard'
import { bootNonce, desktopMode, hasSession } from '@/server/session'
import { modelPool } from '@/server/tools/onnx/model-pool'

export const dynamic = 'force-dynamic'

const isGenerating = (record: GenerationRecord) => {
  return record.status === 'pending' || (record.status === 'in_progress' && isNil(record.download))
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request, { session: false })
    const records = await listGenerations()
    const tools = (await listActiveTools()).length

    const grace = records.filter((record) => {
      return record.status === 'submitting' && record.submit?.stage === 'grace'
    }).length

    const uploading = records.filter((record) => {
      return record.status === 'submitting' && record.submit?.stage === 'uploading'
    }).length

    const generating = records.filter((record) => {
      return record.provider !== 'custom' && isGenerating(record)
    }).length

    const customVideo = records.filter((record) => {
      return record.provider === 'custom' && isGenerating(record)
    }).length

    const downloadingIds = new Set(
      records
        .filter((record) => {
          return !isNil(record.download)
        })
        .map((record) => {
          return record.id
        }),
    )

    for (const id of downloadQueueIds()) {
      downloadingIds.add(id)
    }

    const body = {
      app: 'unplatform-ai',
      version: appVersion(),
      bootNonce: bootNonce(),
      desktop: desktopMode(),
      demo: isDemoMode(),
      ready: isBooted(),
      generating,
      customVideo,
      downloading: downloadingIds.size,
      sending: sendingCount(),
      imageSending: imageSendingCount(),
      uploading,
      grace,
      tools,
    }

    if (!hasSession(request)) {
      return jsonResponse(body)
    }

    return jsonResponse({
      ...body,
      pid: process.pid,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
      childRssMb: modelPool.stats().childRssMb,
    })
  } catch (error) {
    return errorResponse(error)
  }
}

import 'server-only'

import { isNil } from 'lodash-es'

import type { EndpointTestBody, EndpointTestResult } from '@/core/api/endpoints'
import {
  type UpaiHealth,
  UpaiHealthSchema,
  type UpaiModel,
  UpaiModelListSchema,
  type UpaiSkippedModel,
} from '@/core/protocol/upai'
import type { CustomEndpointLastHealth } from '@/core/schemas/custom-endpoint'
import { generationModels } from '@/core/tools/generation-models'

import { countActiveJobs } from '../catalog/endpoint-active-jobs'
import { writeEndpointModels } from '../catalog/endpoint-model-cache'
import { clearModelCatalog } from '../catalog/model-catalog'
import { isCustomEndpointMockMode } from '../config/mock-mode'
import { HttpError } from '../errors'
import { recordHealthFailure, recordHealthOk } from '../health/endpoint-health'
import { noteEndpointInstance, settleEndpointTestReset } from '../health/endpoint-instance'
import { getEndpointSync } from '../providers/custom/endpoint-source'
import { logSkippedUpaiModels } from '../providers/custom/upai-model-list'
import { resetCustomProviders } from '../providers/registry'
import { normalizeBaseUrl } from '../repos/endpoints'
import { secretsReady } from '../secrets'
import { isNewestTestRun, setTestCacheEntry, startTestRun, testKey } from './endpoint-test-cache'
import {
  fetchJson,
  isBlockedEndpointUrl,
  type TestFailure,
  testFailure,
} from './endpoint-test-http'
import { lastHealthOf, mockTestResult } from './endpoint-test-mock'
import { testFailed, testSucceeded } from './endpoint-test-result'
import { isSavedEndpointUrl, resolveEndpointTestToken } from './endpoint-test-token'

interface SaveTestSuccessParams {
  key: string
  run: number
  endpointId: string | null
  isSavedEndpoint: boolean
  health: UpaiHealth
  video: readonly UpaiModel[]
  image: readonly UpaiModel[]
  skippedVideo: readonly UpaiSkippedModel[]
  skippedImage: readonly UpaiSkippedModel[]
  lastHealth: CustomEndpointLastHealth
}

/**
 * Persists a success only while this run is the newest for its key.
 */
async function saveTestSuccess(params: SaveTestSuccessParams): Promise<boolean> {
  const {
    key,
    run,
    endpointId,
    isSavedEndpoint,
    health,
    video,
    image,
    skippedVideo,
    skippedImage,
    lastHealth,
  } = params

  if (!isNewestTestRun(key, run)) {
    return false
  }

  let isInstanceReset = false

  if (isSavedEndpoint && !isNil(endpointId)) {
    recordHealthOk(endpointId, {
      maxRunning: health.max_running,
      featureWarnings: health.feature_warnings,
    })

    const didReset = await noteEndpointInstance({ endpointId, instanceId: health.instance_id })

    await writeEndpointModels({
      endpointId,
      kind: 'video',
      models: video,
      skipped: skippedVideo,
    })

    if (!isNewestTestRun(key, run)) {
      return false
    }

    await writeEndpointModels({
      endpointId,
      kind: 'image',
      models: image,
      skipped: skippedImage,
    })

    if (!isNewestTestRun(key, run)) {
      return false
    }

    const hasModels = generationModels(video).length + generationModels(image).length > 0

    isInstanceReset = await settleEndpointTestReset({ endpointId, didReset, hasModels })

    clearModelCatalog()
    resetCustomProviders()
  }

  if (!isNewestTestRun(key, run)) {
    return false
  }

  setTestCacheEntry({ key, entry: { lastHealth, checkedAt: lastHealth.checkedAt } })

  return isInstanceReset
}

interface SaveTestFailureParams {
  key: string
  run: number
  endpointId: string | null
  isSavedEndpoint: boolean
  failure: TestFailure
}

/**
 * Persists a failure only while this run is the newest for its key.
 */
async function saveTestFailure(params: SaveTestFailureParams): Promise<void> {
  const { key, run, endpointId, isSavedEndpoint, failure } = params

  if (!isNewestTestRun(key, run)) {
    return
  }

  setTestCacheEntry({ key, entry: { lastHealth: null, checkedAt: new Date().toISOString() } })

  if (isSavedEndpoint && !isNil(endpointId)) {
    const isJobRunning = (await countActiveJobs(endpointId)) > 0

    if (!isNewestTestRun(key, run)) {
      return
    }

    recordHealthFailure({
      endpointId,
      status: failure.status,
      message: failure.message,
      isJobRunning,
    })
  }
}

export async function testEndpoint(params: EndpointTestBody): Promise<EndpointTestResult> {
  await secretsReady()

  const baseUrl = normalizeBaseUrl(params.baseUrl)

  if (isBlockedEndpointUrl(baseUrl)) {
    throw new HttpError(400, 'Endpoint URL is not allowed')
  }

  if (
    isCustomEndpointMockMode() &&
    !isNil(params.endpointId) &&
    !isNil(getEndpointSync(params.endpointId))
  ) {
    return mockTestResult(params.endpointId)
  }

  const isSavedEndpoint = isSavedEndpointUrl(params, baseUrl)
  const token = resolveEndpointTestToken(params, isSavedEndpoint)
  const key = testKey({ baseUrl, token })
  const run = startTestRun(key)

  try {
    const health = await fetchJson({
      url: `${baseUrl}/upai/api/v1/health`,
      token,
      schema: UpaiHealthSchema,
    })

    const [video, image] = await Promise.all([
      fetchJson({
        url: `${baseUrl}/upai/api/v1/videos/models`,
        token,
        schema: UpaiModelListSchema,
      }),
      fetchJson({
        url: `${baseUrl}/upai/api/v1/images/models`,
        token,
        schema: UpaiModelListSchema,
      }),
    ])

    logSkippedUpaiModels([...video.skipped, ...image.skipped])

    const lastHealth = lastHealthOf(health, new Date().toISOString())

    const isInstanceReset = await saveTestSuccess({
      key,
      run,
      endpointId: params.endpointId,
      isSavedEndpoint,
      health,
      video: video.data,
      image: image.data,
      skippedVideo: video.skipped,
      skippedImage: image.skipped,
      lastHealth,
    })

    return testSucceeded({
      endpointId: params.endpointId,
      baseUrl,
      health,
      video: video.data,
      image: image.data,
      skipped: [...video.skipped, ...image.skipped],
      lastHealth,
      isInstanceReset,
    })
  } catch (error) {
    const failure = testFailure(error)

    await saveTestFailure({
      key,
      run,
      endpointId: params.endpointId,
      isSavedEndpoint,
      failure,
    })

    const result = testFailed(failure.message)

    if (failure.isPackMissing === true) {
      result.isPackMissing = true
    }

    return result
  }
}

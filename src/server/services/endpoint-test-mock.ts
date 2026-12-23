import 'server-only'

import type { EndpointTestResult } from '@/core/api/endpoints'
import type { UpaiHealth } from '@/core/protocol/upai'
import {
  type CustomEndpointLastHealth,
  CustomEndpointLastHealthSchema,
} from '@/core/schemas/custom-endpoint'
import { generationModels } from '@/core/tools/generation-models'

import { recordHealthFailure, recordHealthOk } from '../health/endpoint-health'
import { customMockFixtures } from '../providers/mock/custom-fixtures'
import { customMockCatalogForInstance } from '../providers/mock/custom-mock'

const OFFLINE_TEXT = 'Start ComfyUI, then test again'

export function lastHealthOf(health: UpaiHealth, checkedAt: string): CustomEndpointLastHealth {
  return CustomEndpointLastHealthSchema.parse({
    protocol: health.protocol,
    serverVersion: health.server_version,
    maxRunning: health.max_running,
    lanAllowed: health.lan_allowed,
    authRequired: health.auth_required,
    maxUploadBytes: health.max_upload_bytes,
    resultDelete: health.result_delete === true,
    features: health.features ?? [],
    featureWarnings: health.feature_warnings,
    checkedAt,
  })
}

/** In-process endpoint test for one demo instance, with no network call. */
export function mockTestResult(endpointId: string): EndpointTestResult {
  const catalog = customMockCatalogForInstance(endpointId)
  const health = customMockFixtures().health
  const checkedAt = new Date().toISOString()

  if (!catalog.isReachable) {
    recordHealthFailure({ endpointId, status: 'unreachable', message: OFFLINE_TEXT })

    return {
      ok: false,
      error: OFFLINE_TEXT,
      serverVersion: null,
      videoCount: 0,
      imageCount: 0,
      authRequired: null,
      lanAllowed: null,
      instanceId: null,
      lastHealth: null,
      warnings: [],
      skippedModels: [],
    }
  }

  recordHealthOk(endpointId, {
    maxRunning: health.max_running,
    featureWarnings: health.feature_warnings,
  })

  return {
    ok: true,
    error: null,
    serverVersion: health.server_version,
    videoCount: generationModels(catalog.video).length,
    imageCount: generationModels(catalog.image).length,
    authRequired: health.auth_required,
    lanAllowed: health.lan_allowed,
    instanceId: endpointId,
    lastHealth: lastHealthOf(health, checkedAt),
    warnings: [...health.feature_warnings],
    skippedModels: [],
  }
}

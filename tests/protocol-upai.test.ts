/* eslint-disable max-lines -- protocol schemas and type contracts stay in one suite */

import fs from 'node:fs'
import path from 'node:path'

import { isNil, isString, omit } from 'lodash-es'
import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'

import { isRecord } from '../src/core/guards'
import {
  UPAI_ERROR_CODES,
  UPAI_JOB_KINDS,
  UPAI_JOB_STATUSES,
  UPAI_MODEL_STATUSES,
  UPAI_WAITING_ON,
  type UpaiCapabilities,
  UpaiCapabilitiesSchema,
  type UpaiCreatedJob,
  UpaiCreatedJobSchema,
  type UpaiDuration,
  UpaiDurationSchema,
  type UpaiError,
  type UpaiErrorCode,
  type UpaiErrorDetails,
  UpaiErrorDetailsSchema,
  type UpaiErrorResponse,
  UpaiErrorResponseSchema,
  UpaiErrorSchema,
  type UpaiFrameRule,
  UpaiFrameRuleSchema,
  type UpaiFrames,
  UpaiFramesSchema,
  type UpaiHealth,
  UpaiHealthSchema,
  type UpaiJob,
  type UpaiJobKind,
  type UpaiJobProgress,
  UpaiJobProgressSchema,
  UpaiJobSchema,
  type UpaiJobStatus,
  type UpaiJobUsage,
  UpaiJobUsageSchema,
  type UpaiModel,
  type UpaiModelList,
  UpaiModelListSchema,
  UpaiModelSchema,
  type UpaiModelStatus,
  type UpaiPricing,
  UpaiPricingSchema,
  type UpaiPrompt,
  UpaiPromptSchema,
  type UpaiReferenceCount,
  type UpaiReferenceCounts,
  UpaiReferenceCountSchema,
  UpaiReferenceCountsSchema,
  type UpaiReferenceLimit,
  type UpaiReferenceLimits,
  UpaiReferenceLimitSchema,
  UpaiReferenceLimitsSchema,
  type UpaiSizeMap,
  UpaiSizeMapSchema,
  type UpaiSyncImage,
  type UpaiSyncImages,
  UpaiSyncImageSchema,
  UpaiSyncImagesSchema,
  type UpaiUpload,
  UpaiUploadSchema,
  type UpaiWaitingOn,
  type UpaiWorkflow,
  UpaiWorkflowSchema,
} from '../src/core/protocol/upai'
import { type UpaiCount, UpaiCountSchema } from '../src/core/protocol/upai-count'
import {
  type UpaiCreateJobRequest,
  UpaiCreateJobRequestSchema,
  type UpaiJobOutput,
  UpaiJobOutputSchema,
} from '../src/core/protocol/upai-tools'

type ProtocolTypes = readonly [
  UpaiCapabilities,
  UpaiCount,
  UpaiCreateJobRequest,
  UpaiCreatedJob,
  UpaiDuration,
  UpaiError,
  UpaiErrorCode,
  UpaiErrorDetails,
  UpaiErrorResponse,
  UpaiFrameRule,
  UpaiFrames,
  UpaiHealth,
  UpaiJob,
  UpaiJobKind,
  UpaiJobOutput,
  UpaiJobProgress,
  UpaiJobStatus,
  UpaiJobUsage,
  UpaiModel,
  UpaiModelList,
  UpaiModelStatus,
  UpaiPricing,
  UpaiPrompt,
  UpaiReferenceCount,
  UpaiReferenceCounts,
  UpaiReferenceLimit,
  UpaiReferenceLimits,
  UpaiSizeMap,
  UpaiSyncImage,
  UpaiSyncImages,
  UpaiUpload,
  UpaiWaitingOn,
  UpaiWorkflow,
]

const CONTRACT_TYPES: ProtocolTypes | null = null

const ROOT = path.join(process.cwd(), 'docs/protocol/upai-1')
const FIXTURES = path.join(ROOT, 'fixtures')
const SCHEMAS_DIR = path.join(ROOT, 'schema')
const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema'
const DEFS_PREFIX = '#/$defs/'

const EXPECTED_SCHEMAS = [
  'create-job-request.schema.json',
  'create-job.schema.json',
  'error.schema.json',
  'health.schema.json',
  'job.schema.json',
  'models.schema.json',
  'sync-images.schema.json',
  'upload.schema.json',
]

const EXPECTED_FIXTURES = [
  'README.md',
  'create-job-image.json',
  'create-job-video.json',
  'error-comfy_unavailable.json',
  'error-config_invalid.json',
  'error-forbidden.json',
  'error-insufficient_storage.json',
  'error-internal.json',
  'error-invalid_request.json',
  'error-job_failed.json',
  'error-job_not_found.json',
  'error-method_not_allowed.json',
  'error-model_not_found.json',
  'error-not_found.json',
  'error-queue_full.json',
  'error-timeout.json',
  'error-too_large.json',
  'error-unauthorized.json',
  'error-upload_not_found.json',
  'error-workflow_invalid.json',
  'forward-job-unknown-kind.json',
  'forward-job-unknown-waiting-on.json',
  'forward-model-unknown-status.json',
  'health-features-mask-tools.json',
  'health-features-masks-v2.json',
  'health-features-tools-v2.json',
  'health-features.json',
  'health.json',
  'job-cancelled.json',
  'job-completed.json',
  'job-expired.json',
  'job-failed.json',
  'job-image-outputs-mask.json',
  'job-in_progress.json',
  'job-interpolate-output-fps.json',
  'job-pending.json',
  'models-image.json',
  'models-invalid.json',
  'models-mask-areas.json',
  'models-mask-tools-all.json',
  'models-mask-tools-brush-eraser.json',
  'models-mask-tools-segment-off.json',
  'models-tool-options-on-generate.json',
  'models-tool-options.json',
  'models-video.json',
  'request-masks-areas-bad-ref-index.json',
  'request-masks-areas-duplicate-index.json',
  'request-masks-areas-image-index.json',
  'request-masks-areas-prompt-too-long.json',
  'request-masks-areas.json',
  'request-masks-missing-image.json',
  'request-masks-size-mismatch.json',
  'request-masks.json',
  'request-tool-options-bad-choice.json',
  'request-tool-options-out-of-range.json',
  'request-tool-options-unknown-name.json',
  'request-tool-options.json',
  'sync-images.json',
  'tools-models-clean-up.json',
  'tools-models-new-roles.json',
  'tools-models.json',
  'upload.json',
]

const FIXTURE_SCHEMAS: Record<string, ZodType> = {
  'create-job-image.json': UpaiCreatedJobSchema,
  'create-job-video.json': UpaiCreatedJobSchema,
  'error-comfy_unavailable.json': UpaiErrorResponseSchema,
  'error-config_invalid.json': UpaiErrorResponseSchema,
  'error-forbidden.json': UpaiErrorResponseSchema,
  'error-insufficient_storage.json': UpaiErrorResponseSchema,
  'error-internal.json': UpaiErrorResponseSchema,
  'error-invalid_request.json': UpaiErrorResponseSchema,
  'error-job_failed.json': UpaiErrorResponseSchema,
  'error-job_not_found.json': UpaiErrorResponseSchema,
  'error-method_not_allowed.json': UpaiErrorResponseSchema,
  'error-model_not_found.json': UpaiErrorResponseSchema,
  'error-not_found.json': UpaiErrorResponseSchema,
  'error-queue_full.json': UpaiErrorResponseSchema,
  'error-timeout.json': UpaiErrorResponseSchema,
  'error-too_large.json': UpaiErrorResponseSchema,
  'error-unauthorized.json': UpaiErrorResponseSchema,
  'error-upload_not_found.json': UpaiErrorResponseSchema,
  'error-workflow_invalid.json': UpaiErrorResponseSchema,
  'forward-job-unknown-kind.json': UpaiJobSchema,
  'forward-job-unknown-waiting-on.json': UpaiJobSchema,
  'forward-model-unknown-status.json': UpaiModelListSchema,
  'health-features-mask-tools.json': UpaiHealthSchema,
  'health-features-masks-v2.json': UpaiHealthSchema,
  'health-features-tools-v2.json': UpaiHealthSchema,
  'health-features.json': UpaiHealthSchema,
  'health.json': UpaiHealthSchema,
  'job-cancelled.json': UpaiJobSchema,
  'job-completed.json': UpaiJobSchema,
  'job-expired.json': UpaiJobSchema,
  'job-failed.json': UpaiJobSchema,
  'job-image-outputs-mask.json': UpaiJobSchema,
  'job-in_progress.json': UpaiJobSchema,
  'job-interpolate-output-fps.json': UpaiJobSchema,
  'job-pending.json': UpaiJobSchema,
  'models-image.json': UpaiModelListSchema,
  'models-invalid.json': UpaiModelListSchema,
  'models-mask-areas.json': UpaiModelListSchema,
  'models-mask-tools-all.json': UpaiModelListSchema,
  'models-mask-tools-brush-eraser.json': UpaiModelListSchema,
  'models-mask-tools-segment-off.json': UpaiModelListSchema,
  'models-tool-options-on-generate.json': UpaiModelListSchema,
  'models-tool-options.json': UpaiModelListSchema,
  'models-video.json': UpaiModelListSchema,
  'request-masks-areas-bad-ref-index.json': UpaiCreateJobRequestSchema,
  'request-masks-areas-duplicate-index.json': UpaiCreateJobRequestSchema,
  'request-masks-areas-image-index.json': UpaiCreateJobRequestSchema,
  'request-masks-areas-prompt-too-long.json': UpaiCreateJobRequestSchema,
  'request-masks-areas.json': UpaiCreateJobRequestSchema,
  'request-masks-missing-image.json': UpaiCreateJobRequestSchema,
  'request-masks-size-mismatch.json': UpaiCreateJobRequestSchema,
  'request-masks.json': UpaiCreateJobRequestSchema,
  'request-tool-options-bad-choice.json': UpaiCreateJobRequestSchema,
  'request-tool-options-out-of-range.json': UpaiCreateJobRequestSchema,
  'request-tool-options-unknown-name.json': UpaiCreateJobRequestSchema,
  'request-tool-options.json': UpaiCreateJobRequestSchema,
  'sync-images.json': UpaiSyncImagesSchema,
  'tools-models-clean-up.json': UpaiModelListSchema,
  'tools-models-new-roles.json': UpaiModelListSchema,
  'tools-models.json': UpaiModelListSchema,
  'upload.json': UpaiUploadSchema,
}

const ALL_SCHEMAS = [
  UpaiPromptSchema,
  UpaiReferenceCountSchema,
  UpaiReferenceCountsSchema,
  UpaiReferenceLimitSchema,
  UpaiReferenceLimitsSchema,
  UpaiFramesSchema,
  UpaiDurationSchema,
  UpaiFrameRuleSchema,
  UpaiSizeMapSchema,
  UpaiCountSchema,
  UpaiCapabilitiesSchema,
  UpaiWorkflowSchema,
  UpaiPricingSchema,
  UpaiModelSchema,
  UpaiModelListSchema,
  UpaiHealthSchema,
  UpaiJobProgressSchema,
  UpaiJobUsageSchema,
  UpaiJobOutputSchema,
  UpaiJobSchema,
  UpaiErrorDetailsSchema,
  UpaiErrorSchema,
  UpaiErrorResponseSchema,
  UpaiUploadSchema,
  UpaiSyncImageSchema,
  UpaiSyncImagesSchema,
  UpaiCreatedJobSchema,
  UpaiCreateJobRequestSchema,
] as const

function readFixture(name: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8')) as unknown
}

/** Every `$ref` string in a schema, nested objects and arrays included. */
function localRefs(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(localRefs)
  }

  if (!isRecord(value)) {
    return []
  }

  const own = isString(value.$ref) ? [value.$ref] : []

  return [...own, ...Object.values(value).flatMap(localRefs)]
}

const jsonFixtures = EXPECTED_FIXTURES.filter((name) => {
  return name.endsWith('.json')
})

describe('upai/1 schemas', () => {
  it('keeps the vendored fixture list', () => {
    const onDisk = fs
      .readdirSync(FIXTURES)
      .filter((name) => {
        return !name.startsWith('.')
      })
      .sort()

    expect(onDisk).toEqual(EXPECTED_FIXTURES)
  })

  it('maps every fixture to a schema', () => {
    expect(Object.keys(FIXTURE_SCHEMAS).sort()).toEqual(jsonFixtures)

    for (const name of Object.keys(FIXTURE_SCHEMAS)) {
      expect(fs.existsSync(path.join(FIXTURES, name))).toBe(true)
    }
  })

  it('parses every fixture with its schema', () => {
    for (const [name, schema] of Object.entries(FIXTURE_SCHEMAS)) {
      const result = schema.safeParse(readFixture(name))

      expect(result.success, name).toBe(true)
    }
  })

  it('pins the vendored source', () => {
    const source = fs.readFileSync(path.join(ROOT, 'SOURCE'), 'utf8')

    expect(source).toContain('repo: unplatform-ai-provider-node')
    expect(source).toContain('commit: f71ebb92c3890a41a2728bf8224c4c9a2537144a')
  })
})

describe('upai/1 json schemas', () => {
  it('keeps the vendored schema list', () => {
    const onDisk = fs
      .readdirSync(SCHEMAS_DIR)
      .filter((name) => {
        return !name.startsWith('.')
      })
      .sort()

    expect(onDisk).toEqual(EXPECTED_SCHEMAS)
  })

  it('parses every schema and resolves its local refs', () => {
    for (const name of EXPECTED_SCHEMAS) {
      const raw: unknown = JSON.parse(fs.readFileSync(path.join(SCHEMAS_DIR, name), 'utf8'))
      const schema: Record<string, unknown> = isRecord(raw) ? raw : {}

      expect(schema.$schema, name).toBe(DRAFT_2020_12)

      const defs = isRecord(schema.$defs) ? schema.$defs : {}

      for (const ref of localRefs(schema)) {
        expect(ref.startsWith(DEFS_PREFIX), `${name} -> ${ref}`).toBe(true)
        expect(Object.hasOwn(defs, ref.slice(DEFS_PREFIX.length)), `${name} -> ${ref}`).toBe(true)
      }
    }
  })
})

describe('upai/1 optional fields', () => {
  it('keeps an unknown error code and its raw text', () => {
    const parsed = UpaiErrorSchema.parse({
      code: 'future_code',
      message: 'not known yet',
      details: {},
    })

    expect(parsed.code).toBe('future_code')
  })

  it('keeps the optional health fields and parses old health without them', () => {
    const current = UpaiHealthSchema.parse(readFixture('health.json'))

    expect(current.result_delete).toBe(true)
    expect(current.max_pending).toBe(8)
    expect(current.max_inline_bytes).toBe(78_642_432)
    expect(current.disk_free_bytes).toBe(107_374_182_400)

    const legacy = omit(current, [
      'max_pending',
      'max_inline_bytes',
      'disk_free_bytes',
      'result_delete',
    ])

    expect(UpaiHealthSchema.safeParse(legacy).success).toBe(true)
  })
})

describe('upai/1 enums', () => {
  it('matches the error code list', () => {
    expect(UPAI_ERROR_CODES).toEqual([
      'invalid_request',
      'unauthorized',
      'forbidden',
      'config_invalid',
      'model_not_found',
      'job_not_found',
      'upload_not_found',
      'not_found',
      'method_not_allowed',
      'too_large',
      'insufficient_storage',
      'workflow_invalid',
      'queue_full',
      'comfy_unavailable',
      'job_failed',
      'internal',
      'timeout',
    ])
  })

  it('parses every error fixture with a known code', () => {
    for (const name of jsonFixtures) {
      if (!name.startsWith('error-')) {
        continue
      }

      const parsed = UpaiErrorResponseSchema.parse(readFixture(name))

      expect(UPAI_ERROR_CODES).toContain(parsed.error.code)
    }
  })

  it('matches the enum lists', () => {
    for (const name of jsonFixtures.filter((fixture) => {
      return fixture.startsWith('job-')
    })) {
      const job = UpaiJobSchema.parse(readFixture(name))

      expect(UPAI_JOB_STATUSES).toContain(job.status)
      expect(UPAI_JOB_KINDS).toContain(job.kind)

      const waitingOn = job.progress?.waiting_on

      if (!isNil(waitingOn)) {
        expect(UPAI_WAITING_ON).toContain(waitingOn)
      }
    }

    for (const name of jsonFixtures.filter((fixture) => {
      return fixture.startsWith('models-')
    })) {
      const list = UpaiModelListSchema.parse(readFixture(name))

      for (const model of list.data) {
        expect(UPAI_MODEL_STATUSES).toContain(model.status)
        expect(UPAI_JOB_KINDS).toContain(model.kind)
      }
    }
  })

  it('passes an unknown model status through with its raw value', () => {
    const list = UpaiModelListSchema.parse(readFixture('forward-model-unknown-status.json'))

    expect(list.data[0]?.status).toBe('provisioning')
  })

  it('exports every schema', () => {
    for (const schema of ALL_SCHEMAS) {
      expect(typeof schema.safeParse).toBe('function')
    }
  })

  it('exports every contract type', () => {
    expect(CONTRACT_TYPES).toBeNull()
  })
})

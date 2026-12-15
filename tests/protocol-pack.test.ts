import fs from 'node:fs'
import path from 'node:path'

import { isString } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { isNonEmptyString, isRecord } from '@/core/guards'
import { maskTransportFor } from '@/core/mask/transport'
import { type UpaiModel, UpaiModelListSchema } from '@/core/protocol/upai'
import { toolRoleForModel, toolRoleFromProtocol } from '@/core/tools/tool-types'

const REPO_FIXTURES = path.join(process.cwd(), 'docs/protocol/upai-1/fixtures')

const PACK_ROOT_ENV = process.env.UPAI_PACK_ROOT?.trim()
const PACK_ROOT = packRoot()

function packRoot(): string {
  if (isNonEmptyString(PACK_ROOT_ENV)) {
    return PACK_ROOT_ENV
  }

  return path.resolve(process.cwd(), '..', 'unplatform-ai-provider-node')
}

function workflowRoleOf(values: unknown[]): string | undefined {
  // Pack 0.2.0 moved role to index 6. Older saved workflows keep it at index 4.
  return [values[6], values[4]].find((value): value is string => {
    return isString(value) && toolRoleFromProtocol(value, true) !== null
  })
}

function workflowPackRef(): string | undefined {
  const workflow = fs.readFileSync(path.join(process.cwd(), '.github/workflows/checks.yml'), 'utf8')
  const match = /^\s*PACK_REF:\s*(\S+)\s*$/m.exec(workflow)

  return match?.[1]
}

const PACK_REF = process.env.UPAI_PACK_REF ?? workflowPackRef() ?? 'unknown'

const PACK_FIXTURES = path.join(PACK_ROOT, 'protocol/fixtures')
const PACK_WORKFLOW = path.join(PACK_ROOT, 'workflows/core-tools-upai.json')

const MODEL_FIXTURES = [
  'models-image.json',
  'models-mask-areas.json',
  'models-mask-tools-all.json',
  'models-mask-tools-brush-eraser.json',
  'models-mask-tools-segment-off.json',
  'models-tool-options-on-generate.json',
  'models-tool-options.json',
  'models-video.json',
] as const

const REQUIRED_FIXTURES = [
  ...MODEL_FIXTURES,
  'models-invalid.json',
  'tools-models-clean-up.json',
  'tools-models-new-roles.json',
] as const

const FIXTURES = fixtureRoot()

/**
 * Fails once with the pack root, the missing files and the pinned ref,
 * instead of throwing one raw ENOENT per fixture.
 */
function fixtureRoot(): string {
  if (!fs.existsSync(PACK_FIXTURES)) {
    if (isNonEmptyString(PACK_ROOT_ENV)) {
      throw missingFixturesError(REQUIRED_FIXTURES)
    }

    return REPO_FIXTURES
  }

  if (isNonEmptyString(PACK_ROOT_ENV)) {
    const missing = REQUIRED_FIXTURES.filter((name) => {
      return !fs.existsSync(path.join(PACK_FIXTURES, name))
    })

    if (missing.length > 0) {
      throw missingFixturesError(missing)
    }
  }

  return PACK_FIXTURES
}

function missingFixturesError(missing: readonly string[]): Error {
  return new Error(
    `The protocol pack at ${PACK_ROOT} is missing ${missing.join(', ')}. ` +
      `Expected pack ref ${PACK_REF} (branch 0.2.0). Point UPAI_PACK_ROOT at that ref.`,
  )
}

const TOOL_ROLES = {
  'demo.clean-up': 'clean_up',
  'restore-image': 'restore',
  'blur-background-image': 'blur_background',
  'interpolate-video': 'smooth_motion',
} as const

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function rawModels(raw: unknown): readonly unknown[] {
  if (!isRecord(raw) || !Array.isArray(raw.data)) {
    throw new Error('Model fixture has no data array')
  }

  return raw.data
}

function modelsOf(file: string): UpaiModel[] {
  const parsed = UpaiModelListSchema.parse(readJson(file))

  return parsed.data
}

function transportsOf(model: UpaiModel): string {
  const masks = model.capabilities.masks

  return maskTransportFor({
    maskMax: masks?.max,
    maskPrompts: masks?.prompts,
    areaCount: 1,
    hasMasksV2Feature: true,
  })
}

describe('pack ref pin', () => {
  it('pins a 40-character lowercase commit sha', () => {
    expect(workflowPackRef()).toMatch(/^[0-9a-f]{40}$/)
  })
})

describe('pack model schemas', () => {
  it('parses every model in every valid fixture', () => {
    for (const name of MODEL_FIXTURES) {
      const file = path.join(FIXTURES, name)
      const raw = readJson(file)
      const models = modelsOf(file)

      expect(models, name).toHaveLength(rawModels(raw).length)
    }
  })

  it('keeps a model whose status is invalid so the UI can show it', () => {
    const models = modelsOf(path.join(FIXTURES, 'models-invalid.json'))

    expect(models).toHaveLength(1)
    expect(models[0]?.id).toBe('broken-image')
    expect(models[0]?.status).toBe('invalid')
  })
})

describe('pack tool roles', () => {
  it('maps the clean-up and new role fixtures as the app expects', () => {
    const fixtures = ['tools-models-clean-up.json', 'tools-models-new-roles.json'] as const

    for (const name of fixtures) {
      for (const model of modelsOf(path.join(FIXTURES, name))) {
        const expected = TOOL_ROLES[model.id as keyof typeof TOOL_ROLES]

        expect(expected, `${name}: ${model.id}`).toBeDefined()
        expect(toolRoleForModel(model), `${name}: ${model.id}`).toBe(expected)
      }
    }
  })

  it('hides v2-only roles when the endpoint advertises tools.v1', () => {
    for (const model of modelsOf(path.join(FIXTURES, 'tools-models-new-roles.json'))) {
      expect(toolRoleFromProtocol(model.role, true)).toBe(
        TOOL_ROLES[model.id as keyof typeof TOOL_ROLES],
      )

      expect(toolRoleFromProtocol(model.role, false)).toBeNull()
    }
  })

  it.runIf(fs.existsSync(PACK_WORKFLOW))('maps the core-tools workflow model ids', () => {
    const workflow = readJson(PACK_WORKFLOW)

    if (!isRecord(workflow) || !Array.isArray(workflow.nodes)) {
      throw new Error('The core-tools workflow has no nodes')
    }

    const toolModels = workflow.nodes.filter((node) => {
      return isRecord(node) && node.type === 'UPAIModel' && Array.isArray(node.widgets_values)
    })

    expect(toolModels.length).toBeGreaterThan(0)

    const ids = toolModels.map((node) => {
      if (!isRecord(node) || !Array.isArray(node.widgets_values)) {
        throw new Error('Bad UPAIModel node')
      }

      const [id] = node.widgets_values
      const role = workflowRoleOf(node.widgets_values)

      expect(typeof id).toBe('string')
      expect(toolRoleFromProtocol(role, true)).not.toBeNull()

      return String(id)
    })

    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('pack mask transports', () => {
  it('uses native-areas when the model advertises mask prompts and areas', () => {
    const fixtures = [
      'models-mask-areas.json',
      'models-mask-tools-all.json',
      'models-mask-tools-brush-eraser.json',
      'models-mask-tools-segment-off.json',
    ] as const

    for (const name of fixtures) {
      for (const model of modelsOf(path.join(FIXTURES, name))) {
        expect(transportsOf(model), name).toBe('native-areas')
      }
    }
  })

  it('uses the guide transport when the model has no masks', () => {
    for (const name of ['models-image.json', 'models-video.json'] as const) {
      for (const model of modelsOf(path.join(FIXTURES, name))) {
        expect(transportsOf(model), `${name}: ${model.id}`).toBe('guide')
      }
    }
  })
})

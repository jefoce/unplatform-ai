import { describe, expect, it } from 'vitest'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { TOOL_KINDS } from '@/core/tools/tool-kind'
import { SCALE_SPEC, SMOOTH_MODE_SPEC } from '@/core/tools/tool-option-choice-specs'
import { FOCUS_SPEC, STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import {
  defaultOptionValues,
  extraToolOptions,
  numberRangeOf,
  resolvedChoices,
  resolvedChoiceValue,
  resolvedNumberValue,
} from '@/core/tools/tool-option-resolve'
import { toolDefaultInputs, toolEngineKey, toolOptionSpecs } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

function entryOf(overrides: Partial<ToolAvailabilityEntry>): ToolAvailabilityEntry {
  return {
    role: 'upscale',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'seedvr2-3b',
    title: 'SeedVR2 3B',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
    ...overrides,
  }
}

const SCALE_OPTION: UpaiToolOption = {
  name: 'upscale.scale',
  kind: 'choice',
  choices: ['x2', 'x4'],
  default: 'x4',
}

describe('tool option resolution', () => {
  it('gives every tool kind a default input or none', () => {
    for (const kind of TOOL_KINDS) {
      const inputs = toolDefaultInputs(kind)
      const specs = toolOptionSpecs(kind)

      if (specs.length === 0) {
        expect(inputs, kind).toBeNull()
        continue
      }

      expect(inputs, kind).not.toBeNull()
    }
  })

  it('maps custom upscale scale choices between app and protocol values', () => {
    const source = entryOf({ toolOptions: [SCALE_OPTION] })
    const choices = resolvedChoices(SCALE_SPEC, source)

    expect(
      choices.map((choice) => {
        return choice.value
      }),
    ).toEqual(['2', '4'])

    expect(
      choices.map((choice) => {
        return choice.protocolValue
      }),
    ).toEqual(['x2', 'x4'])

    expect(resolvedChoiceValue({ spec: SCALE_SPEC, source, inputs: { scale: 2 } })).toBe('2')
    expect(resolvedChoiceValue({ spec: SCALE_SPEC, source, inputs: { scale: 4 } })).toBe('4')
  })
})

describe('tool option chip labels', () => {
  it('gives every choice of one setting a distinct chip label', () => {
    for (const kind of TOOL_KINDS) {
      for (const spec of toolOptionSpecs(kind)) {
        if (spec.kind !== 'choice') {
          continue
        }

        const chipLabels = spec.choices.map((choice) => {
          return choice.chipLabel
        })

        expect(new Set(chipLabels).size, `${kind}.${spec.id}`).toBe(chipLabels.length)
      }
    }
  })
})

describe('tool option requests', () => {
  it('sends the chosen declared option value in tool options', () => {
    const source = entryOf({ toolOptions: [SCALE_OPTION] })

    expect(buildToolOptions({ kind: 'upscale', source, inputs: { scale: 4 } })).toEqual({
      'upscale.scale': 'x4',
    })

    expect(buildToolOptions({ kind: 'upscale', source, inputs: { scale: 2 } })).toEqual({
      'upscale.scale': 'x2',
    })
  })

  it('sends the canonical scale for a custom engine with no declared options', () => {
    const source = entryOf({ toolOptions: [] })

    expect(buildToolOptions({ kind: 'upscale', source, inputs: { scale: 4 } })).toEqual({
      'upscale.scale': 'x4',
    })
  })

  it('does not send tool options for a built-in engine', () => {
    const source = entryOf({ engine: 'builtin', endpointId: null, modelId: 'realesrgan' })

    expect(buildToolOptions({ kind: 'upscale', source, inputs: { scale: 2 } })).toBeUndefined()
  })

  it('restricts smooth modes to the declared custom choices', () => {
    const source = entryOf({
      role: 'smooth_motion',
      kind: 'video',
      toolOptions: [
        { name: 'interpolate.mode', kind: 'choice', choices: ['x2', 'x4'], default: 'x2' },
      ],
    })

    expect(
      resolvedChoices(SMOOTH_MODE_SPEC, source).map((choice) => {
        return choice.value
      }),
    ).toEqual(['2x', '4x'])

    expect(
      buildToolOptions({
        kind: 'smooth_motion',
        source,
        inputs: { mode: '4x' },
      }),
    ).toEqual({ 'interpolate.mode': 'x4' })
  })
})

describe('tool option request numbers and extras', () => {
  it('reads number ranges and values from a declared custom option', () => {
    const option: UpaiToolOption = {
      name: 'blur_background.strength',
      kind: 'number',
      label: 'Strength',
      min: 0,
      max: 80,
      step: 2,
      default: 20,
    }

    const source = entryOf({ role: 'blur_background', toolOptions: [option] })

    expect(numberRangeOf(STRENGTH_SPEC, source)).toEqual({
      min: 0,
      max: 80,
      step: 2,
      defaultValue: 20,
    })

    expect(resolvedNumberValue({ spec: STRENGTH_SPEC, source, inputs: { strength: 40 } })).toBe(40)

    expect(buildToolOptions({ kind: 'blur_background', source, inputs: { strength: 40 } })).toEqual(
      { 'blur_background.strength': 40 },
    )

    expect(resolvedNumberValue({ spec: FOCUS_SPEC, source, inputs: { strength: 40 } })).toBeNull()
  })

  it('keeps unknown declared options as extra options and includes their values', () => {
    const extra: UpaiToolOption = {
      name: 'quality',
      kind: 'choice',
      label: 'Quality',
      choices: ['fast', 'high'],
      default: 'fast',
    }

    const source = entryOf({ toolOptions: [SCALE_OPTION, extra] })

    expect(extraToolOptions('upscale', source)).toEqual([extra])
    expect(defaultOptionValues([extra])).toEqual({ quality: 'fast' })

    expect(
      buildToolOptions({
        kind: 'upscale',
        source,
        inputs: { scale: 2 },
        extraValues: { quality: 'high' },
      }),
    ).toEqual({ quality: 'high', 'upscale.scale': 'x2' })
  })

  it('keys engine state by engine, endpoint and model', () => {
    expect(toolEngineKey(null)).toBe('builtin')
    expect(toolEngineKey(entryOf({}))).toBe('custom:endpoint-one:seedvr2-3b')
  })
})

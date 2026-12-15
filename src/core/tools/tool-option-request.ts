import { isEmpty, isNil } from 'lodash-es'

import type { ToolInputs } from './tool-inputs'
import type { ToolKind } from './tool-kind'
import {
  defaultOptionValues,
  extraToolOptions,
  resolvedChoices,
  resolvedChoiceValue,
  resolvedNumberValue,
} from './tool-option-resolve'
import type { ToolOptionSpec, ToolOptionValue } from './tool-option-spec-types'
import { toolOptionShortName, toolOptionSpecs } from './tool-option-specs'
import type { ToolAvailabilityEntry } from './tool-types'

interface BuildToolOptionsParams {
  kind: ToolKind
  source: ToolAvailabilityEntry | null
  inputs: ToolInputs
  extraValues?: Record<string, ToolOptionValue>
}

interface WriteSpecOptionParams {
  out: Record<string, ToolOptionValue>
  name: string
  spec: ToolOptionSpec
  source: ToolAvailabilityEntry
  inputs: ToolInputs
}

function writeSpecOption(params: WriteSpecOptionParams): void {
  const { out, name, spec, source, inputs } = params

  if (spec.kind === 'choice') {
    const choices = resolvedChoices(spec, source)
    const value = resolvedChoiceValue({ spec, source, inputs })

    const match = choices.find((choice) => {
      return choice.value === value
    })

    if (!isNil(match)) {
      out[name] = match.protocolValue
    }

    return
  }

  const value = resolvedNumberValue({ spec, source, inputs })

  if (!isNil(value)) {
    out[name] = value
  }
}

/**
 * Protocol tool options for a custom engine run. Every declared option is
 * written with the exact protocol name, plus the canonical names a model with
 * no declared options accepts.
 */
export function buildToolOptions(
  params: BuildToolOptionsParams,
): Record<string, ToolOptionValue> | undefined {
  const { kind, source, inputs, extraValues } = params

  if (isNil(source) || source.engine !== 'custom') {
    return undefined
  }

  const extras = extraToolOptions(kind, source)

  const out: Record<string, ToolOptionValue> = {
    ...defaultOptionValues(extras),
    ...extraValues,
  }

  const specs = toolOptionSpecs(kind)

  const specById = new Map<string, ToolOptionSpec>(
    specs.map((spec) => {
      return [spec.id, spec] as const
    }),
  )

  for (const option of source.toolOptions) {
    const spec = specById.get(toolOptionShortName(option.name))

    if (isNil(spec)) {
      continue
    }

    writeSpecOption({ out, name: option.name, spec, source, inputs })
  }

  if (isEmpty(source.toolOptions)) {
    for (const spec of specs) {
      if (isNil(spec.protocolName)) {
        continue
      }

      writeSpecOption({ out, name: spec.protocolName, spec, source, inputs })
    }
  }

  if (isEmpty(out)) {
    return undefined
  }

  return out
}

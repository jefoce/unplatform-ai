import { clamp, isNil, isString } from 'lodash-es'

import type { UpaiToolOption } from '../protocol/upai-tools'
import type { ToolInputs } from './tool-inputs'
import type { ToolKind } from './tool-kind'
import type {
  ResolvedToolChoice,
  ToolChoiceSpec,
  ToolNumberRange,
  ToolNumberSpec,
  ToolOptionSpec,
  ToolOptionValue,
} from './tool-option-spec-types'
import { toolOptionShortName, toolOptionSpecs } from './tool-option-specs'
import type { ToolAvailabilityEntry } from './tool-types'

export function optionNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null
    }

    return value
  }

  if (isString(value)) {
    const parsed = Number(value)

    if (!Number.isFinite(parsed)) {
      return null
    }

    return parsed
  }

  return null
}

export function defaultOptionValues(options: UpaiToolOption[]): Record<string, ToolOptionValue> {
  const values: Record<string, ToolOptionValue> = {}

  for (const option of options) {
    if (option.kind === 'number') {
      const number = optionNumber(option.default)

      if (!isNil(number)) {
        values[option.name] = number
      }

      continue
    }

    const value = option.default

    if (typeof value === 'number' || isString(value)) {
      values[option.name] = value
    }
  }

  return values
}

export function declaredOptionForSpec(
  spec: ToolOptionSpec,
  source: ToolAvailabilityEntry | null,
): UpaiToolOption | null {
  if (isNil(source) || source.engine !== 'custom') {
    return null
  }

  return (
    source.toolOptions.find((option) => {
      return toolOptionShortName(option.name) === spec.id
    }) ?? null
  )
}

export function resolvedChoices(
  spec: ToolChoiceSpec,
  source: ToolAvailabilityEntry | null,
): ResolvedToolChoice[] {
  const base = spec.choices.map((choice) => {
    return { ...choice, protocolValue: spec.protocolValue(choice.value) }
  })

  const option = declaredOptionForSpec(spec, source)

  if (
    isNil(option) ||
    option.kind !== 'choice' ||
    isNil(option.choices) ||
    option.choices.length === 0
  ) {
    return base
  }

  const picked: ResolvedToolChoice[] = []

  for (const raw of option.choices) {
    const value = spec.choiceFromProtocol(raw)

    if (isNil(value)) {
      continue
    }

    const match = base.find((choice) => {
      return choice.value === value
    })

    if (isNil(match)) {
      continue
    }

    picked.push({ ...match, protocolValue: raw })
  }

  if (picked.length === 0) {
    return base
  }

  return picked
}

interface ChoiceValueParams {
  spec: ToolChoiceSpec
  source: ToolAvailabilityEntry | null
  inputs: ToolInputs
}

export function resolvedChoiceValue(params: ChoiceValueParams): string {
  const { spec, source, inputs } = params
  const choices = resolvedChoices(spec, source)
  const raw = spec.inputValue(inputs)

  if (
    choices.some((choice) => {
      return choice.value === raw
    })
  ) {
    return raw
  }

  const option = declaredOptionForSpec(spec, source)

  if (!isNil(option) && isString(option.default)) {
    const mapped = spec.choiceFromProtocol(option.default)

    if (
      !isNil(mapped) &&
      choices.some((choice) => {
        return choice.value === mapped
      })
    ) {
      return mapped
    }
  }

  return (
    choices.find((choice) => {
      return choice.value === spec.defaultValue
    })?.value ??
    choices[0]?.value ??
    spec.defaultValue
  )
}

export function numberRangeOf(
  spec: ToolNumberSpec,
  source: ToolAvailabilityEntry | null,
): ToolNumberRange {
  const option = declaredOptionForSpec(spec, source)

  if (isNil(option) || option.kind !== 'number') {
    return { min: spec.min, max: spec.max, step: spec.step, defaultValue: spec.defaultValue }
  }

  return {
    min: option.min ?? spec.min,
    max: option.max ?? spec.max,
    step: option.step ?? spec.step,
    defaultValue: optionNumber(option.default) ?? spec.defaultValue,
  }
}

interface NumberValueParams {
  spec: ToolNumberSpec
  source: ToolAvailabilityEntry | null
  inputs: ToolInputs
}

export function resolvedNumberValue(params: NumberValueParams): number | null {
  const { spec, source, inputs } = params
  const range = numberRangeOf(spec, source)
  const raw = spec.inputValue(inputs)

  if (!isNil(raw)) {
    return clamp(raw, range.min, range.max)
  }

  if (isNil(spec.defaultValue)) {
    return null
  }

  return clamp(range.defaultValue ?? spec.defaultValue, range.min, range.max)
}

export function extraToolOptions(
  kind: ToolKind,
  source: ToolAvailabilityEntry | null,
): UpaiToolOption[] {
  if (isNil(source) || source.engine !== 'custom') {
    return []
  }

  const knownIds: string[] = toolOptionSpecs(kind).map((spec) => {
    return spec.id
  })

  return source.toolOptions.filter((option) => {
    return !knownIds.includes(toolOptionShortName(option.name))
  })
}

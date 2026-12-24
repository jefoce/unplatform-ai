import { clamp, isNil, pick } from 'lodash-es'

import { type ToolInputs, ToolInputSchemaByRole, ToolInputsSchema } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { numberRangeOf } from '@/core/tools/tool-option-resolve'
import { toolOptionSpecs } from '@/core/tools/tool-option-specs'
import { type ToolAvailabilityEntry } from '@/core/tools/tool-types'

/**
 * Finds the input schema that already accepts the stored inputs, so the patch
 * allowlist comes from the tool schema instead of the keys currently stored.
 */
function inputSchemaFor(inputs: ToolInputs) {
  for (const schema of Object.values(ToolInputSchemaByRole)) {
    if (schema.safeParse(inputs).success) {
      return schema
    }
  }

  return null
}

/**
 * Replaces tool inputs with a validated patch. Keys the tool does not take,
 * such as a mask on upscale, are dropped before the patch is applied.
 */
export function withToolInputs(inputs: ToolInputs, patch: Record<string, unknown>): ToolInputs {
  const schema = inputSchemaFor(inputs)

  if (isNil(schema)) {
    return inputs
  }

  const known = pick(patch, Object.keys(schema.shape))
  const parsed = schema.safeParse({ ...inputs, ...known })

  if (!parsed.success) {
    return inputs
  }

  return parsed.data
}

/**
 * Adds the picked tool model to the inputs. Unknown values keep the defaults.
 */
export function toolInputsWithSource(
  inputs: ToolInputs,
  source: ToolAvailabilityEntry | null,
): ToolInputs {
  if (isNil(source)) {
    return inputs
  }

  const parsed = ToolInputsSchema.safeParse({ ...inputs, modelId: source.modelId })

  if (!parsed.success) {
    return inputs
  }

  return parsed.data
}

interface NormalizeToolInputsParams {
  kind: ToolKind
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  previousSource: ToolAvailabilityEntry | null
}

/**
 * Clamps stored numbers to the picked engine range and swaps untouched defaults.
 */
export function normalizeToolInputs(params: NormalizeToolInputsParams): ToolInputs {
  const { kind, inputs, source, previousSource } = params
  let next = inputs

  for (const spec of toolOptionSpecs(kind)) {
    if (spec.kind !== 'number') {
      continue
    }

    const range = numberRangeOf(spec, source)
    const raw = spec.inputValue(inputs)

    if (isNil(raw)) {
      if (!isNil(spec.defaultValue)) {
        const fallback = clamp(range.defaultValue ?? spec.defaultValue, range.min, range.max)

        next = withToolInputs(next, spec.inputPatch(fallback))
      }

      continue
    }

    const previousDefault = numberRangeOf(spec, previousSource).defaultValue ?? spec.defaultValue
    let value = raw

    if (!isNil(range.defaultValue) && !isNil(previousDefault) && raw === previousDefault) {
      value = range.defaultValue
    }

    next = withToolInputs(next, spec.inputPatch(clamp(value, range.min, range.max)))
  }

  return next
}

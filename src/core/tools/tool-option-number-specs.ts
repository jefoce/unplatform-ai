import { BlurBackgroundToolInputSchema } from './tool-inputs'
import type { ToolNumberSpec } from './tool-option-spec-types'

export const STRENGTH_SPEC: ToolNumberSpec = {
  kind: 'number',
  id: 'strength',
  label: 'Blur',
  protocolName: 'blur_background.strength',
  min: 0,
  max: 100,
  step: 1,
  defaultValue: 40,
  inputValue: (inputs) => {
    const parsed = BlurBackgroundToolInputSchema.safeParse(inputs)

    if (parsed.success) {
      return parsed.data.strength
    }

    return null
  },
  inputPatch: (value) => {
    return { strength: value }
  },
}

export const FOCUS_SPEC: ToolNumberSpec = {
  kind: 'number',
  id: 'focus',
  label: 'Focus',
  protocolName: null,
  min: 0,
  max: 100,
  step: 1,
  defaultValue: null,
  inputValue: (inputs) => {
    const parsed = BlurBackgroundToolInputSchema.safeParse(inputs)

    if (parsed.success) {
      return parsed.data.focus ?? null
    }

    return null
  },
  inputPatch: (value) => {
    return { focus: value }
  },
}

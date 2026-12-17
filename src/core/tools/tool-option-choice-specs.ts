import { DepthMapToolInputSchema } from './depth-map'
import {
  RemoveBackgroundToolInputSchema,
  RestoreToolInputSchema,
  SmoothMotionToolInputSchema,
  UpscaleToolInputSchema,
} from './tool-inputs'
import type { ToolChoiceSpec } from './tool-option-spec-types'

function identity(value: string): string {
  return value
}

function sameChoice(value: string): string | null {
  return value
}

function choiceMap(...entries: readonly (readonly [string, string])[]) {
  return (value: string): string | null => {
    const found = entries.find((entry) => {
      return entry[0] === value
    })

    return found?.[1] ?? null
  }
}

export const SCALE_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'scale',
  label: 'Target',
  protocolName: 'upscale.scale',
  choices: [
    { value: '2', label: '2x', chipLabel: '2x', detail: '2 times the source size' },
    { value: '4', label: '4x', chipLabel: '4x', detail: '4 times the source size' },
  ],
  defaultValue: '2',
  inputValue: (inputs) => {
    const parsed = UpscaleToolInputSchema.safeParse(inputs)

    if (parsed.success && parsed.data.scale === 4) {
      return '4'
    }

    return '2'
  },
  inputPatch: (value) => {
    const isFour = value === '4'
    const scale = isFour ? 4 : 2

    return { scale }
  },
  protocolValue: (value) => {
    const isFour = value === '4'
    const protocol = isFour ? 'x4' : 'x2'

    return protocol
  },
  choiceFromProtocol: choiceMap(['x2', '2'], ['2', '2'], ['x4', '4'], ['4', '4']),
}

export const RESTORE_KIND_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'kind',
  label: 'Restore',
  protocolName: null,
  choices: [
    {
      value: 'faces',
      label: 'Faces',
      chipLabel: 'Faces',
      detail: 'Repairs human faces. Not for stylized or masked faces.',
    },
    { value: 'denoise', label: 'Denoise', chipLabel: 'Denoise', detail: 'Remove noise and grain' },
    {
      value: 'colorize',
      label: 'Colorize',
      chipLabel: 'Colorize',
      detail: 'Add color to a black and white photo',
    },
  ],
  defaultValue: 'faces',
  inputValue: (inputs) => {
    const parsed = RestoreToolInputSchema.safeParse(inputs)

    if (parsed.success) {
      return parsed.data.kind
    }

    return 'faces'
  },
  inputPatch: (value) => {
    return { kind: value }
  },
  protocolValue: identity,
  choiceFromProtocol: sameChoice,
}

export const SMOOTH_MODE_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'mode',
  label: 'Mode',
  protocolName: 'interpolate.mode',
  choices: [
    { value: '2x', label: '2x', chipLabel: '2x', detail: 'Double the frame rate' },
    { value: '4x', label: '4x', chipLabel: '4x', detail: 'Quadruple the frame rate' },
    {
      value: 'slow',
      label: 'Slow motion',
      chipLabel: 'Slow motion',
      detail: 'Slow motion removes the sound',
    },
  ],
  defaultValue: '2x',
  inputValue: (inputs) => {
    const parsed = SmoothMotionToolInputSchema.safeParse(inputs)

    if (parsed.success) {
      return parsed.data.mode
    }

    return '2x'
  },
  inputPatch: (value) => {
    return { mode: value }
  },
  protocolValue: (value) => {
    if (value === '2x') {
      return 'x2'
    }

    if (value === '4x') {
      return 'x4'
    }

    return 'slow'
  },
  choiceFromProtocol: choiceMap(
    ['x2', '2x'],
    ['2x', '2x'],
    ['x4', '4x'],
    ['4x', '4x'],
    ['slow', 'slow'],
  ),
}

export const EDGE_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'edge',
  label: 'Edge',
  protocolName: null,
  choices: [
    {
      value: 'soft',
      label: 'Soft edge',
      chipLabel: 'Soft',
      detail: 'Feathered alpha from the mask',
    },
    {
      value: 'hard',
      label: 'Hard edge',
      chipLabel: 'Hard',
      detail: 'Binary alpha cut at the midpoint',
    },
  ],
  defaultValue: 'soft',
  inputValue: (inputs) => {
    const parsed = RemoveBackgroundToolInputSchema.safeParse(inputs)

    if (parsed.success) {
      return parsed.data.edge
    }

    return 'soft'
  },
  inputPatch: (value) => {
    return { edge: value }
  },
  protocolValue: identity,
  choiceFromProtocol: sameChoice,
}

export const DEPTH_DETAIL_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'detail',
  label: 'Detail',
  protocolName: null,
  choices: [
    {
      value: 'standard',
      label: 'Standard',
      chipLabel: 'Standard',
      detail: 'Faster, fewer depth steps',
    },
    {
      value: 'high',
      label: 'High',
      chipLabel: 'High',
      detail: 'Larger input side, finer depth',
    },
  ],
  defaultValue: 'standard',
  inputValue: (inputs) => {
    const parsed = DepthMapToolInputSchema.safeParse(inputs)

    if (parsed.success === true) {
      return parsed.data.detail
    }

    return 'standard'
  },
  inputPatch: (value) => {
    return { detail: value }
  },
  protocolValue: identity,
  choiceFromProtocol: sameChoice,
}

export const DEPTH_INVERT_SPEC: ToolChoiceSpec = {
  kind: 'choice',
  id: 'invert',
  label: 'Depth',
  protocolName: null,
  choices: [
    { value: 'bright', label: 'Near bright', chipLabel: 'Near bright', detail: '' },
    { value: 'dark', label: 'Near dark', chipLabel: 'Near dark', detail: '' },
  ],
  defaultValue: 'bright',
  inputValue: (inputs) => {
    const parsed = DepthMapToolInputSchema.safeParse(inputs)

    if (parsed.success === true && parsed.data.invert === true) {
      return 'dark'
    }

    return 'bright'
  },
  inputPatch: (value) => {
    return { invert: value === 'dark' }
  },
  protocolValue: identity,
  choiceFromProtocol: sameChoice,
}

import 'server-only'

import { isNil } from 'lodash-es'

import type { UpaiModel } from '@/core/protocol/upai'
import { CUSTOM_STALE_MESSAGE } from '@/core/providers/custom-messages'

export const CUSTOM_MOCK_STALE_REASON = CUSTOM_STALE_MESSAGE

const SCALE_RESOLUTIONS = [
  '0.2',
  '0.3',
  '0.4',
  '0.5',
  '0.6',
  '0.7',
  '0.8',
  '0.9',
  '0.98',
  '1.0',
  '1.2',
  '1.5',
  '1.8',
  '2.0',
] as const

const SCALE_ASPECTS = ['16:9', '21:9', '4:3', '1:1', '3:4', '9:16'] as const

const MOCK_IMAGE_DESCRIPTION =
  'A local SDXL image workflow with a deliberately long description so the model picker shows the two-line clamp and the full text in the title tooltip.'

const MOCK_IMAGE_REFERENCE_LABEL = '<{kind}_{n}>'

const MOCK_IMAGE_REFERENCE_LABELS = { image: MOCK_IMAGE_REFERENCE_LABEL }

const SCALE_SIZES = {
  '0.2': {
    '16:9': '608x352',
    '21:9': '704x288',
    '4:3': '544x384',
    '1:1': '448x448',
    '3:4': '384x544',
    '9:16': '352x608',
  },
  '0.9': {
    '16:9': '1280x736',
    '21:9': '1472x640',
    '4:3': '1120x832',
    '1:1': '960x960',
    '3:4': '832x1120',
    '9:16': '736x1280',
  },
  '2.0': {
    '16:9': '1920x1088',
    '21:9': '2208x960',
    '4:3': '1664x1248',
    '1:1': '1440x1440',
    '3:4': '1248x1664',
    '9:16': '1088x1920',
  },
} as const

/**
 * Ready image model carries a long description for the picker clamp.
 */
export function describeImageModels(models: readonly UpaiModel[]): readonly UpaiModel[] {
  const [first, ...rest] = models

  if (isNil(first)) {
    return models
  }

  const labeled: UpaiModel = {
    ...first,
    description: MOCK_IMAGE_DESCRIPTION,
    capabilities: {
      ...first.capabilities,
      prompt: {
        ...first.capabilities.prompt,
        reference_label: MOCK_IMAGE_REFERENCE_LABEL,
        reference_labels: MOCK_IMAGE_REFERENCE_LABELS,
      },
    },
  }

  const maskTools = maskToolsModel(labeled)
  const noRefs = noRefsModel(labeled)
  const reservedRefs = reservedRefsModel(labeled)

  if (isNil(maskTools)) {
    return [labeled, reservedRefs, noRefs, ...rest]
  }

  return [labeled, maskTools, reservedRefs, noRefs, ...rest]
}

/**
 * A ready image model whose reference limit is exactly the guide reservation,
 * so it can mask but has no free area-ref slot.
 */
function reservedRefsModel(model: UpaiModel): UpaiModel {
  return {
    ...model,
    id: 'reserved-refs-image',
    name: 'Reserved Refs Image (local)',
    description: '',
    capabilities: {
      ...model.capabilities,
      masks: undefined,
      references: {
        ...model.capabilities.references,
        image: { max: 2, required: 0 },
      },
    },
  }
}

/**
 * A ready image model with no references, so the mask flow offers a switch.
 */
function noRefsModel(model: UpaiModel): UpaiModel {
  return {
    ...model,
    id: 'no-refs-image',
    name: 'No Refs Image (local)',
    description: '',
    capabilities: {
      ...model.capabilities,
      masks: undefined,
      references: {
        ...model.capabilities.references,
        image: { max: 0, required: 0 },
      },
    },
  }
}

/**
 * A second ready image model that offers only the brush and eraser tools.
 */
function maskToolsModel(model: UpaiModel): UpaiModel | null {
  const masks = model.capabilities.masks

  if (isNil(masks)) {
    return null
  }

  return {
    ...model,
    id: 'mask-tools-image',
    name: 'Mask Tools Image (local)',
    description: '',
    capabilities: {
      ...model.capabilities,
      masks: { ...masks, tools: ['brush', 'eraser'] },
    },
  }
}

/**
 * A ready video model with scale resolutions, so the picker shows pixel labels.
 */
export function scaleVideoModels(models: readonly UpaiModel[]): readonly UpaiModel[] {
  const [base] = models

  if (isNil(base)) {
    return models
  }

  const scale: UpaiModel = {
    ...base,
    id: 'minimax-h3-scale',
    name: 'MiniMax H3 Scale (local)',
    description: '',
    status: 'ready',
    status_reason: null,
    capabilities: {
      ...base.capabilities,
      resolutions: [...SCALE_RESOLUTIONS],
      default_resolution: '0.9',
      aspect_ratios: [...SCALE_ASPECTS],
      default_aspect_ratio: '16:9',
      sizes: SCALE_SIZES,
      references: {
        ...base.capabilities.references,
        audio: { max: 1, required: 0 },
      },
      frames: { start: false, end: false, start_required: false, end_required: false },
      duration: { min: 4, max: 15, default: 5, step: 1 },
      fps: 24,
    },
  }

  return [...models, scale]
}

export function staleVideoModels(models: readonly UpaiModel[]): readonly UpaiModel[] {
  const [first, ...rest] = models

  if (isNil(first)) {
    return models
  }

  const stale: UpaiModel = {
    ...first,
    status: 'stale',
    status_reason: CUSTOM_MOCK_STALE_REASON,
  }

  return [stale, ...rest]
}

/**
 * Marks the pack's mask-areas model stale, the state after a workflow edit.
 */
export function staleMaskAreaModel(models: readonly UpaiModel[]): readonly UpaiModel[] {
  return models.map((model) => {
    if (model.id !== 'qwen-2-1-mask-areas') {
      return model
    }

    return { ...model, status: 'stale', status_reason: CUSTOM_MOCK_STALE_REASON }
  })
}

import { isNil } from 'lodash-es'

import { MLX_ENDPOINT_ID } from '../../endpoints'
import type { Rule } from '../../provider-errors/types'
import type { ProviderKindId } from '../../providers/types'
import { MLX_ERROR_RULES } from './errors-mlx'
import { endpointIdFromPresetId, isCustomPresetId } from './index'

// ComfyUI reports only the node id for a rejected widget value.
// The built-in tool workflow puts SeedVR2VideoUpscaler at node 12.
const COMFY_NODE_TYPES: Readonly<Record<string, string>> = {
  '12': 'SeedVR2VideoUpscaler',
}

/** Family rules for raw `upai:<code>: <message>` adapter text. */
export const CUSTOM_ERROR_RULES: readonly Rule[] = [
  {
    match: 'upai:unauthorized',
    title: 'The endpoint token is not valid.',
    hint: 'Open Settings and paste the token.',
    kind: 'account',
  },
  {
    match: 'upai:forbidden',
    title: 'ComfyUI refused this computer.',
    hint: 'Enable LAN access in ComfyUI or add a token.',
    kind: 'account',
  },
  {
    match: 'upai:invalid_request',
    title: 'The workflow does not accept these settings.',
    hint: 'Check the workflow fields.',
    kind: 'input',
  },
  {
    match: 'upai:model_not_found',
    title: 'This workflow is gone from ComfyUI.',
    hint: 'Save it again in ComfyUI.',
    kind: 'input',
  },
  {
    match: 'upai:workflow_invalid',
    title: 'ComfyUI rejected the workflow.',
    hint: 'Open it in ComfyUI and run it once.',
    kind: 'provider',
  },
  {
    match: 'upai:insufficient_storage',
    title: 'ComfyUI is out of disk space.',
    hint: 'Free space on the ComfyUI machine, then try again.',
    kind: 'provider',
  },
  {
    match: 'upai:too_large',
    title: 'The file is too large for ComfyUI.',
    hint: 'Use a smaller file or raise the limit in ComfyUI.',
    kind: 'input',
  },
  {
    match: 'upai:queue_full',
    title: 'The ComfyUI queue is full.',
    hint: 'Wait and try again.',
    kind: 'busy',
    retry: true,
  },
  {
    match: 'upai:job_not_found',
    title: 'ComfyUI lost this job.',
    hint: 'ComfyUI was restarted or the job was cleaned up. Generate again.',
    kind: 'provider',
  },
  {
    match: /^upai:job_failed: \d+(?: \([^)]+\))?: Value not in list/,
    title: (raw: string): string => {
      const match = raw.match(/^upai:job_failed: (\d+)(?: \(([^)]+)\))?: Value not in list/)

      if (isNil(match)) {
        return 'ComfyUI rejected the workflow.'
      }

      const node = match[1] ?? ''
      const type = match[2] ?? COMFY_NODE_TYPES[node]
      let label = `node ${node}`

      if (!isNil(type)) {
        label = `${type} (node ${node})`
      }

      return `ComfyUI rejected the workflow: ${label} got invalid settings.`
    },
    hint: 'Update the workflow in ComfyUI.',
    kind: 'provider',
  },
  {
    match: /^upai:job_failed: Job cancelled/,
    title: 'This run was stopped.',
    kind: 'provider',
    retry: true,
  },
  {
    match: 'upai:job_failed',
    title: 'ComfyUI failed this job.',
    kind: 'provider',
  },
  {
    match: 'upai:comfy_unavailable',
    title: 'ComfyUI is not reachable.',
    hint: 'Start ComfyUI, then try again.',
    kind: 'provider',
    retry: true,
  },
  {
    match: 'upai:config_invalid',
    title: 'The ComfyUI pack settings are broken.',
    hint: 'Fix config.json in ComfyUI.',
    kind: 'account',
  },
  {
    match: /upai:(?:timeout|internal)\b/,
    title: 'ComfyUI did not answer in time.',
    hint: 'Try again.',
    kind: 'provider',
    retry: true,
  },
  {
    match: 'upai:endpoint_removed',
    title: 'This endpoint was removed.',
    kind: 'account',
  },
]

/** The MLX engine speaks the same protocol, and its texts are about this Mac. */
export function endpointErrorRules(endpointId: string | null): readonly Rule[] {
  if (endpointId === MLX_ENDPOINT_ID) {
    return MLX_ERROR_RULES
  }

  return CUSTOM_ERROR_RULES
}

interface ErrorRulesParams {
  provider: ProviderKindId
  presetId: string

  /** Rules of the preset, when it is known. */
  own: readonly Rule[] | undefined
}

/**
 * Rules for one model. A model of an endpoint reaches the page as JSON, which drops patterns
 * and functions, so its rules always come from here.
 */
export function errorRulesOf(params: ErrorRulesParams): readonly Rule[] {
  const { provider, presetId, own } = params

  if (provider === 'custom' || isCustomPresetId(presetId)) {
    return endpointErrorRules(endpointIdFromPresetId(presetId))
  }

  return own ?? []
}

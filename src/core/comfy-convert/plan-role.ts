import { isEmpty } from 'lodash-es'

import type { ModelPlan, ModelRole } from './plan-types'

const UPSCALER = /upscale|SeedVR|SUPIR|FlashVSR|StableSR|InvSR|CCSR|RTXVideoSuperResolution/i

const ROLE_NODES: readonly (readonly [Exclude<ModelRole, 'generate'>, RegExp])[] = [
  ['interpolate', /VFI|interpolat/i],
  ['remove_background', /rembg|RMBG|BiRefNet|remove ?background/i],
  ['upscale', UPSCALER],
]

/**
 * Files the app already treats as tools go there: upscale, smooth motion, background removal.
 * Anything with a prompt or more than one file stays a model, because tools take one file only.
 */
export function toolRole(plan: ModelPlan): ModelRole {
  const [media] = plan.media
  const isOneFile = plan.media.length === 1 && isEmpty(plan.splitters) && media?.kind === plan.kind

  if (!isOneFile || !isEmpty(plan.prompts)) {
    return 'generate'
  }

  const nodes = [...plan.closure.nodes.values()]

  // A generator that ends with an upscale step is still a generator. Some upscalers also have a
  // seed and a model, so what counts is whether anything else makes pixels.
  if (!plan.isUtility) {
    const isUpscaler = nodes.every((flat) => {
      return !flat.facts.isSampler || UPSCALER.test(flat.node.type)
    })

    const role = isUpscaler ? 'upscale' : 'generate'

    return role
  }

  const match = ROLE_NODES.find(([role, pattern]) => {
    return (
      (role !== 'interpolate' || plan.kind === 'video') &&
      nodes.some((flat) => {
        return pattern.test(flat.node.type)
      })
    )
  })

  return match?.[0] ?? 'generate'
}

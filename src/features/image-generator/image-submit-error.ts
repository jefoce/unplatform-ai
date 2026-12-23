import { isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import { errorRulesOf } from '@/core/presets/custom/errors'
import { findImagePreset } from '@/core/presets/image'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { ProviderKindId } from '@/core/providers/types'
import { submitErrorEntry } from '@/lib/submit-error'

import { useImageGeneratorStore } from './store'

/**
 * Friendly error for a failed image submit, using the current preset rules.
 */
export function imageSubmitError(error: unknown): FriendlyError {
  const { presetId } = useImageGeneratorStore.getState()
  const preset = findImagePreset(presetId)
  let provider: ProviderKindId = 'openrouter'

  if (!isNil(preset)) {
    provider = primaryBinding(preset).provider
  }

  const rules = errorRulesOf({ provider, presetId, own: preset?.errors })

  return submitErrorEntry({ error, rules, provider })
}

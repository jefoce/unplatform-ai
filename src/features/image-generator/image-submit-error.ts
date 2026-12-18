import { isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import { findImagePreset } from '@/core/presets/image'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { ProviderKindId } from '@/core/providers/types'
import { submitErrorEntry } from '@/lib/submit-error'

import { useImageGeneratorStore } from './store'

/**
 * Friendly error for a failed image submit, using the current preset rules.
 */
export function imageSubmitError(error: unknown): FriendlyError {
  const preset = findImagePreset(useImageGeneratorStore.getState().presetId)
  const rules = preset?.errors ?? []
  let provider: ProviderKindId = 'openrouter'

  if (!isNil(preset)) {
    provider = primaryBinding(preset).provider
  }

  return submitErrorEntry({ error, rules, provider })
}

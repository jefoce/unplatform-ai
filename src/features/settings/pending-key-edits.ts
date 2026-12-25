import { isUndefined } from 'lodash-es'

import type { ProviderSecretField } from '@/core/providers/types'

import type { Edits } from './settings-draft-edits'
import type { SettingsDraft } from './use-settings-draft'

/** True when any of these keys was typed or marked for removal, and not saved. */
export function hasPendingKeys(edits: Edits, fields: readonly ProviderSecretField[]): boolean {
  return fields.some((field) => {
    return !isUndefined(edits[field.name])
  })
}

/** Forgets what was typed while a sign-in ran, so Save cannot put it over the new keys. */
export function dropPendingKeys(
  draft: SettingsDraft,
  fields: readonly ProviderSecretField[],
): void {
  for (const field of fields) {
    draft.onFieldChange(field.name, { value: '' })
  }
}

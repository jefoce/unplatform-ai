'use client'

import {
  FILE_STORAGE_PATH,
  FILE_STORAGE_WARNING,
  KEYCHAIN_FILE_STORAGE_LABEL,
  KEYCHAIN_STORAGE_HEADING,
  KEYCHAIN_SYSTEM_STORAGE_LABEL,
  keychainStorageDetail,
} from '@/core/keychain-copy'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { CheckItem } from '@/ui/CheckItem'

interface KeysStorageChoicesProps {
  status: SecretStatus
  selectedStorage: SecretStorageChoice
  isSystemUnavailable: boolean
  isDisabled: boolean
  onSelect: (value: string) => void
}

/** Radio rows for the key storage choice, with the file warning below. */
export function KeysStorageChoices(props: KeysStorageChoicesProps) {
  const { status, selectedStorage, isSystemUnavailable, isDisabled } = props

  return (
    <div role="radiogroup" aria-label={KEYCHAIN_STORAGE_HEADING} className="space-y-2">
      {!isSystemUnavailable && (
        <CheckItem
          label={KEYCHAIN_SYSTEM_STORAGE_LABEL}
          value="system"
          detail={keychainStorageDetail(status.os)}
          isChecked={selectedStorage === 'system'}
          isDisabled={isDisabled}
          onSelect={props.onSelect}
        />
      )}
      <div className="space-y-1">
        <CheckItem
          label={KEYCHAIN_FILE_STORAGE_LABEL}
          value="file"
          detail={FILE_STORAGE_PATH}
          isChecked={selectedStorage === 'file'}
          isDisabled={isDisabled}
          onSelect={props.onSelect}
        />
        <p className="px-2 text-xxs text-fg-2">{FILE_STORAGE_WARNING}</p>
      </div>
    </div>
  )
}

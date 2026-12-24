'use client'

import {
  KEYCHAIN_LEFTOVER_BUTTON_LABEL,
  KEYCHAIN_LEFTOVER_FILE_NOTE,
  KEYCHAIN_LEFTOVER_SYSTEM_NOTE,
} from '@/core/keychain-copy'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'
import { Button } from '@/ui/Button'

interface KeysLeftoverNoticeProps {
  leftover: SecretStorageChoice
  isCleaning: boolean
  isDisabled: boolean
  onCleanup: () => void
}

/**
 * Names the storage that may still hold old key copies and removes them.
 */
export function KeysLeftoverNotice(props: KeysLeftoverNoticeProps) {
  const { leftover, isCleaning, isDisabled } = props
  const note = leftover === 'file' ? KEYCHAIN_LEFTOVER_FILE_NOTE : KEYCHAIN_LEFTOVER_SYSTEM_NOTE

  return (
    <div className="space-y-2">
      <p className="text-xxs text-fg-2">{note}</p>
      <Button
        size="sm"
        variant="outline"
        loading={isCleaning}
        disabled={isDisabled}
        onClick={props.onCleanup}
      >
        {KEYCHAIN_LEFTOVER_BUTTON_LABEL}
      </Button>
    </div>
  )
}

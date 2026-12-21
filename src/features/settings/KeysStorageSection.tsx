'use client'

import {
  KEYCHAIN_KEYS_HEADING,
  KEYCHAIN_RESTORE_BUTTON_LABEL,
  KEYCHAIN_STORAGE_HEADING,
  keychainOsKind,
} from '@/core/keychain-copy'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

import { KeysStorageChoices } from './KeysStorageChoices'
import { useKeysStorageActions } from './use-keys-storage-actions'

interface KeysStorageSectionProps {
  status: SecretStatus
}

/** Shows where keys live and moves them between the keychain and a file. */
export function KeysStorageSection(props: KeysStorageSectionProps) {
  const { status } = props

  const isSystemUnavailable =
    keychainOsKind(status.os) === 'linux' && status.probeState === 'no-secure-store'

  let selectedStorage: SecretStorageChoice = 'system'

  if (isSystemUnavailable || status.storageChoice === 'file' || status.storage === 'file') {
    selectedStorage = 'file'
  }

  const actions = useKeysStorageActions(selectedStorage)

  return (
    <section data-keys-section="" className="space-y-3">
      <div>
        <h3 className="text-xs font-semibold text-fg">{KEYCHAIN_KEYS_HEADING}</h3>
        <p className="text-xxs text-fg-2">{KEYCHAIN_STORAGE_HEADING}</p>
      </div>
      <KeysStorageChoices
        status={status}
        selectedStorage={selectedStorage}
        isSystemUnavailable={isSystemUnavailable}
        isDisabled={actions.isBusy}
        onSelect={actions.handleSelect}
      />
      {actions.isSwitching && (
        <p className="flex items-center gap-2 text-xxs text-fg-2">
          <Spinner size={14} /> Moving keys...
        </p>
      )}
      {status.restoreAvailable && (
        <Button
          size="sm"
          variant="outline"
          loading={actions.isRestoring}
          disabled={actions.isBusy && !actions.isRestoring}
          onClick={actions.handleRestore}
        >
          {KEYCHAIN_RESTORE_BUTTON_LABEL}
        </Button>
      )}
    </section>
  )
}

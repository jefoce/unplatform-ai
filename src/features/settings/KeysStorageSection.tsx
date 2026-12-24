'use client'

import { isNil } from 'lodash-es'

import {
  KEYCHAIN_ALLOW_ACCESS_LABEL,
  KEYCHAIN_KEYS_HEADING,
  KEYCHAIN_RESTORE_BUTTON_LABEL,
  KEYCHAIN_STORAGE_HEADING,
  keychainOsKind,
} from '@/core/keychain-copy'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

import { KeysLeftoverNotice } from './KeysLeftoverNotice'
import { KeysStorageChoices } from './KeysStorageChoices'
import { useKeysStorageActions } from './use-keys-storage-actions'

interface KeysStorageSectionProps {
  status: SecretStatus
  isRetrying: boolean
  onRetry: () => Promise<void>
}

function isSystemUnavailableOf(status: SecretStatus): boolean {
  return keychainOsKind(status.os) === 'linux' && status.probeState === 'no-secure-store'
}

function selectedStorageOf(status: SecretStatus): SecretStorageChoice {
  if (
    isSystemUnavailableOf(status) ||
    status.storageChoice === 'file' ||
    status.storage === 'file'
  ) {
    return 'file'
  }

  return 'system'
}

function isAllowKeychainVisible(status: SecretStatus): boolean {
  if (status.probeState !== 'needs-access' || status.loaded || status.denied || status.loading) {
    return false
  }

  return isNil(status.prompt)
}

/**
 * Shows where keys live and moves them between the keychain and a file.
 */
export function KeysStorageSection(props: KeysStorageSectionProps) {
  const { status, isRetrying } = props
  const isSystemUnavailable = isSystemUnavailableOf(status)
  const selectedStorage = selectedStorageOf(status)
  const actions = useKeysStorageActions(selectedStorage, status)

  const handleAllowKeychain = () => {
    void props.onRetry()
  }

  return (
    <section data-keys-section="" className="space-y-3">
      <div>
        <h3 className="text-xs font-semibold text-fg">{KEYCHAIN_KEYS_HEADING}</h3>
        <p className="text-xxs text-fg-2">{KEYCHAIN_STORAGE_HEADING}</p>
        {isAllowKeychainVisible(status) && (
          <Button size="sm" variant="outline" loading={isRetrying} onClick={handleAllowKeychain}>
            {KEYCHAIN_ALLOW_ACCESS_LABEL}
          </Button>
        )}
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
      {status.loaded && !isNil(status.leftover) && (
        <KeysLeftoverNotice
          leftover={status.leftover}
          isCleaning={actions.isCleaning}
          isDisabled={actions.isBusy && !actions.isCleaning}
          onCleanup={actions.handleCleanup}
        />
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

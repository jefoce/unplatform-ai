'use client'

import {
  KEYCHAIN_MAC_ALLOW,
  KEYCHAIN_MAC_TAIL,
  keychainOsHint,
  keychainOsKind,
} from '@/core/keychain-copy'

interface KeychainOsDialogHintProps {
  os: string
}

/** Describes what the OS keychain dialog asks for on this platform. */
export function KeychainOsDialogHint(props: KeychainOsDialogHintProps) {
  if (keychainOsKind(props.os) === 'macos') {
    return (
      <p className="text-xs text-fg-2">
        Choose <strong className="font-semibold text-fg">{KEYCHAIN_MAC_ALLOW}</strong>
        {KEYCHAIN_MAC_TAIL}
      </p>
    )
  }

  return <p className="text-xs text-fg-2">{keychainOsHint(props.os)}</p>
}

'use client'

import { KEYCHAIN_SERVICE, KEYCHAIN_SINGLE_ACCOUNT } from '@/core/keychain-copy'

interface KeychainEntryListProps {
  names: readonly string[]
}

/**
 * Lists the real keychain item and any key names the probe returned. Never values.
 */
export function KeychainEntryList(props: KeychainEntryListProps) {
  const names = [
    KEYCHAIN_SINGLE_ACCOUNT,
    ...props.names.filter((name) => {
      return name !== KEYCHAIN_SINGLE_ACCOUNT
    }),
  ]

  return (
    <ul className="space-y-1 rounded-control border border-line bg-surface-2 px-3 py-2 font-mono text-xs text-fg-2">
      {names.map((name) => {
        return (
          <li key={name}>
            {KEYCHAIN_SERVICE} › {name}
          </li>
        )
      })}
    </ul>
  )
}

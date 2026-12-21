'use client'

import { isEmpty } from 'lodash-es'

import { KEYCHAIN_SERVICE } from '@/core/keychain-copy'
import { SECRET_NAMES } from '@/core/secret-names'

interface KeychainEntryListProps {
  names: readonly string[]
}

/** Lists the keychain service and key names, never values. */
export function KeychainEntryList(props: KeychainEntryListProps) {
  let names = props.names

  if (isEmpty(props.names)) {
    names = SECRET_NAMES
  }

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

'use client'

import { useState } from 'react'

import {
  DEFAULT_KEY_LIFETIME,
  DEFAULT_KEY_LIMIT_USD,
  type KeyLifetime,
} from '@/core/api/connections'
import type { SecretName } from '@/core/secret-names'
import type { CreditsInfo, SecretStatus } from '@/core/types'
import { useAsyncAction } from '@/lib/use-async-action'
import { useNow } from '@/lib/use-now'
import { Button } from '@/ui/Button'

import { keyActions, keyLine, UNSAVED_LINE, WAITING_LINE } from './connect-text'
import { ConnectRow } from './ConnectRow'
import { OpenRouterKeyOptions } from './OpenRouterKeyOptions'
import { removeConnection } from './remove-connection'
import { useOpenRouterConnect } from './use-openrouter-connect'

interface OpenRouterConnectProps {
  status: SecretStatus
  credits: CreditsInfo | undefined

  /** Keys were typed by hand and not saved. */
  hasEdits: boolean
  onConnected: () => void
}

const SECRETS = [
  'OPENROUTER_API_KEY',
  'OPENROUTER_MANAGEMENT_KEY',
] as const satisfies readonly SecretName[]

function disconnect(status: SecretStatus): Promise<void> {
  return removeConnection({
    keys: status.keys,
    name: 'OpenRouter',
    message:
      'This removes your saved OpenRouter keys from this computer. The key itself stays on OpenRouter until you delete it there, under API keys.',
    secrets: SECRETS,
  })
}

/** Signs in to OpenRouter in the browser and gets a key with a limit and an end. */
export function OpenRouterConnect(props: OpenRouterConnectProps) {
  const { status, credits, hasEdits } = props
  const [limit, setLimit] = useState<number | null>(DEFAULT_KEY_LIMIT_USD)
  const [lifetime, setLifetime] = useState<KeyLifetime>(DEFAULT_KEY_LIFETIME)
  const signIn = useOpenRouterConnect(status, props.onConnected)
  const now = useNow(true)

  const key = status.keys.OPENROUTER_API_KEY
  const keyState = { status: key, credits, now }
  const { isWaiting } = signIn
  const isBlocked = isWaiting || hasEdits
  const { canConnect, canDisconnect } = keyActions({ ...keyState, isBlocked })
  const keyText = keyLine(keyState)
  const idleLine = hasEdits ? UNSAVED_LINE : keyText
  const line = isWaiting ? WAITING_LINE : idleLine
  const error = isWaiting ? null : signIn.error
  const connectLabel = key.set ? 'Connect again' : 'Connect'

  const connecting = useAsyncAction(() => {
    return signIn.connect({ limit, lifetime })
  })

  const cancelling = useAsyncAction(signIn.cancel)

  const ending = useAsyncAction(() => {
    return disconnect(status)
  })

  return (
    <div className="space-y-3">
      <ConnectRow name="OpenRouter account" line={line} error={error}>
        {canConnect && (
          <Button
            size="sm"
            variant="soft"
            aria-label={`${connectLabel} OpenRouter`}
            loading={connecting.isRunning}
            onClick={connecting.run}
          >
            {connectLabel}
          </Button>
        )}
        {isWaiting && (
          <Button size="sm" variant="ghost" loading={cancelling.isRunning} onClick={cancelling.run}>
            Cancel
          </Button>
        )}
        {canDisconnect && (
          <Button size="sm" variant="ghost" loading={ending.isRunning} onClick={ending.run}>
            Disconnect
          </Button>
        )}
      </ConnectRow>
      {canConnect && (
        <OpenRouterKeyOptions
          limit={limit}
          lifetime={lifetime}
          onLimitChange={setLimit}
          onLifetimeChange={setLifetime}
        />
      )}
    </div>
  )
}

'use client'

import { R2_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretKeyStatus, SecretStatus } from '@/core/types'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { ConnectRow } from './ConnectRow'
import { R2TokenStep } from './R2TokenStep'
import { removeConnection } from './remove-connection'
import { type R2Connection, useR2Connect } from './use-r2-connect'

interface R2ConnectProps {
  status: SecretStatus
}

function lineOf(isConnected: boolean, isFixed: boolean): string {
  if (isFixed) {
    return 'Set by environment'
  }

  if (isConnected) {
    return 'Connected'
  }

  return 'Paste one token. The app makes its own bucket.'
}

interface R2State {
  isConnected: boolean
  isFixed: boolean
}

function r2State(keys: Record<SecretName, SecretKeyStatus>): R2State {
  return {
    isConnected: R2_NAMES.every((name) => {
      return keys[name].set
    }),
    isFixed: R2_NAMES.some((name) => {
      return keys[name].source === 'env'
    }),
  }
}

interface ActionParams extends R2State {
  connection: R2Connection
}

type R2Action = 'connect' | 'cancel' | 'disconnect'

/** The one button of the row. Null while nothing may be changed. */
function actionOf(params: ActionParams): R2Action | null {
  const { isConnected, isFixed, connection } = params

  if (isFixed || connection.isRunning) {
    return null
  }

  if (isConnected) {
    return 'disconnect'
  }

  if (connection.isOpen) {
    return 'cancel'
  }

  return 'connect'
}

function disconnect(): Promise<void> {
  return removeConnection({
    name: 'Cloudflare R2',
    message:
      'This removes the R2 keys from this computer. The token, the bucket and its files stay on Cloudflare until you delete them there.',
    secrets: R2_NAMES,
  })
}

/** Connects Cloudflare R2 with one pasted token. */
export function R2Connect(props: R2ConnectProps) {
  const { keys } = props.status
  const connection = useR2Connect(props.status)

  const { isConnected, isFixed } = r2State(keys)
  const action = actionOf({ isConnected, isFixed, connection })
  const isPasting = connection.isOpen && !isConnected
  const starting = useAsyncAction(connection.start)
  const ending = useAsyncAction(disconnect)

  return (
    <div className="space-y-3">
      <ConnectRow name="Cloudflare account" line={lineOf(isConnected, isFixed)} error={null}>
        {action === 'connect' && (
          <Button
            size="sm"
            variant="soft"
            aria-label="Connect Cloudflare"
            loading={starting.isRunning}
            onClick={starting.run}
          >
            Connect
          </Button>
        )}
        {action === 'cancel' && (
          <Button size="sm" variant="ghost" onClick={connection.reset}>
            Cancel
          </Button>
        )}
        {action === 'disconnect' && (
          <Button size="sm" variant="ghost" loading={ending.isRunning} onClick={ending.run}>
            Disconnect
          </Button>
        )}
      </ConnectRow>
      {isPasting && <R2TokenStep connection={connection} />}
    </div>
  )
}

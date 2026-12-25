'use client'

import { R2_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretKeyStatus, SecretStatus } from '@/core/types'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { UNSAVED_LINE } from './connect-text'
import { ConnectRow } from './ConnectRow'
import { R2TokenStep } from './R2TokenStep'
import { removeConnection } from './remove-connection'
import { type R2Connection, useR2Connect } from './use-r2-connect'

interface R2ConnectProps {
  status: SecretStatus

  /** Keys were typed by hand and not saved. */
  hasEdits: boolean
  onConnected: () => void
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
  hasEdits: boolean
}

type R2Action = 'connect' | 'cancel' | 'disconnect'

/** The one button of the row. Null while nothing may be changed. */
function actionOf(params: ActionParams): R2Action | null {
  const { isConnected, isFixed, connection, hasEdits } = params

  if (isFixed || hasEdits || connection.isRunning) {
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

function disconnect(keys: Record<SecretName, SecretKeyStatus>): Promise<void> {
  return removeConnection({
    keys,
    name: 'Cloudflare R2',
    message:
      'This removes the R2 keys from this computer. The token, the bucket and its files stay on Cloudflare until you delete them there.',
    secrets: R2_NAMES,
  })
}

/** Connects Cloudflare R2 with one pasted token. */
export function R2Connect(props: R2ConnectProps) {
  const { status, hasEdits } = props
  const { keys } = status
  const connection = useR2Connect(status, props.onConnected)

  const { isConnected, isFixed } = r2State(keys)
  const action = actionOf({ isConnected, isFixed, connection, hasEdits })
  const isPasting = connection.isOpen && !isConnected && !hasEdits
  const stateLine = lineOf(isConnected, isFixed)
  const line = hasEdits ? UNSAVED_LINE : stateLine

  const ending = useAsyncAction(() => {
    return disconnect(keys)
  })

  return (
    <div className="space-y-3">
      <ConnectRow name="Cloudflare account" line={line} error={null}>
        {action === 'connect' && (
          <Button
            size="sm"
            variant="soft"
            aria-label="Connect Cloudflare"
            onClick={connection.start}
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

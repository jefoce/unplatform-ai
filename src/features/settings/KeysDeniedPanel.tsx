'use client'

import { toast } from 'sonner'
import { mutate } from 'swr'

import {
  KEYCHAIN_DENIED_BODY,
  KEYCHAIN_DENIED_TITLE,
  KEYCHAIN_EMPTY_FILE_TOAST,
  KEYCHAIN_MOVED_TOAST,
  KEYCHAIN_TRY_AGAIN_LABEL,
  KEYCHAIN_USE_FILE_LABEL,
} from '@/core/keychain-copy'
import type { SecretStatus } from '@/core/types'
import { SECRETS_KEY } from '@/lib/api/swr-keys'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { switchToFileWithFallback } from './switch-file-storage'

interface KeysDeniedPanelProps {
  status: SecretStatus | undefined
  isRetrying: boolean
  onRetry: () => Promise<void>
}

/**
 * Shown when the OS denied keychain access, with retry and file options.
 */
export function KeysDeniedPanel(props: KeysDeniedPanelProps) {
  const switchAction = useAsyncAction(async () => {
    const outcome = await switchToFileWithFallback({ status: props.status })

    if (outcome === 'moved' || outcome === 'empty') {
      await mutate(SECRETS_KEY)

      if (outcome === 'empty') {
        toast.success(KEYCHAIN_EMPTY_FILE_TOAST)
      } else {
        toast.success(KEYCHAIN_MOVED_TOAST)
      }
    }
  })

  const handleRetry = () => {
    void props.onRetry()
  }

  const handleUseFile = () => {
    void switchAction.run()
  }

  return (
    <div
      data-keys-denied=""
      className="space-y-3 rounded-control border border-danger/40 bg-danger/10 p-3"
    >
      <div>
        <p className="text-xs font-semibold text-fg">{KEYCHAIN_DENIED_TITLE}</p>
        <p className="text-xxs text-fg-2">{KEYCHAIN_DENIED_BODY}</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" loading={props.isRetrying} onClick={handleRetry}>
          {KEYCHAIN_TRY_AGAIN_LABEL}
        </Button>
        <Button
          size="sm"
          variant="outline"
          loading={switchAction.isRunning}
          onClick={handleUseFile}
        >
          {KEYCHAIN_USE_FILE_LABEL}
        </Button>
      </div>
    </div>
  )
}

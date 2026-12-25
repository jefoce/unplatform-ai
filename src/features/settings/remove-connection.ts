'use client'

import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'
import { refreshAfterKeyChange } from '@/lib/api/connections'
import { saveSecrets } from '@/lib/api/settings'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

interface RemoveConnectionParams {
  name: string

  /** What stays on the other side. */
  message: string
  secrets: readonly SecretName[]
  keys: Record<SecretName, SecretKeyStatus>
}

/** Asks first, because a key pasted by hand cannot be read again. */
export async function removeConnection(params: RemoveConnectionParams): Promise<void> {
  const { name, message, secrets, keys } = params

  const isConfirmed = await confirmAction({
    title: `Disconnect ${name}?`,
    message,
    confirmLabel: 'Disconnect',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })

  if (!isConfirmed) {
    return
  }

  // A key from the environment cannot be removed here, and would stop the others too.
  const saved = secrets.filter((secret) => {
    return keys[secret].set && keys[secret].source !== 'env'
  })

  try {
    await saveSecrets(
      Object.fromEntries(
        saved.map((secret) => {
          return [secret, null]
        }),
      ),
    )

    await refreshAfterKeyChange()
  } catch (error) {
    toastError(error, 'Could not disconnect')
  }
}

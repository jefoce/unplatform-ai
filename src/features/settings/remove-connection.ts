'use client'

import type { SecretName } from '@/core/secret-names'
import { refreshAfterKeyChange } from '@/lib/api/connections'
import { saveSecrets } from '@/lib/api/settings'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

interface RemoveConnectionParams {
  name: string

  /** What stays on the other side. */
  message: string
  secrets: readonly SecretName[]
}

/** Asks first, because a key pasted by hand cannot be read again. */
export async function removeConnection(params: RemoveConnectionParams): Promise<void> {
  const { name, message, secrets } = params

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

  try {
    await saveSecrets(
      Object.fromEntries(
        secrets.map((secret) => {
          return [secret, null]
        }),
      ),
    )

    await refreshAfterKeyChange()
  } catch (error) {
    toastError(error, 'Could not disconnect')
  }
}

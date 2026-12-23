'use client'

import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { checkForUpdate } from './check-update'
import { useInstallUpdate } from './use-install-update'

function checkNow(): void {
  void checkForUpdate(true)
}

function openReleasePage(): void {
  void platform.openReleasePage().catch((error: unknown) => {
    toastError(error, 'Could not open the release page')
  })
}

/** Update actions for the App section, one install action shared with the toast. */
export function useAppUpdateActions() {
  const install = useInstallUpdate()

  const installNow = () => {
    void install.run()
  }

  return {
    isInstalling: install.isRunning,
    check: checkNow,
    installNow,
    openRelease: openReleasePage,
  }
}

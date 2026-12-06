'use client'

import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

interface ModelLicenseLinkProps {
  url: string
}

/**
 * Opens one stored license text in the browser.
 */
export function ModelLicenseLink(props: ModelLicenseLinkProps) {
  const { url } = props

  const handleOpen = () => {
    void platform.openExternal(url).catch((error: unknown) => {
      toastError(error, 'Could not open the license')
    })
  }

  return (
    <button
      type="button"
      className="underline-offset-2 transition hover:text-fg hover:underline focus-visible:text-fg focus-visible:underline focus-visible:outline-none"
      onClick={handleOpen}
    >
      Full terms
    </button>
  )
}

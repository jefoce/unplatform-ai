'use client'

import { cn } from '@/lib/cn'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

interface ModelLicenseLinkProps {
  url: string
  label: string
  className?: string
}

/**
 * Opens one license text in the browser.
 */
export function ModelLicenseLink(props: ModelLicenseLinkProps) {
  const { url, label, className } = props

  const handleOpen = () => {
    void platform.openExternal(url).catch((error: unknown) => {
      toastError(error, 'Could not open the license')
    })
  }

  return (
    <button
      type="button"
      className={cn(
        'underline-offset-2 transition hover:text-fg hover:underline focus-visible:text-fg focus-visible:underline focus-visible:outline-none',
        className,
      )}
      onClick={handleOpen}
    >
      {label}
    </button>
  )
}

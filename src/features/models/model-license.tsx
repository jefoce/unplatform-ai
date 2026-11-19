'use client'

import type { ModelLicense } from '@/core/models/model-schema'
import { cn } from '@/lib/cn'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

interface ModelLicenseLinkProps {
  license: ModelLicense
  className?: string
}

export function ModelLicenseLink(props: ModelLicenseLinkProps) {
  const { license, className } = props

  const handleOpen = () => {
    void platform.openExternal(license.url).catch((error: unknown) => {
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
      {license.id}
    </button>
  )
}

'use client'

import { isNil } from 'lodash-es'

import type { ModelLicenseNotice as ModelLicenseNoticeData } from '@/core/models/model-types'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

interface ModelLicenseNoticeProps {
  notice: ModelLicenseNoticeData
}

/**
 * Non-commercial terms a pack carries, with the link to its full text.
 */
export function ModelLicenseNotice(props: ModelLicenseNoticeProps) {
  const { notice } = props
  const termsUrl = notice.links[0]

  const handleOpen = () => {
    if (isNil(termsUrl)) {
      return
    }

    void platform.openExternal(termsUrl).catch((error: unknown) => {
      toastError(error, 'Could not open the license')
    })
  }

  return (
    <p data-model-license-notice className="text-xxs/relaxed text-fg-3">
      {notice.text}{' '}
      <button
        type="button"
        className="underline-offset-2 transition hover:text-fg hover:underline focus-visible:text-fg focus-visible:underline focus-visible:outline-none"
        onClick={handleOpen}
      >
        Full terms
      </button>
    </p>
  )
}

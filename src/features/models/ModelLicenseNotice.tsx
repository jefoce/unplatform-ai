'use client'

import type { ModelLicenseNotice as ModelLicenseNoticeData } from '@/core/models/model-constants'

import { ModelLicenseLink } from './ModelLicenseLink'

interface ModelLicenseNoticeProps {
  notice: ModelLicenseNoticeData
}

/**
 * Non-commercial terms a pack carries, with the links to its full texts.
 */
export function ModelLicenseNotice(props: ModelLicenseNoticeProps) {
  const { notice } = props

  return (
    <p data-model-license-notice className="text-xxs/relaxed text-fg-3">
      {notice.text}{' '}
      <span className="inline-flex gap-2">
        {notice.links.map((url) => {
          return <ModelLicenseLink key={url} url={url} label="Full terms" />
        })}
      </span>
    </p>
  )
}

'use client'

import { isNil } from 'lodash-es'

import { type ModelInstallView, modelTierLabel } from '@/core/models/model-types'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { ModelLicenseNotice } from '@/features/models/ModelLicenseNotice'
import { formatBytes } from '@/lib/format'

interface DownloadModelConfirmRowProps {
  model: ModelInstallView
}

/**
 * One pack in the download confirmation list.
 */
export function DownloadModelConfirmRow(props: DownloadModelConfirmRowProps) {
  const { model } = props
  const tierLabel = modelTierLabel(model.tier)

  return (
    <li data-download-model={model.id} className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-fg">{model.title}</span>
        <span className="text-xs text-fg-2 tabular-nums">{formatBytes(model.totalBytes)}</span>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-xxs text-fg-3">
        {!isNil(tierLabel) && (
          <>
            <span>{tierLabel}</span>
            <span aria-hidden>·</span>
          </>
        )}
        <ModelLicenseLink url={model.license.url} label={model.license.id} />
      </p>
      {!isNil(model.licenseNotice) && <ModelLicenseNotice notice={model.licenseNotice} />}
    </li>
  )
}

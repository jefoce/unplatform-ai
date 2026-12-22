'use client'

import { isNil } from 'lodash-es'
import { TriangleAlert } from 'lucide-react'

import type { MlxRepoCheck } from '@/core/mlx/check-types'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { formatBytes } from '@/lib/format'

import { MlxRunAsField } from './MlxRunAsField'

interface MlxUnprovenDetailsProps {
  check: MlxRepoCheck
  runAs: string
  onRunAsChange: (base: string) => void
}

/** A repo the check could not prove. It can still be downloaded and tried. */
export function MlxUnprovenDetails(props: MlxUnprovenDetailsProps) {
  const { check } = props

  if (isNil(check.fallback)) {
    return null
  }

  return (
    <div data-mlx-check="unproven" className="space-y-3">
      <div className="space-y-1">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber">
          <TriangleAlert size={14} aria-hidden />
          Not supported, may not run
        </p>
        <p className="text-xxs text-fg-2">{check.reason}</p>
      </div>
      <p className="text-xs text-fg">
        Download {formatBytes(check.fallback.downloadBytes)}. License:{' '}
        <ModelLicenseLink
          url={check.license?.url ?? ''}
          label={check.license?.name ?? check.license?.id ?? 'Not stated'}
        />
      </p>
      <MlxRunAsField value={props.runAs} onChange={props.onRunAsChange} />
    </div>
  )
}

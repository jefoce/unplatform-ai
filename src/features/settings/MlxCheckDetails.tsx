'use client'

import { CircleCheck, TriangleAlert } from 'lucide-react'

import type { MlxRepoCheck, MlxRepoMatch } from '@/core/mlx/check-types'
import { modelIdOf } from '@/core/mlx/installed-id'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { formatBytes } from '@/lib/format'

import { downloadSizeText } from './download-size-text'
import { useBytesLeft } from './use-bytes-left'

interface MlxCheckDetailsProps {
  check: MlxRepoCheck
  match: MlxRepoMatch
}

/** What a repo is, what it needs, and what to know before the download. */
export function MlxCheckDetails(props: MlxCheckDetailsProps) {
  const { check, match } = props
  const bytesLeft = useBytesLeft()
  const left = bytesLeft(modelIdOf(check.repoId), match.downloadBytes)
  const hasLimits = check.result === 'limited'
  const Icon = hasLimits ? TriangleAlert : CircleCheck
  const tone = hasLimits ? 'text-amber' : 'text-accent'
  const title = hasLimits ? 'Works with limits' : 'Works'
  const licenseLabel = check.license?.name ?? check.license?.id ?? 'Not stated'

  return (
    <div data-mlx-check={check.result} className="space-y-3">
      <div className="space-y-1">
        <p className={`flex items-center gap-1.5 text-xs font-semibold ${tone}`}>
          <Icon size={14} aria-hidden />
          {title}
        </p>
        {check.limits.map((limit) => {
          return (
            <p key={limit} className="text-xxs text-fg-2">
              {limit}
            </p>
          )
        })}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-fg-2">Model</dt>
        <dd className="text-fg">
          {match.title}, {match.kind}
        </dd>
        <dt className="text-fg-2">Download</dt>
        <dd className="text-fg">{downloadSizeText(left)}</dd>
        <dt className="text-fg-2">Memory</dt>
        <dd className="text-fg">about {formatBytes(match.memoryBytes)}</dd>
        <dt className="text-fg-2">License</dt>
        <dd className="text-fg">
          <ModelLicenseLink url={check.license?.url ?? ''} label={licenseLabel} />
        </dd>
      </dl>
    </div>
  )
}

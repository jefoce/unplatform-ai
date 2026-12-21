import type { StorageScan } from '@/core/models/model-types'
import type { RemoteStatus } from '@/lib/api/remote'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'

interface StorageSummaryProps {
  scan: StorageScan
  remote: RemoteStatus | undefined
}

const LABEL_CLASSES = 'text-xxs text-fg-3'
const VALUE_CLASSES = 'text-sm font-semibold text-fg tabular-nums'

/**
 * One-row storage totals, adding cloud storage when R2 is configured.
 */
export function StorageSummary(props: StorageSummaryProps) {
  const { scan, remote } = props
  const isRemoteConfigured = remote?.configured === true
  const columns = isRemoteConfigured ? 'grid-cols-5' : 'grid-cols-4'

  return (
    <dl className={cn('grid gap-3 rounded-card glass-control px-4 py-3', columns)}>
      <div data-storage-cell="" className="space-y-0.5">
        <dt className={LABEL_CLASSES}>Models</dt>
        <dd className={VALUE_CLASSES}>{formatBytes(scan.models.bytes)}</dd>
      </div>
      <div data-storage-cell="" className="space-y-0.5">
        <dt className={LABEL_CLASSES}>Engines</dt>
        <dd className={VALUE_CLASSES}>{formatBytes(scan.engines.bytes)}</dd>
      </div>
      <div data-storage-cell="" className="space-y-0.5">
        <dt className={LABEL_CLASSES}>Edit stacks</dt>
        <dd className={VALUE_CLASSES}>{formatBytes(scan.edits.bytes)}</dd>
      </div>
      <div data-storage-cell="" className="space-y-0.5">
        <dt className={LABEL_CLASSES}>Caches</dt>
        <dd className={VALUE_CLASSES}>{formatBytes(scan.caches.bytes)}</dd>
      </div>
      {isRemoteConfigured && (
        <div data-storage-cell="" className="space-y-0.5">
          <dt className={LABEL_CLASSES}>Cloud storage</dt>
          <dd className={VALUE_CLASSES}>{formatBytes(remote?.storedBytes ?? 0)}</dd>
        </div>
      )}
    </dl>
  )
}

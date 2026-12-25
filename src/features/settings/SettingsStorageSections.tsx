'use client'

import type { RefObject } from 'react'

import { REMOTE_MAX_GB } from '@/core/constants'
import { R2_DESCRIPTOR } from '@/core/providers/r2'
import { STORAGE_PROVIDERS } from '@/core/providers/registry'
import type { SecretStatus } from '@/core/types'
import type { RemoteStatus } from '@/lib/api/remote'
import { formatBytes } from '@/lib/format'

import { dropPendingKeys, hasPendingKeys } from './pending-key-edits'
import { R2Connect } from './R2Connect'
import { SecretSection } from './SecretSection'
import type { SettingsSection } from './settings-store'
import type { SettingsDraft } from './use-settings-draft'

const STORAGE_DESCRIPTION = 'optional: needed for video/audio refs on some models'

interface SettingsStorageSectionsProps {
  status: SecretStatus
  draft: SettingsDraft
  remote: RemoteStatus | undefined
  sectionRefs: Record<SettingsSection, RefObject<HTMLElement | null>>
}

function storedNote(remote: RemoteStatus | undefined): string | undefined {
  if (remote?.configured !== true) {
    return undefined
  }

  return `Stored ${formatBytes(remote.storedBytes)} of ${REMOTE_MAX_GB} GB`
}

/** R2 and other optional storage provider key sections. */
export function SettingsStorageSections(props: SettingsStorageSectionsProps) {
  const { status, draft, remote, sectionRefs } = props

  const {
    edits,
    results,
    testing,
    valid,
    onFieldChange: handleFieldChange,
    onTest: handleTest,
  } = draft

  const handleConnected = () => {
    dropPendingKeys(draft, R2_DESCRIPTOR.fields)
  }

  return (
    <>
      {STORAGE_PROVIDERS.map((descriptor) => {
        return (
          <SecretSection
            key={descriptor.id}
            sectionRef={sectionRefs[descriptor.id]}
            descriptor={descriptor}
            description={STORAGE_DESCRIPTION}
            connect={
              <R2Connect
                status={status}
                hasEdits={hasPendingKeys(edits, descriptor.fields)}
                onConnected={handleConnected}
              />
            }
            keys={status.keys}
            values={edits}
            onChange={handleFieldChange}
            ready={draft.ready[descriptor.id]}
            testing={testing === descriptor.id}
            result={results[descriptor.id]}
            note={storedNote(remote)}
            warning={
              !valid[descriptor.id] && (
                <p className="text-xxs text-danger">
                  {descriptor.id.toUpperCase()} needs all four fields
                </p>
              )
            }
            onTest={handleTest}
          />
        )
      })}
    </>
  )
}

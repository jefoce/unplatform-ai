'use client'

import { type ReactNode, type RefObject } from 'react'
import { isEmpty } from 'lodash-es'

import { OPENROUTER_DESCRIPTOR } from '@/core/providers/openrouter'
import { PROVIDERS } from '@/core/providers/registry'
import type { ProviderKindId } from '@/core/providers/types'
import type { CreditsInfo, SecretStatus } from '@/core/types'
import { useRemoteStatusData } from '@/lib/api/remote'
import { Button } from '@/ui/Button'

import { CustomEndpointSection } from './CustomEndpointSection'
import { EngineSection } from './EngineSection'
import { KeyLimitHint } from './KeyLimitHint'
import { KeysDeniedPanel } from './KeysDeniedPanel'
import { KeysStorageSection } from './KeysStorageSection'
import { MlxSection } from './MlxSection'
import { ModelSitesSection } from './ModelSitesSection'
import { OpenRouterConnect } from './OpenRouterConnect'
import { dropPendingKeys, hasPendingKeys } from './pending-key-edits'
import { SecretSection } from './SecretSection'
import type { SettingsSection } from './settings-store'
import { SettingsStorageSections } from './SettingsStorageSections'
import { StorageSection } from './StorageSection'
import type { SettingsDraft } from './use-settings-draft'

interface SettingsBodyProps {
  status: SecretStatus | undefined
  credits: CreditsInfo | undefined
  draft: SettingsDraft
  sectionRefs: Record<SettingsSection, RefObject<HTMLElement | null>>
  appSection: ReactNode
}

function sectionOfProvider(id: ProviderKindId): SettingsSection {
  if (id === 'unknown') {
    return 'openrouter'
  }

  return id
}

const PROVIDER_SECTIONS = PROVIDERS.map((descriptor) => {
  return { descriptor, section: sectionOfProvider(descriptor.id) }
})

/** Loading, error and key sections inside the settings modal. */
export function SettingsBody(props: SettingsBodyProps) {
  const { status, credits, draft, sectionRefs, appSection } = props
  const remote = useRemoteStatusData()

  const {
    edits,
    results,
    testing,
    retrying: isRetrying,
    ready,
    onFieldChange: handleFieldChange,
    onTest: handleTest,
  } = draft

  const handleConnected = () => {
    dropPendingKeys(draft, OPENROUTER_DESCRIPTOR.fields)
  }

  if (status?.denied === true) {
    return <KeysDeniedPanel status={status} isRetrying={isRetrying} onRetry={draft.onRetry} />
  }

  if (!isEmpty(status?.loadError)) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-control border border-danger/40 bg-danger/10 p-3">
        <p className="text-xs text-danger">{status?.loadError}</p>
        <Button size="sm" variant="outline" loading={isRetrying} onClick={draft.onRetry}>
          Retry
        </Button>
      </div>
    )
  }

  if (status?.loading === true) {
    return <p className="text-xs text-fg-2">Waiting for keychain access...</p>
  }

  if (!status) {
    return <p className="text-xs text-fg-2">Loading keys...</p>
  }

  return (
    <>
      {PROVIDER_SECTIONS.map((entry) => {
        return (
          <SecretSection
            key={entry.descriptor.id}
            sectionRef={sectionRefs[entry.section]}
            descriptor={entry.descriptor}
            connect={
              entry.descriptor.id === 'openrouter' && (
                <OpenRouterConnect
                  status={status}
                  credits={credits}
                  hasEdits={hasPendingKeys(edits, entry.descriptor.fields)}
                  onConnected={handleConnected}
                />
              )
            }
            keys={status.keys}
            values={edits}
            onChange={handleFieldChange}
            ready={ready[entry.section]}
            testing={testing === entry.section}
            result={results[entry.section]}
            hint={entry.descriptor.id === 'openrouter' && <KeyLimitHint credits={credits} />}
            onTest={handleTest}
          />
        )
      })}

      <CustomEndpointSection sectionRef={sectionRefs.custom} draft={draft.endpoints} />

      <SettingsStorageSections
        status={status}
        draft={draft}
        remote={remote}
        sectionRefs={sectionRefs}
      />

      <KeysStorageSection status={status} isRetrying={isRetrying} onRetry={draft.onRetry} />

      <StorageSection sectionRef={sectionRefs.storage} />

      <EngineSection sectionRef={sectionRefs.engine} draft={draft} />

      <MlxSection />

      <ModelSitesSection keys={status.keys} values={edits} onChange={handleFieldChange} />

      {appSection}
    </>
  )
}

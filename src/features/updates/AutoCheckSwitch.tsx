'use client'

import { isNil } from 'lodash-es'

import { useUpdateStore } from '@/lib/update-store'
import { Switch } from '@/ui/form/Switch'

/**
 * Automatic update check switch bound to the settings draft.
 */
export function AutoCheckSwitch() {
  const isAutoCheckOn = useUpdateStore((state) => {
    return state.autoCheckDraft ?? state.appInfo?.autoCheck ?? null
  })

  const setAutoCheckDraft = useUpdateStore((state) => {
    return state.setAutoCheckDraft
  })

  if (isNil(isAutoCheckOn)) {
    return null
  }

  return (
    <Switch
      checked={isAutoCheckOn}
      label="Check for updates automatically"
      onCheckedChange={setAutoCheckDraft}
    />
  )
}

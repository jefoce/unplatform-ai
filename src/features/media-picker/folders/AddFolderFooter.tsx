'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { BrowseResult } from '@/core/api/folders'
import type { Dict } from '@/core/utility-types'
import { SYSTEM_CAPABILITIES_KEY } from '@/lib/api/swr-keys'
import { fetchSystemCapabilities } from '@/lib/api/system'
import { Button } from '@/ui/Button'
import { Switch } from '@/ui/form/Switch'

const NATIVE_LABELS: Dict<string> = { darwin: 'Finder', win32: 'Explorer' }

const nativeLabel = (platform: string): string => {
  return NATIVE_LABELS[platform] ?? 'Files'
}

interface AddFolderFooterProps {
  data: BrowseResult | null
  isHidden: boolean
  isAdding: boolean
  isChoosing: boolean
  onAdd: () => void
  onChooseNative: () => void
  onClose: () => void
  onShowHidden: (isChecked: boolean) => void
}

/** Bottom controls for the add-folder dialog. */
export function AddFolderFooter(props: AddFolderFooterProps) {
  const { data, isHidden, isAdding, isChoosing } = props
  const { data: capabilities } = useSWR(SYSTEM_CAPABILITIES_KEY, fetchSystemCapabilities)

  return (
    <div className="mt-3 flex shrink-0 items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        {!isNil(capabilities) && capabilities.chooseFolder && (
          <Button
            size="footer"
            variant="outline"
            loading={isChoosing}
            onClick={props.onChooseNative}
          >
            {`Choose in ${nativeLabel(capabilities.platform)}`}
          </Button>
        )}
        <Switch
          id="show-hidden"
          checked={isHidden}
          onCheckedChange={props.onShowHidden}
          label="Show hidden"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button size="footer" variant="soft" onClick={props.onClose}>
          Cancel
        </Button>
        <Button
          size="footer"
          variant="primary"
          loading={isAdding}
          disabled={!data}
          onClick={props.onAdd}
        >
          Add this folder
        </Button>
      </div>
    </div>
  )
}

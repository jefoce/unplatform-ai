import { isNil } from 'lodash-es'
import { Undo2 } from 'lucide-react'

import type { MenuEntry } from './MoreMenuContent'

export function resetEntries(onResetOriginal: (() => void) | null | undefined): MenuEntry[] {
  if (isNil(onResetOriginal)) {
    return []
  }

  return [
    {
      key: 'reset-original',
      label: 'Reset to original',
      icon: <Undo2 size={14} aria-hidden />,
      onSelect: onResetOriginal,
    },
  ]
}

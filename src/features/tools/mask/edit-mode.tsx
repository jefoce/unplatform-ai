'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { useEditorDragStore } from '@/features/shared/editor-open-store'
import {
  clearMaskEditorRequest,
  useMaskEditorRequestStore,
} from '@/features/shared/mask-editor-request'

import { MaskEditorSession } from './mask-editor-session'
import { openUploadMaskEditor, useMaskEditorStore } from './mask-editor-store'

/**
 * Full mask editor opened from a record or an alpha version.
 */
export function MaskEditMode() {
  const request = useMaskEditorStore((state) => {
    return state.request
  })

  const sessionId = useMaskEditorStore((state) => {
    return state.sessionId
  })

  const pending = useMaskEditorRequestStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(pending)) {
      return
    }

    openUploadMaskEditor(pending)
    clearMaskEditorRequest()
  }, [pending])

  useEffect(() => {
    const setEditorOpen = useEditorDragStore.getState().setEditorOpen

    setEditorOpen(!isNil(request))

    return () => {
      setEditorOpen(false)
    }
  }, [request])

  return <MaskEditorSession key={sessionId} request={request} />
}

'use client'

import dynamic from 'next/dynamic'
import { isNil } from 'lodash-es'

import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { Modal } from '@/ui/Modal'

// three.js loads only after the first open.
const SceneSession = dynamic(
  async () => {
    const { SceneSession: Session } = await import('./SceneSession')

    return Session
  },
  { ssr: false },
)

// The same window as the mask editor.
const MODAL_CLASSES =
  'flex h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 flex-col overflow-hidden glass p-3 linux:bg-page-2'

/** Hosts the scene builder. Closed, it renders nothing. */
export function SceneBuilderModal() {
  const request = useSceneBuilderStore((state) => {
    return state.request
  })

  const close = useSceneBuilderStore((state) => {
    return state.close
  })

  const handleCancel = async (): Promise<void> => {
    const { leaveScene } = await import('./leave-scene')

    if (await leaveScene()) {
      close()
    }
  }

  const handleOpenChange = (isOpen: boolean): void => {
    if (!isOpen) {
      void handleCancel()
    }
  }

  const handleCancelClick = (): void => {
    void handleCancel()
  }

  return (
    <Modal
      open={!isNil(request)}
      onOpenChange={handleOpenChange}
      label="3D scene"
      className={MODAL_CLASSES}
    >
      {!isNil(request) && (
        <SceneSession request={request} onClose={close} onCancel={handleCancelClick} />
      )}
    </Modal>
  )
}

'use client'

import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'

import { useMaskModelAvailability } from '@/features/generator/model/use-mask-availability'
import { GeneratorPanel } from '@/features/generator/panel/GeneratorPanel'
import { HistorySection } from '@/features/history/list/HistorySection'
import { ImagePromptBar } from '@/features/image-generator/ImagePromptBar'
import { ingestDroppedPaths, routeFiles } from '@/features/media-input/route-files'
import { useWindowFileInput } from '@/features/media-input/use-window-file-input'
import { WindowDropOverlay } from '@/features/media-input/WindowDropOverlay'
import { MediaPicker } from '@/features/media-picker/picker/MediaPicker'
import { MediaPreviewModal } from '@/features/preview/MediaPreviewModal'
import type { PreviewItem } from '@/features/preview/preview-store'
import { SceneBuilderModal } from '@/features/scene/SceneBuilderModal'
import { KeychainAccessModal } from '@/features/settings/KeychainAccessModal'
import { RestoreKeysModal } from '@/features/settings/RestoreKeysModal'
import { SettingsModal } from '@/features/settings/SettingsModal'
import { EndpointsStatusProvider } from '@/features/shared/EndpointsStatusProvider'
import { ServerReconnect } from '@/features/shared/ServerReconnect'
import { currentWorkspaceTab, useWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { GradeEditMode } from '@/features/tools/grade/GradeEditMode'
import { MaskEditMode } from '@/features/tools/mask/MaskEditMode'
import { hasActiveToolRun } from '@/features/tools/tool-run-status'
import { AppSection } from '@/features/updates/AppSection'
import { UpdateToast } from '@/features/updates/UpdateToast'
import { useUpdateCheck } from '@/features/updates/use-update-check'
import { WebsiteIntroToast } from '@/features/updates/WebsiteIntroToast'
import { ViewerUseButton } from '@/features/viewers/ViewerUseButton'
import { ImageWorkspace } from '@/features/workspace/ImageWorkspace'
import { SceneWorkspace } from '@/features/workspace/SceneWorkspace'
import { useImageWorkspaceItems } from '@/features/workspace/use-image-workspace-items'
import { SWR_DEFAULTS } from '@/lib/swr-config'
import { useGlassLevel } from '@/lib/use-glass-level'
import { useGlassProbe } from '@/lib/use-glass-probe'
import { usePointerBlur } from '@/lib/use-pointer-blur'

import { EditorTab } from './EditorTab'
import { JobWatcher } from './JobWatcher'
import { IMAGE_LAYOUT, VIDEO_LAYOUT } from './layout'

/** Use button for the current preview item. */
function renderPreviewToolbar(item: PreviewItem): ReactNode {
  return <ViewerUseButton target={{ kind: 'upload', upload: item }} />
}

async function addFiles(files: File[]): Promise<void> {
  const { addFilesToTimeline } = await import('@/features/editor/add-files')

  await addFilesToTimeline(files)
}

async function addPaths(paths: string[]): Promise<void> {
  const { addPathsToTimeline } = await import('@/features/editor/add-files')

  await addPathsToTimeline(paths)
}

function handleWindowFiles(files: File[]): void {
  if (currentWorkspaceTab() === 'timeline') {
    void addFiles(files)

    return
  }

  void routeFiles(files)
}

function handleWindowPaths(paths: string[]): void {
  if (currentWorkspaceTab() === 'timeline') {
    void addPaths(paths)

    return
  }

  void ingestDroppedPaths(paths)
}

/** Studio shell: video generator and history, or the image workspace. */
export function Studio() {
  const tab = useWorkspaceTab()
  const imageWorkspace = useImageWorkspaceItems()

  usePointerBlur()
  useMaskModelAvailability()
  useGlassLevel()
  useGlassProbe({ hasActiveToolRun })
  useUpdateCheck()

  const { isDragging, hint } = useWindowFileInput({
    onFiles: handleWindowFiles,
    onPaths: handleWindowPaths,
    workspace: tab,
  })

  const isImage = tab === 'image'
  const isVideo = tab === 'video'

  return (
    <SWRConfig value={SWR_DEFAULTS}>
      <EndpointsStatusProvider>
        <JobWatcher imageRecords={imageWorkspace.records}>
          <main
            className={VIDEO_LAYOUT}
            hidden={!isVideo}
            inert={!isVideo}
            data-landmark="studio-main"
          >
            <aside className="flex max-h-full w-80 shrink-0 flex-col self-start overflow-hidden rounded-panel border border-line bg-page-2 [--inset:0.5rem] [--r-outer:var(--radius-panel)] max-compact:max-h-[min(720px,90vh)] max-compact:w-full">
              <GeneratorPanel />
            </aside>
            <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-panel border border-line-strong bg-page">
              <HistorySection />
            </section>
          </main>
          <main
            className={IMAGE_LAYOUT}
            hidden={!isImage}
            inert={!isImage}
            data-landmark="studio-main"
          >
            <ImageWorkspace
              {...imageWorkspace}
              promptBar={<ImagePromptBar activeCount={imageWorkspace.cloudActiveCount} />}
            />
          </main>
          {tab === '3d' && (
            <main className={IMAGE_LAYOUT} data-landmark="studio-main">
              <SceneWorkspace />
            </main>
          )}
          {tab === 'timeline' && <EditorTab />}
          <WindowDropOverlay isDragging={isDragging} hint={hint} />
          <MediaPicker />
          <MediaPreviewModal toolbar={renderPreviewToolbar} />
          <MaskEditMode />
          <GradeEditMode />
          <SceneBuilderModal />
          <SettingsModal appSection={<AppSection />} />
          <KeychainAccessModal />
          <RestoreKeysModal />
          <UpdateToast />
          <WebsiteIntroToast />
          <ServerReconnect />
        </JobWatcher>
      </EndpointsStatusProvider>
    </SWRConfig>
  )
}

import { isNil } from 'lodash-es'
import {
  Ban,
  Clapperboard,
  Copy,
  Download,
  FolderOpen,
  Frame,
  Hash,
  Layers2,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react'

import { type ClipboardKind, clipboardMenuItem } from '@/core/clipboard'
import type { ToolAvailability } from '@/core/edits/tool-availability'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { PanelKind } from '@/features/tools/panel-kind'
import { ALL_ENABLED_TOOLS, toolIcon } from '@/features/tools/tool-menu-items'
import { clipboardSupport } from '@/lib/platform/clipboard-support'

import { editVideoEntries, resetEntries } from './menu-edit-entries'
import type { MenuEntry, MenuRow } from './MoreMenuContent'
import { toolMenuRows } from './tool-entries'

export interface MenuActions {
  onRegenerate: () => void
  onReveal: () => void
  onDownload: () => void
  onReuse: () => void
  onRemove: () => void
  onCaptureLast: () => void
  onCaptureFirst: () => void
  onCopy: () => void
  onCopyPrompt: () => void
  onCopySeed: () => void
  onExportVersions: () => void
  onTool: (tool: PanelKind) => void
  onTimeline: () => void
}

/** How an active run ends. */
export interface MenuStop {
  isLocal: boolean
  onStop: () => void
}

interface MenuEntriesParams {
  isVideo: boolean
  isImage: boolean
  isCompleted: boolean
  versionCount: number
  revealLabel: string
  actions: MenuActions
  stop: MenuStop | null
  availability?: ToolAvailability
  onResetOriginal?: (() => void) | null

  /**
   * Null when no model edits videos.
   */
  onEditVideo?: (() => void) | null
}

function clipboardEntries(actions: MenuActions): MenuEntry[] {
  return [
    {
      key: 'copy-prompt',
      label: 'Copy prompt',
      icon: <Copy size={14} aria-hidden />,
      onSelect: actions.onCopyPrompt,
    },
    {
      key: 'copy-seed',
      label: 'Copy seed',
      icon: <Hash size={14} aria-hidden />,
      onSelect: actions.onCopySeed,
    },
  ]
}

function downloadEntries(isVideo: boolean, actions: MenuActions): MenuEntry[] {
  if (isVideo) {
    return []
  }

  return [
    {
      key: 'download',
      label: 'Download',
      icon: <Download size={14} aria-hidden />,
      onSelect: actions.onDownload,
    },
  ]
}

interface CopyEntriesParams {
  isVideo: boolean
  isCompleted: boolean
  actions: MenuActions
}

function copyEntries(params: CopyEntriesParams): MenuEntry[] {
  const { isVideo, isCompleted, actions } = params
  const kind: ClipboardKind = isVideo ? 'video' : 'image'

  const entry = clipboardMenuItem({
    kind,
    isCompleted,
    support: clipboardSupport(),
  })

  if (isNil(entry)) {
    return []
  }

  return [
    {
      key: 'copy',
      label: entry.label,
      icon: <Copy size={14} aria-hidden />,
      shortcut: entry.shortcut,
      onSelect: actions.onCopy,
    },
  ]
}

function exportVersionEntries(versionCount: number, actions: MenuActions): MenuEntry[] {
  if (versionCount < 2) {
    return []
  }

  return [
    {
      key: 'export-versions',
      label: 'Export all versions',
      icon: <Layers2 size={14} aria-hidden />,
      onSelect: actions.onExportVersions,
    },
  ]
}

function stopEntries(stop: MenuStop): MenuEntry[] {
  if (stop.isLocal) {
    return [
      {
        key: 'stop',
        label: 'Cancel',
        icon: <Ban size={14} aria-hidden />,
        onSelect: stop.onStop,
      },
    ]
  }

  return [
    {
      key: 'stop',
      label: 'Stop in ComfyUI',
      icon: <Square size={14} aria-hidden />,
      onSelect: stop.onStop,
    },
  ]
}

interface ToolEntriesParams {
  availability: ToolAvailability
  actions: MenuActions
  isVideo: boolean
}

function toolEntries(params: ToolEntriesParams): MenuEntry[] {
  const { availability, actions, isVideo } = params
  const entries: MenuRow[] = toolMenuRows({ availability, onTool: actions.onTool, isVideo })

  return [
    {
      key: 'tools',
      label: 'Tools',
      icon: <Paintbrush size={14} aria-hidden />,
      entries,
    },
    {
      key: 'grade',
      label: TOOL_CATALOG.grade.label,
      icon: toolIcon('grade', 14),
      onSelect: actions.onTool.bind(null, 'grade'),
    },
  ]
}

/**
 * Regenerate, reveal, reuse and delete, plus the video frame and clipboard rows.
 */
export function menuEntries(params: MenuEntriesParams): MenuEntry[] {
  const { isVideo, isCompleted, versionCount, revealLabel, actions, stop, availability } = params

  if (!isNil(stop)) {
    return stopEntries(stop)
  }

  const { onResetOriginal, onEditVideo } = params
  const entries: MenuEntry[] = []

  if (isCompleted) {
    entries.push({
      key: 'regenerate',
      label: 'Regenerate',
      icon: <RefreshCw size={14} aria-hidden />,
      onSelect: actions.onRegenerate,
    })

    entries.push({
      key: 'reveal',
      label: revealLabel,
      icon: <FolderOpen size={14} aria-hidden />,
      onSelect: actions.onReveal,
    })

    entries.push(...downloadEntries(isVideo, actions))
    entries.push(...copyEntries({ isVideo, isCompleted, actions }))
    entries.push(...exportVersionEntries(versionCount, actions))

    entries.push({
      key: 'timeline',
      label: 'Add to Timeline',
      icon: <Clapperboard size={14} aria-hidden />,
      onSelect: actions.onTimeline,
    })

    entries.push(
      ...toolEntries({ availability: availability ?? ALL_ENABLED_TOOLS, actions, isVideo }),
    )

    entries.push(...editVideoEntries(onEditVideo))
    entries.push(...resetEntries(onResetOriginal))
  }

  entries.push({
    key: 'reuse',
    label: 'Reuse prompt',
    icon: <RotateCcw size={14} aria-hidden />,
    onSelect: actions.onReuse,
  })

  if (isCompleted && isVideo) {
    entries.push({ key: 'frames-separator', separator: true })

    entries.push({
      key: 'capture-last',
      label: 'Use last frame as start frame',
      icon: <Frame size={14} aria-hidden />,
      onSelect: actions.onCaptureLast,
    })

    entries.push({
      key: 'capture-first',
      label: 'Use first frame as start frame',
      icon: <Frame size={14} aria-hidden />,
      onSelect: actions.onCaptureFirst,
    })

    entries.push({ key: 'copy-separator', separator: true })

    entries.push(...clipboardEntries(actions))
  }

  if (isCompleted || isVideo) {
    entries.push({ key: 'delete-separator', separator: true })
  }

  if (isCompleted || isVideo) {
    entries.push({
      key: 'delete',
      label: 'Delete',
      icon: <Trash2 size={14} aria-hidden />,
      isDestructive: true,
      onSelect: actions.onRemove,
    })
  }

  return entries
}

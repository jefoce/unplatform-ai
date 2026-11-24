import { isNil } from 'lodash-es'
import {
  Copy,
  Download,
  Film,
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

import type { ToolAvailability, ToolKind } from '@/core/edits/tool-availability'
import { toolMenuItems } from '@/features/tools/tool-menu-items'

import type { MenuEntry, MenuRow } from './MoreMenuContent'

export interface MenuActions {
  onRegenerate: () => void
  onReveal: () => void
  onDownload: () => void
  onReuse: () => void
  onRemove: () => void
  onCaptureLast: () => void
  onCaptureFirst: () => void
  onAddReference: () => void
  onCopyPrompt: () => void
  onCopySeed: () => void
  onExportVersions: () => void
  onTool: (tool: ToolKind) => void
}

interface MenuEntriesParams {
  isVideo: boolean
  isImage: boolean
  isCompleted: boolean
  hasFullVideoRefs: boolean
  versionCount: number
  revealLabel: string
  actions: MenuActions
  availability: ToolAvailability
  stop: (() => void) | null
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

function stopEntries(stop: () => void): MenuEntry[] {
  return [
    {
      key: 'stop',
      label: 'Stop in ComfyUI',
      icon: <Square size={14} aria-hidden />,
      onSelect: stop,
    },
  ]
}

interface ToolEntriesParams {
  isImage: boolean
  isVideo: boolean
  actions: MenuActions
  availability: ToolAvailability
}

function toolEntries(params: ToolEntriesParams): MenuEntry[] {
  const { isImage, isVideo, actions, availability } = params

  if (!isImage && !isVideo) {
    return []
  }

  const entries: MenuRow[] = toolMenuItems({ isVideo }).map((item) => {
    const handleSelect = () => {
      actions.onTool(item.kind)
    }

    return {
      key: item.kind,
      label: item.label,
      icon: item.icon,
      isDisabled: !availability[item.kind].enabled,
      onSelect: handleSelect,
    }
  })

  return [
    {
      key: 'tools',
      label: 'Tools',
      icon: <Paintbrush size={14} aria-hidden />,
      entries,
    },
  ]
}

/**
 * Regenerate, reveal, reuse and delete, plus the video frame and clipboard rows.
 */
export function menuEntries(params: MenuEntriesParams): MenuEntry[] {
  const {
    isVideo,
    isImage,
    isCompleted,
    hasFullVideoRefs,
    versionCount,
    revealLabel,
    actions,
    availability,
    stop,
  } = params

  if (!isNil(stop)) {
    return stopEntries(stop)
  }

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
    entries.push(...exportVersionEntries(versionCount, actions))

    entries.push(...toolEntries({ isImage, isVideo, actions, availability }))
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

    entries.push({
      key: 'add-reference',
      label: 'Add video as reference',
      icon: <Film size={14} aria-hidden />,
      isDisabled: hasFullVideoRefs,
      onSelect: actions.onAddReference,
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

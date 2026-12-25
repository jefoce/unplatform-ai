'use client'

import { Trash2 } from 'lucide-react'

import type { EditorProjectSummary } from '@/core/editor/api'
import { deleteEditorProject } from '@/lib/api/editor'
import { formatAgo } from '@/lib/format'
import { toastError } from '@/lib/notify'
import { useNow } from '@/lib/use-now'
import { confirmAction } from '@/ui/confirm'
import { IconButton } from '@/ui/IconButton'

interface ProjectRowProps {
  project: EditorProjectSummary
  onOpen: (id: string) => void
  onDeleted: () => void
}

export function ProjectRow(props: ProjectRowProps) {
  const { project } = props
  const now = useNow(true)

  const handleOpen = () => {
    props.onOpen(project.id)
  }

  const remove = async (): Promise<void> => {
    const isConfirmed = await confirmAction({
      title: `Delete ${project.name}?`,
      message: 'The media files stay.',
      cancelLabel: 'Keep',
      tone: 'danger',
      confirmLabel: 'Delete',
    })

    if (isConfirmed) {
      await deleteEditorProject(project.id)
      props.onDeleted()
    }
  }

  const handleDelete = () => {
    remove().catch(toastError)
  }

  return (
    <div className="flex items-center rounded-control hover:bg-hover">
      <button
        type="button"
        onClick={handleOpen}
        className="flex min-w-0 flex-1 flex-col px-2 py-1.5 text-left"
      >
        <span className="truncate text-sm text-fg">{project.name}</span>
        <span className="text-xxs text-fg-3">
          {`${project.clipCount} clips · ${formatAgo(project.updatedAt, now)}`}
        </span>
      </button>
      <IconButton size="sm" label={`Delete ${project.name}`} onClick={handleDelete}>
        <Trash2 size={14} aria-hidden />
      </IconButton>
    </div>
  )
}

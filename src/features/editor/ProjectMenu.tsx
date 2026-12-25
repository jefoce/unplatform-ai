'use client'

import { type ChangeEvent, useState } from 'react'
import { ChevronDown, FolderOpen, Plus } from 'lucide-react'
import useSWR from 'swr'

import type { EditorProject } from '@/core/editor/types'
import { EDITOR_PROJECTS_KEY, fetchEditorProjects } from '@/lib/api/editor'
import { Button } from '@/ui/Button'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { useEditorStore } from './editor-store'
import { createProject, openProject } from './open-project'
import { ProjectRow } from './ProjectRow'

interface ProjectMenuProps {
  project: EditorProject
}

/** Project name, the other projects and a new one. */
export function ProjectMenu(props: ProjectMenuProps) {
  const { project } = props
  const [isOpen, setIsOpen] = useState(false)
  const { drag, commit } = useEditorStore.getState()

  const key = isOpen ? EDITOR_PROJECTS_KEY : null
  const { data: projects = [], mutate } = useSWR(key, fetchEditorProjects)

  const handleName = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value.slice(0, 200)
    const name = text === '' ? 'Untitled' : text

    drag((current) => {
      return { ...current, name }
    })
  }

  const handleNew = () => {
    void createProject()
    setIsOpen(false)
  }

  const handleOpen = (id: string) => {
    void openProject(id)
    setIsOpen(false)
  }

  const handleDeleted = () => {
    void mutate()
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Chip
          data-project-menu
          size="sm"
          className="h-8 max-w-60 rounded-control px-2.5 text-fg-2 hover:text-fg"
        >
          <FolderOpen size={13} className="shrink-0" aria-hidden />
          <span className="truncate">{project.name}</span>
          <ChevronDown size={12} className="shrink-0" aria-hidden />
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="center" className="flex w-72 flex-col gap-3 p-3">
        <input
          aria-label="Project name"
          value={project.name}
          onChange={handleName}
          onBlur={commit}
          className="h-9 w-full rounded-control glass-control px-3 text-sm text-fg outline-none"
        />
        <div className="flex max-h-60 flex-col overflow-y-auto">
          {projects
            .filter((entry) => {
              return entry.id !== project.id
            })
            .map((entry) => {
              return (
                <ProjectRow
                  key={entry.id}
                  project={entry}
                  onOpen={handleOpen}
                  onDeleted={handleDeleted}
                />
              )
            })}
        </div>
        <Button onClick={handleNew}>
          <Plus size={14} aria-hidden />
          New project
        </Button>
      </PopoverContent>
    </Popover>
  )
}

'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

import { createProject, openFirstProject, useOpening } from './open-project'

function handleRetry(): void {
  void openFirstProject()
}

function handleNew(): void {
  void createProject()
}

/** Shown until a project is open. When none opens, there is still a way on. */
export function OpeningScreen() {
  const problem = useOpening((state) => {
    return state.problem
  })

  if (isNil(problem)) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  return (
    <div
      data-opening-failed
      className="flex flex-1 flex-col items-center justify-center gap-3 text-center"
    >
      <p className="text-sm text-fg">Could not open the project</p>
      <p className="max-w-80 text-xs text-fg-3">{problem}</p>
      <div className="flex gap-2">
        <Button onClick={handleNew}>New project</Button>
        <Button variant="primary" onClick={handleRetry}>
          Try again
        </Button>
      </div>
    </div>
  )
}

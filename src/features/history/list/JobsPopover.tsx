'use client'

import { isEmpty } from 'lodash-es'
import { Inbox } from 'lucide-react'

import {
  JOB_CATEGORIES,
  JOB_GROUPS,
  type JobCategory,
  type JobEntry,
  type JobGroup,
} from './job-types'
import { JobRow } from './JobRow'

const CATEGORY_LABELS = {
  video: 'Video',
  image: 'Image',
  tools: 'Tools',
  downloads: 'Downloads',
} satisfies Record<JobCategory, string>

const GROUP_LABELS = {
  running: 'Running',
  waiting: 'Waiting',
} satisfies Record<JobGroup, string>

interface JobsPopoverProps {
  entries: JobEntry[]
  onOpen: (entry: JobEntry) => void
  onCancel: (entry: JobEntry) => void
  onRetry: (entry: JobEntry) => void
}

/**
 * Jobs panel grouped by category, then by running and waiting.
 */
export function JobsPopover(props: JobsPopoverProps) {
  const { entries } = props

  if (isEmpty(entries)) {
    return (
      <div
        data-jobs-popover=""
        data-jobs-empty=""
        className="flex w-full flex-col items-center justify-center gap-2 py-6 text-center"
      >
        <Inbox size={20} className="text-fg-3" aria-hidden />
        <p className="text-sm text-fg-2">Nothing running</p>
      </div>
    )
  }

  return (
    <div data-jobs-popover="" className="max-h-[70vh] w-full space-y-3 overflow-y-auto">
      {JOB_CATEGORIES.map((category) => {
        const categoryEntries = entries.filter((entry) => {
          return entry.category === category
        })

        if (isEmpty(categoryEntries)) {
          return null
        }

        return (
          <section key={category} data-jobs-category={category} className="space-y-2">
            <h3 className="px-1 text-xxs font-semibold tracking-wide text-fg-3 uppercase">
              {CATEGORY_LABELS[category]}
            </h3>

            {JOB_GROUPS.map((group) => {
              const groupEntries = categoryEntries.filter((entry) => {
                return entry.group === group
              })

              if (isEmpty(groupEntries)) {
                return null
              }

              return (
                <div key={group} data-jobs-group={group} className="space-y-0.5">
                  <h4 className="px-1 text-xxs text-fg-3">{GROUP_LABELS[group]}</h4>
                  <ul className="space-y-0.5">
                    {groupEntries.map((entry) => {
                      return (
                        <JobRow
                          key={entry.id}
                          entry={entry}
                          onOpen={props.onOpen}
                          onCancel={props.onCancel}
                          onRetry={props.onRetry}
                        />
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

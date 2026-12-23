'use client'

import { isEmpty, isNil } from 'lodash-es'
import { ScrollText } from 'lucide-react'
import type { ReactNode } from 'react'

import type { MlxTerms } from '@/core/mlx/repo-terms'

import { MlxTermsActions } from './MlxTermsActions'
import { MlxTermsQuestion } from './MlxTermsQuestion'
import { MlxTermsText } from './MlxTermsText'
import type { MlxTermsDraft } from './use-mlx-terms'

const SHARED_TEXT = 'If you agree, Hugging Face shares your username and email with the author.'

function lineOf(terms: MlxTerms): string {
  if (terms.state === 'pending') {
    return 'Your request was sent. The author has to approve it before you can download.'
  }

  if (terms.state === 'rejected') {
    return 'The author did not give you access.'
  }

  if (terms.state === 'reconnect') {
    return `Connect Hugging Face again first. Your sign-in does not let the app ask for access yet. ${SHARED_TEXT}`
  }

  if (terms.isOnPage) {
    return 'The author asks for details the app cannot send. Open the page, agree there, then come back.'
  }

  if (terms.state === 'sign-in') {
    return `Connect your Hugging Face account to agree. ${SHARED_TEXT}`
  }

  if (!isEmpty(terms.fields)) {
    return `${SHARED_TEXT} Your answers go to them too.`
  }

  return SHARED_TEXT
}

interface MlxTermsBoxProps {
  terms: MlxTermsDraft

  /** The button that agrees, when the box has its own. A window has it at the bottom. */
  children?: ReactNode
}

/** What the author asks for before a download. Nothing is agreed to until the main button. */
export function MlxTermsBox(props: MlxTermsBoxProps) {
  const { terms } = props
  const { data } = terms

  if (!terms.isNeeded) {
    return null
  }

  if (isNil(data)) {
    const isFailed = !isNil(terms.error)
    const line = isFailed ? 'Could not read the terms.' : 'Reading the terms of the author'

    return <p className="text-xxs text-fg-2">{line}</p>
  }

  return (
    <section
      data-mlx-terms={data.state}
      aria-label="Terms of the author"
      className="space-y-3 rounded-card glass-control px-4 py-3"
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold text-fg">
        <ScrollText size={14} aria-hidden />
        The author asks you to agree first
      </p>
      <div className="max-h-40 space-y-2 overflow-y-auto">
        {data.text.map((paragraph) => {
          return <MlxTermsText key={paragraph} paragraph={paragraph} />
        })}
      </div>
      <p className="text-xxs text-fg">{lineOf(data)}</p>
      {terms.canAgree &&
        data.fields.map((field) => {
          return (
            <MlxTermsQuestion
              key={field.name}
              field={field}
              value={terms.answers[field.name]}
              onChange={terms.setAnswer}
            />
          )
        })}
      <MlxTermsActions data={data} terms={terms}>
        {props.children}
      </MlxTermsActions>
    </section>
  )
}

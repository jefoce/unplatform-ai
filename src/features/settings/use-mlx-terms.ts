'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import { answerOf, type MlxTerms, type TermsAnswers, type TermsState } from '@/core/mlx/repo-terms'
import { MODEL_SITE_SIGN_IN } from '@/core/model-sites'
import { acceptMlxTerms, fetchMlxTerms } from '@/lib/api/mlx'
import { MLX_TERMS_KEY } from '@/lib/api/swr-keys'

import { useModelSites } from './use-model-sites'

const REFUSED_TEXT = {
  granted: '',
  'sign-in': `Connect ${MODEL_SITE_SIGN_IN.huggingface.name} first.`,
  reconnect: 'Connect Hugging Face again, then agree. Your sign-in does not let the app ask yet.',
  open: 'Hugging Face did not confirm the access. Open the page and agree there.',
  pending: 'Your request was sent. The author has to approve it before you can download.',
  rejected: 'The author did not give you access.',
} satisfies Record<TermsState, string>

interface CheckedRepo {
  repoId: string
  isGated: boolean
}

export function gatedRepoOf(check: CheckedRepo | null): string | null {
  if (check?.isGated !== true) {
    return null
  }

  return check.repoId
}

const NO_ANSWERS: TermsAnswers = {}

/** The terms are settled a moment before the download starts, so the button says what goes on. */
export function addLabel(label: string, isAdding: boolean): string {
  if (isAdding) {
    return 'Starting the download'
  }

  return label
}

interface RepoAnswers {
  repoId: string | null
  values: TermsAnswers
}

function canAsk(terms: MlxTerms | undefined): boolean {
  return terms?.state === 'open' && !terms.isOnPage
}

/** Nothing to agree to, or everything the author asks for is filled in. */
function isReadyFor(terms: MlxTerms | undefined, answers: TermsAnswers): boolean {
  if (isNil(terms) || terms.state === 'granted') {
    return terms?.state === 'granted'
  }

  if (!canAsk(terms)) {
    return false
  }

  return terms.fields.every((field) => {
    return !isNil(answerOf(field, answers))
  })
}

/** Terms of the chosen repo. Without a repo behind terms there is nothing to agree to. */
export function useMlxTerms(repoId: string | null) {
  const [given, setGiven] = useState<RepoAnswers>({ repoId: null, values: {} })
  const sites = useModelSites()
  const site = sites.statusOf('huggingface')

  const { data, error, isValidating, mutate } = useSWR<MlxTerms, unknown>(
    // A new sign-in changes the answer, so it is part of the key.
    () => {
      if (isNil(repoId)) {
        return null
      }

      return [MLX_TERMS_KEY, repoId, site?.isConnected, site?.isWaiting]
    },
    () => {
      return fetchMlxTerms(repoId ?? '')
    },
    { revalidateOnFocus: true },
  )

  // Answers for one author never go to another.
  const isSameRepo = given.repoId === repoId
  const answers = isSameRepo ? given.values : NO_ANSWERS
  const canAgree = canAsk(data)
  const confirmLabel = canAgree ? 'Agree and download' : 'Download'

  const setAnswer = (name: string, value: string | boolean): void => {
    setGiven({ repoId, values: { ...answers, [name]: value } })
  }

  /** Runs only from the button that says so. */
  const agree = async (): Promise<void> => {
    if (isNil(data) || !canAgree) {
      return
    }

    const next = await acceptMlxTerms({
      repoId: data.repoId,
      hasAgreed: true,
      answers: Object.fromEntries(
        data.fields.map((field) => {
          return [field.name, answers[field.name] ?? '']
        }),
      ),
    })

    await mutate(next, { revalidate: false })

    if (next.state !== 'granted') {
      throw new Error(REFUSED_TEXT[next.state])
    }
  }

  const recheck = (): void => {
    void mutate()
  }

  return {
    isNeeded: !isNil(repoId) && data?.state !== 'granted',
    isReady: isNil(repoId) || isReadyFor(data, answers),
    canAgree,
    confirmLabel,
    data: data ?? null,
    error,
    isChecking: isValidating,
    answers,
    sites,
    setAnswer,
    agree,
    recheck,
  }
}

export type MlxTermsDraft = ReturnType<typeof useMlxTerms>

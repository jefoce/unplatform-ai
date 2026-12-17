'use client'

import { useEffect } from 'react'

import { Button } from '@/ui/Button'

interface ErrorReport extends Error {
  digest?: string
}

interface ErrorPageProps {
  error: ErrorReport
  reset: () => void
}

/**
 * Error boundary for the app page.
 * Keeps the window readable when a render throws.
 */
export default function ErrorPage(props: ErrorPageProps) {
  const { error, reset } = props

  useEffect(() => {
    console.error('[unplatform-ai] render error', error)

    void fetch('/api/client-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: error.message,
        stack: error.stack,
        url: window.location.href,
      }),
      keepalive: true,
    }).catch((cause: unknown) => {
      console.error('[unplatform-ai] client error report failed', cause)
    })
  }, [error])

  return (
    <main
      role="alert"
      data-error-report
      className="flex h-dvh flex-col items-center justify-center gap-3 bg-page px-6 text-center"
    >
      <h1 className="text-lg font-semibold text-fg">Something went wrong</h1>
      <p data-error-message className="max-w-md text-sm text-fg-2">
        {error.message}
      </p>
      <Button variant="secondary" onClick={reset}>
        Try again
      </Button>
    </main>
  )
}

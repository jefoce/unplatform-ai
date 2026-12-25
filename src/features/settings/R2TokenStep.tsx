'use client'

import { isEmpty } from 'lodash-es'
import type { ChangeEvent } from 'react'

import { R2_TOKEN_URL } from '@/core/api/connections'
import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { PasswordInput } from '@/ui/form/PasswordInput'

import { R2AccountButton } from './R2AccountButton'
import { openCloudflare, type R2Connection } from './use-r2-connect'

interface R2TokenStepProps {
  connection: R2Connection
}

function handleOpen(): void {
  void openCloudflare(R2_TOKEN_URL)
}

/** The token field, then the account to use or the page that turns R2 on. */
export function R2TokenStep(props: R2TokenStepProps) {
  const { connection } = props
  const { token, result, error, isRunning } = connection
  const buttonLabel = result?.status === 'turned-off' ? 'Try again' : 'Set up'

  const handleTokenChange = (event: ChangeEvent<HTMLInputElement>) => {
    connection.changeToken(event.target.value)
  }

  const handleSetup = () => {
    void connection.setup(null)
  }

  const handleTurnOn = () => {
    if (result?.status === 'turned-off') {
      void openCloudflare(result.url)
    }
  }

  return (
    <div className="space-y-3 rounded-control border border-line p-3">
      <div className="space-y-1 text-xs text-fg-2">
        <p>
          1. Open the Cloudflare form. It suggests access to R2 in all your accounts. To limit it,
          pick one account under Account Resources.
        </p>
        <p>
          2. Press Continue to summary, then Create Token, and copy it. Leave the end date empty:
          when a token ends, video and sound references stop working.
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={handleOpen}>
        Open Cloudflare
      </Button>
      <Field label="Cloudflare token" error={error}>
        <PasswordInput value={token} placeholder="Paste it here" onChange={handleTokenChange} />
      </Field>
      {result?.status === 'choose-account' && (
        <div className="space-y-2">
          <p className="text-xs text-fg">Which account should hold the files?</p>
          <div className="flex flex-wrap gap-2">
            {result.accounts.map((account) => {
              return (
                <R2AccountButton
                  key={account.id}
                  account={account}
                  isDisabled={isRunning}
                  onSelect={connection.setup}
                />
              )
            })}
          </div>
        </div>
      )}
      {result?.status === 'turned-off' && (
        <p className="text-xs text-warn">
          R2 is not turned on yet. Cloudflare asks for a card, and normal use of this app stays
          free.{' '}
          <button type="button" className="underline hover:text-fg" onClick={handleTurnOn}>
            Turn on R2
          </button>
        </p>
      )}
      <Button
        size="sm"
        variant="soft"
        disabled={isEmpty(token)}
        loading={isRunning}
        onClick={handleSetup}
      >
        {buttonLabel}
      </Button>
      <p className="text-xxs text-fg-2">
        The app uses the token once and does not save it. The keys it makes from it reach every R2
        bucket the token reaches, in every account it covers.
      </p>
    </div>
  )
}

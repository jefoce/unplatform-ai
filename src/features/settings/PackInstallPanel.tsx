'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { PACK_COMMAND, PACK_VERSION, type PackInstallResult } from '@/core/api/pack-install'
import { installPack } from '@/lib/api/endpoints'
import { copyText } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

interface PackInstallPanelProps {
  baseUrl: string
  onInstalled: () => void
}

function handleCopyCommand() {
  void copyText(PACK_COMMAND, 'Command copied')
}

/** Shown when ComfyUI answers without our pack. Installs it, or shows the command to run there. */
export function PackInstallPanel(props: PackInstallPanelProps) {
  const { baseUrl } = props
  const [result, setResult] = useState<PackInstallResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const installing = useAsyncAction(async () => {
    setError(null)
    setResult(null)

    try {
      const next = await installPack({ baseUrl })

      setResult(next)

      if (next.status === 'ready') {
        props.onInstalled()
      }
    } catch {
      setError('The install could not start. Try again.')
    }
  })

  const handleInstall = () => {
    void installing.run()
  }

  return (
    <div className="space-y-2 rounded-control border border-line p-3 text-xs text-fg-2">
      <p>
        ComfyUI at {baseUrl} runs without the Unplatform AI pack. This installs version{' '}
        {PACK_VERSION} there through ComfyUI Manager and restarts ComfyUI when it is idle.
      </p>
      <Button size="sm" variant="outline" loading={installing.isRunning} onClick={handleInstall}>
        Install pack
      </Button>
      {!isNil(result) && <p>{result.message}</p>}
      {!isNil(result) && !isNil(result.command) && (
        <div className="flex flex-wrap items-center gap-2">
          <code className="select-all">{result.command}</code>
          <Button size="sm" variant="ghost" onClick={handleCopyCommand}>
            Copy
          </Button>
        </div>
      )}
      {!isNil(error) && <p className="text-danger">{error}</p>}
    </div>
  )
}

'use client'

import { isNil } from 'lodash-es'

import type { EndpointTestResult as EndpointTestData } from '@/core/api/endpoints'
import { CUSTOM_EMPTY_MODELS_MESSAGE } from '@/core/providers/custom-messages'

import { EndpointTestSkippedItem } from './EndpointTestSkippedItem'

interface EndpointTestResultProps {
  test: EndpointTestData | null
}

/** Inline health and model list result under one endpoint form. */
export function EndpointTestResult(props: EndpointTestResultProps) {
  const { test } = props

  if (isNil(test)) {
    return null
  }

  if (!test.ok) {
    return <p className="text-xs text-danger">{test.error ?? 'Test failed'}</p>
  }

  const lanText = test.lanAllowed === true ? 'on' : 'off'
  const tokenText = test.authRequired === true ? 'Token required' : 'No token needed'
  const hasNoModels = test.videoCount === 0 && test.imageCount === 0

  return (
    <ul className="space-y-0.5 text-xs text-fg-2">
      {!isNil(test.lastHealth) && <li>Protocol upai/{test.lastHealth.protocol}</li>}
      <li>ComfyUI {test.serverVersion}</li>
      {hasNoModels && <li className="text-amber">{CUSTOM_EMPTY_MODELS_MESSAGE}</li>}
      {!hasNoModels && (
        <li>
          {test.videoCount} video, {test.imageCount} image models
        </li>
      )}
      <EndpointTestSkippedItem skipped={test.skippedModels} />
      {test.warnings.map((warning) => {
        return (
          <li key={warning} className="text-amber">
            {warning}
          </li>
        )
      })}
      <li>LAN access {lanText}</li>
      <li>{tokenText}</li>
    </ul>
  )
}

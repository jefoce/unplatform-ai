// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Tooltip } from 'radix-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { currentSettings } from '../src/features/scene/scene-session'
import { useSceneStore } from '../src/features/scene/scene-store'
import { SceneFooter } from '../src/features/scene/SceneFooter'
import { documentOf } from './helpers/scene'

function showFooter(isRendering: boolean): void {
  const nothing = vi.fn()

  render(
    <Tooltip.Provider>
      <SceneFooter
        isReady
        isRendering={isRendering}
        done={0}
        purpose="video"
        onCancel={nothing}
        onFrame={nothing}
        onMain={nothing}
        onCopy={nothing}
      />
    </Tooltip.Provider>,
  )
}

function speak(isMuted: boolean | undefined): void {
  const document = documentOf('studio')

  const speech = {
    ...{ audioId: '11111111-1111-4111-8111-111111111111', title: 'v', mime: 'audio/wav' },
    ...{ start: 0, from: 0, length: 1, seconds: 1, strength: 1, frames: '' },
  }

  useSceneStore.setState({
    document: {
      ...document,
      isMuted,
      objects: document.objects.map((object) => {
        if (!object.body) {
          return object
        }

        return { ...object, body: { ...object.body, speech } }
      }),
    },
  })
}

beforeEach(() => {
  useSceneStore.setState(useSceneStore.getInitialState(), true)
})

afterEach(cleanup)

describe('sound button', () => {
  it.each([
    { name: 'With sound', isMuted: undefined },
    { name: 'No sound', isMuted: true },
  ])('says "$name" for the clip that is being saved, whatever is clicked', ({ name, isMuted }) => {
    speak(isMuted)

    const saved = currentSettings({ kind: 'clip' })

    showFooter(true)

    const button = screen.getByRole('button', { name })

    fireEvent.click(button)
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(useSceneStore.getState().document).toBe(saved.document)
    expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(false)
  })

  it('switches the sound while nothing is saved', () => {
    speak(undefined)
    showFooter(false)
    fireEvent.click(screen.getByRole('button', { name: 'With sound' }))
    expect(screen.getByRole('button', { name: 'No sound' })).toBeTruthy()
    expect(useSceneStore.getState().document.isMuted).toBe(true)
  })
})

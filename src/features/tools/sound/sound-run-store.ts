'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

/** `key` names the file that is being worked on. */
interface SoundRun {
  key: string
  label: string
  percent: number
  controller: AbortController
}

interface SoundRunStore {
  run: SoundRun | null
}

/** The work belongs to the app, not to the panel, so it goes on when the panel or the viewer closes. */
export const useSoundRunStore = create<SoundRunStore>(() => {
  return { run: null }
})

/** Starts a run. Null while another one is busy. */
export function beginSoundRun(key: string, label: string): AbortController | null {
  if (!isNil(useSoundRunStore.getState().run)) {
    return null
  }

  const controller = new AbortController()

  useSoundRunStore.setState({ run: { key, label, percent: 0, controller } })

  return controller
}

export function reportSoundRun(percent: number): void {
  useSoundRunStore.setState(({ run }) => {
    if (isNil(run)) {
      return {}
    }

    return { run: { ...run, percent } }
  })
}

export function endSoundRun(): void {
  useSoundRunStore.setState({ run: null })
}

export function stopSoundRun(): void {
  useSoundRunStore.getState().run?.controller.abort()
}

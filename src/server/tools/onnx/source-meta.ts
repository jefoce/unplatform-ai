import 'server-only'

import { fork } from 'node:child_process'

import { isNil } from 'lodash-es'

import { MAX_IMAGE_PIXELS } from '@/core/constants'

import { engineModuleEntry } from './engine-process'

export interface SourceMeta {
  width: number
  height: number
  hasAlpha: boolean
}

export type SourceProbe = (file: string) => Promise<SourceMeta>

/**
 * Reads metadata, preferring the caller's probe and forking one otherwise.
 * Keeps every sharp pipeline out of the main process.
 */
export async function probeFile(file: string, probe?: SourceProbe): Promise<SourceMeta> {
  if (!isNil(probe)) {
    return probe(file)
  }

  // The child probe keeps libvips out of the main process on a tool-only boot.
  return probeSourceMeta(file)
}

interface SourceMetaReply {
  type?: string
  width?: number
  height?: number
  hasAlpha?: boolean
  message?: string
}

/**
 * Reads one image file's size and alpha in a short-lived child process,
 * so a tool run never builds a sharp pipeline in the main process.
 */
export function probeSourceMeta(file: string): Promise<SourceMeta> {
  const entry = engineModuleEntry('onnx/source-meta-worker.mjs')
  const child = fork(entry, [], { serialization: 'advanced', silent: true })

  return new Promise<SourceMeta>((resolve, reject) => {
    let isSettled = false

    const timer = setTimeout(() => {
      settle(() => {
        reject(new Error('The source probe did not answer in time'))
      })
    }, 15_000)

    timer.unref()

    function settle(action: () => void): void {
      if (isSettled) {
        return
      }

      isSettled = true

      clearTimeout(timer)
      child.kill()
      action()
    }

    child.on('message', (message) => {
      const reply = message as SourceMetaReply

      if (reply.type === 'source-meta') {
        settle(() => {
          resolve({
            width: Number(reply.width ?? 0),
            height: Number(reply.height ?? 0),
            hasAlpha: Boolean(reply.hasAlpha),
          })
        })
      }

      if (reply.type === 'error') {
        settle(() => {
          reject(new Error(String(reply.message ?? 'The source probe failed')))
        })
      }
    })

    child.on('error', (error) => {
      settle(() => {
        reject(error)
      })
    })

    child.on('exit', () => {
      settle(() => {
        reject(new Error('The source probe exited before answering'))
      })
    })

    child.send({ type: 'source-meta', sourcePath: file, maxImagePixels: MAX_IMAGE_PIXELS })
  })
}

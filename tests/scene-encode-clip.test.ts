import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { wavFile } from '../src/core/scene/wav-file'

const FRAMES = 12
const SIZE = { width: 128, height: 72 }
const HASH = 'a'.repeat(64)
const query = { sound: false, title: 'Scene Test', fps: 24, frames: FRAMES, hash: HASH, ...SIZE }

let root = ''

function framed(frame: Buffer): Buffer {
  const length = Buffer.alloc(4)

  length.writeUInt32LE(frame.length)

  return Buffer.concat([length, frame])
}

async function clipBody(count: number): Promise<Buffer> {
  const frames: Buffer[] = []

  for (let index = 0; index < count; index += 1) {
    const background = { r: index * 20, g: 80, b: 120 }
    const image = sharp({ create: { ...SIZE, channels: 3, background } })

    frames.push(framed(await image.jpeg().toBuffer()))
  }

  return Buffer.concat(frames)
}

/** Sends odd chunk sizes, so lengths and frames split across chunks. */
function streamOf(bytes: Buffer): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (let at = 0; at < bytes.length; at += 333) {
        controller.enqueue(new Uint8Array(bytes.subarray(at, at + 333)))
      }

      controller.close()
    },
  })
}

async function encode(body: Buffer, hasSound = false) {
  const { encodeSceneClip } = await import('../src/server/scene/encode-clip')

  return encodeSceneClip({
    body: streamOf(body),
    query: { ...query, sound: hasSound },
    signal: new AbortController().signal,
  })
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'scene-100%-'))
  vi.stubEnv('STORAGE_ROOT', root)
  vi.resetModules()
  await fs.mkdir(path.join(root, 'tmp'), { recursive: true })
  await fs.mkdir(path.join(root, 'uploads'), { recursive: true })
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('scene clip encode', () => {
  it('stores a video upload with every frame and leaves no temp files', async () => {
    const item = await encode(await clipBody(FRAMES))

    expect(item).toMatchObject({ kind: 'video', originalName: 'Scene Test.mp4', ...SIZE })
    expect(item.durationSec).toBeCloseTo(FRAMES / 24, 1)
    expect(await fs.readdir(path.join(root, 'tmp'))).toEqual([])
  })

  it('adds the sound without making the clip longer', async () => {
    const samples = new Float32Array((FRAMES / 24) * 48_000).fill(0.2)
    const sound = framed(Buffer.from(wavFile([samples, samples], 48_000)))
    const silent = await encode(await clipBody(FRAMES))
    const item = await encode(Buffer.concat([await clipBody(FRAMES), sound]), true)

    expect(item.durationSec).toBeCloseTo(FRAMES / 24, 2)
    expect(item.id).not.toBe(silent.id)

    const file = await fs.readFile(path.join(root, 'uploads', `${item.id}.mp4`))

    expect(file.includes('mp4a')).toBe(true)
  })

  it('refuses a clip whose sound is missing or no sound', async () => {
    const frames = await clipBody(FRAMES)
    const fake = framed(Buffer.from('hello world, not a wav'))

    await expect(encode(frames, true)).rejects.toMatchObject({ status: 400 })

    await expect(encode(Buffer.concat([frames, fake]), true)).rejects.toMatchObject({
      status: 400,
    })

    expect(await fs.readdir(path.join(root, 'tmp'))).toEqual([])
  })

  it.each([
    [
      'a missing frame',
      () => {
        return clipBody(FRAMES - 1)
      },
    ],
    [
      'an extra frame',
      () => {
        return clipBody(FRAMES + 1)
      },
    ],
    [
      'a broken frame in the middle',
      async () => {
        const body = await clipBody(FRAMES)
        const size = body.readUInt32LE(0)

        // Keeps the header of the second frame and wipes its picture data.
        body.fill(0xff, 4 + size + 4 + 400, 4 + size + 4 + 600)

        return body
      },
    ],
    [
      'a frame of another size',
      async () => {
        const image = sharp({
          create: { width: 9000, height: 9000, channels: 3, background: '#333' },
        })

        return framed(await image.jpeg().toBuffer())
      },
    ],
    [
      'a body that is not JPEG',
      () => {
        return Promise.resolve(framed(Buffer.from('hello world')))
      },
    ],
    [
      'a huge announced frame',
      () => {
        return Promise.resolve(Buffer.from([255, 255, 255, 255]))
      },
    ],
  ])('refuses %s and cleans up', async (_name, body) => {
    await expect(encode(await body())).rejects.toMatchObject({ status: 400 })
    expect(await fs.readdir(path.join(root, 'tmp'))).toEqual([])
  })
})

describe('scene encode queue', () => {
  it('removes what a crash left behind, and nothing else', async () => {
    const tmp = path.join(root, 'tmp')
    const left = path.join(tmp, `scene-${crypto.randomUUID()}`)
    const other = path.join(tmp, 'keep.txt')

    await fs.mkdir(left)
    await fs.writeFile(path.join(left, '00000.jpg'), 'x')
    await fs.writeFile(other, 'x')
    await encode(await clipBody(FRAMES))

    expect(await fs.readdir(tmp)).toEqual(['keep.txt'])
    await fs.unlink(other)
  })

  it('encodes one at a time, refuses a long queue, and drops a cancelled one', async () => {
    const { enqueueSceneRender } = await import('../src/server/services/scene-renders')
    const body = await clipBody(FRAMES)
    const gone = new AbortController()

    const run = (signal = new AbortController().signal) => {
      return enqueueSceneRender({ body: streamOf(body), query, signal })
    }

    const jobs = [run(), run(gone.signal), run(), run()]

    gone.abort()
    await expect(run()).rejects.toMatchObject({ status: 429 })

    const results = await Promise.allSettled(jobs)

    const states = results.map((result) => {
      return result.status
    })

    expect(states).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
    await expect(run()).resolves.toMatchObject({ kind: 'video', sceneHash: HASH })
  })
})

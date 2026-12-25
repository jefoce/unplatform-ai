import { isNil } from 'lodash-es'

import { mediaUrl } from '@/lib/api/media-urls'

export interface SoundFile {
  audioId: string
  mime: string
}

export function voiceUrl(voice: SoundFile): string {
  return mediaUrl(`uploads/${voice.audioId}`, voice.mime)
}

/** A browser opens a sound only as a whole. A stereo file of this length takes 230 MB for a moment. */
const MAX_MINUTES = 10
const MAX_SECONDS = MAX_MINUTES * 60

/** Even a plain stereo WAV of the longest sound is smaller. */
const MAX_MEGABYTES = 256
const MAX_BYTES = MAX_MEGABYTES * 1024 * 1024

const TOO_LONG = `This sound is longer than ${String(MAX_MINUTES)} minutes. Cut it first`
const TOO_BIG = `This sound file is bigger than ${String(MAX_MEGABYTES)} MB. Use a smaller one`
const MISSING = 'The voice file is missing. Add the voice again or remove it'
const UNREADABLE = 'This voice file cannot be read'

/** A recording has no length in its file. Jumping to its end makes the browser find it. */
const FAR_AWAY = 1e9
const PROBE_MS = 10_000

/** Length of a sound without opening it. Null when nobody can tell. */
async function soundSeconds(url: string, signal?: AbortSignal): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = new Audio()

    const finish = (seconds: number | null) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', giveUp)
      probe.onloadedmetadata = null
      probe.ondurationchange = null
      probe.onerror = null
      probe.removeAttribute('src')
      resolve(seconds)
    }

    const giveUp = () => {
      finish(null)
    }

    const timer = setTimeout(giveUp, PROBE_MS)

    const look = () => {
      if (Number.isFinite(probe.duration)) {
        finish(probe.duration)
      }
    }

    probe.preload = 'metadata'
    probe.ondurationchange = look

    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) {
        finish(probe.duration)
      } else {
        probe.currentTime = FAR_AWAY
      }
    }

    probe.onerror = giveUp
    signal?.addEventListener('abort', giveUp)

    probe.src = url
  })
}

/** The file, given up as soon as it turns out too big. Its own word on its size is not trusted. */
export async function readLimited(response: Response, maxBytes: number): Promise<ArrayBuffer> {
  const reader = response.body?.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0

  while (reader) {
    const { done: isDone, value } = await reader.read()

    if (isDone) {
      break
    }

    size += value.length

    if (size > maxBytes) {
      await reader.cancel()

      throw new Error(TOO_BIG)
    }

    chunks.push(value)
  }

  return new Blob(chunks).arrayBuffer()
}

interface OpenSoundParams {
  file: SoundFile

  /** The sound comes at the sample rate of this context. */
  context: BaseAudioContext

  /** Nothing more is read after it. A sound that is being opened right then is thrown away. */
  signal?: AbortSignal
}

async function open(params: OpenSoundParams): Promise<AudioBuffer> {
  const { file, context, signal } = params
  const url = voiceUrl(file)
  const seconds = await soundSeconds(url, signal)

  signal?.throwIfAborted()

  if (!isNil(seconds) && seconds > MAX_SECONDS) {
    throw new Error(TOO_LONG)
  }

  const response = await fetch(url, { signal })

  if (!response.ok) {
    throw new Error(MISSING)
  }

  // A small file can hold hours of sound, so one of unknown length is not opened.
  if (isNil(seconds)) {
    await response.body?.cancel()

    throw new Error(UNREADABLE)
  }

  const bytes = await readLimited(response, MAX_BYTES)

  // Decoding cannot be stopped, and the next save would wait for it.
  signal?.throwIfAborted()

  try {
    return await context.decodeAudioData(bytes)
  } catch {
    throw new Error(UNREADABLE)
  }
}

let line: Promise<unknown> = Promise.resolve()

/** Opens a whole sound and hands it over. One at a time in the whole window, and nothing is kept. */
export function withSound<T>(params: WithSoundParams<T>): Promise<T> {
  const { signal, onOpen } = params

  const run = async (): Promise<T> => {
    // Cancelled while it was waiting for its turn.
    signal?.throwIfAborted()

    const sound = await open(params)

    signal?.throwIfAborted()

    return onOpen(sound)
  }

  const result = line.then(run, run)

  line = result.catch(() => {})

  return result
}

interface WithSoundParams<T> extends OpenSoundParams {
  onOpen: (sound: AudioBuffer) => T | Promise<T>
}

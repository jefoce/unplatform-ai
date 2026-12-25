import 'server-only'

import fs from 'node:fs/promises'

import { runFfmpeg } from '../media/ffmpeg'
import { hashFile } from '../storage/hash'
import { cachedFile } from './source-cache'
import { probeSource } from './source-probe'

const NO_SOUND = 'none'
const PRINT_TIMEOUT_MS = 5 * 60_000

/** Every channel at its own rate, so a sound that moves from left to right counts too. */
const PRINT_ARGS = ['-c:a', 'pcm_s16le']

/** Leaves out what differs between two files with the same sound, such as the encoder name. */
const PLAIN_ARGS = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact']

async function buildPrint(source: string, target: string): Promise<void> {
  const { hasAudio } = await probeSource(source)

  if (!hasAudio) {
    await fs.writeFile(target, NO_SOUND, { mode: 0o600 })

    return
  }

  const wav = `${target}.wav`

  try {
    await runFfmpeg({
      args: ['-i', source, '-map', '0:a:0', ...PLAIN_ARGS, ...PRINT_ARGS, '-y', wav],
      timeoutMs: PRINT_TIMEOUT_MS,
    })

    await fs.writeFile(target, (await hashFile(wav)).sha256Hex, { mode: 0o600 })
  } finally {
    await fs.rm(wav, { force: true })
  }
}

/** The same text for two files with the same sound, whatever their pictures are. */
async function soundPrint(ref: string): Promise<string> {
  const file = await cachedFile({ ref, name: 'sound-print-all.txt', build: buildPrint })

  return fs.readFile(file, 'utf8')
}

/** Compares the sound itself, because a mix can come and go in any order. */
export async function hasSameSound(first: string, second: string): Promise<boolean> {
  const [one, two] = await Promise.all([soundPrint(first), soundPrint(second)])

  return one === two
}

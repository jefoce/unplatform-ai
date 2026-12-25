import { isNil } from 'lodash-es'

import { clipGainAt } from '@/core/editor/gain'
import { clipEndFrame, soundFades, trackGain } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { ClipSound, type SoundClock, soundTiming } from './clip-sound'
import { SOUND_RATE, SoundChunks } from './sound-chunks'

interface Strip {
  gain: GainNode
  meter: AnalyserNode
}

interface StartPlace {
  project: EditorProject
  originSec: number
}

interface SoundPlace {
  clock: SoundClock
  fps: number
}

/** Gains move over this time, so a jump never clicks. */
const SMOOTH_SEC = 0.012
const METER_SIZE = 1024

/** Clips this close to the playhead are prepared. */
const NEAR_SEC = 6

/** Time between "go" and the first sample, enough to start the videos as well. */
const START_DELAY_SEC = 0.15

/**
 * Mixer of the preview: clip gain, track fader with a meter, master.
 * It also owns the master clock, because a jump in sound is heard at once.
 */
export class SoundBoard {
  private context: AudioContext | null = null
  private master: Strip | null = null
  private clock: SoundClock | null = null
  private readonly chunks = new SoundChunks()
  private readonly tracks = new Map<string, Strip>()
  private readonly clips = new Map<string, ClipSound>()
  private readonly samples = new Float32Array(METER_SIZE)

  /** Call from a click. Webviews keep sound off until then. */
  async open(): Promise<void> {
    if (isNil(this.context)) {
      this.context = new AudioContext({ latencyHint: 'interactive', sampleRate: SOUND_RATE })
      this.master = this.strip(this.context.destination)
    }

    if (this.context.state !== 'running') {
      await this.context.resume()
    }
  }

  /** Loads the first sounds, then starts the clock. Returns seconds until the first sample. */
  async start(project: EditorProject, originSec: number): Promise<number> {
    const { context } = this

    if (isNil(context)) {
      return 0
    }

    this.stop()

    // The start time is not known yet, so the first chunks only go into the cache.
    await this.preload(context, { project, originSec })
    this.clock = { context, startAt: context.currentTime + START_DELAY_SEC, originSec }
    this.update(project, originSec)

    return START_DELAY_SEC + this.latency()
  }

  stop(): void {
    for (const sound of this.clips.values()) {
      sound.stop()
    }

    this.clips.clear()
    this.clock = null
  }

  /** Timeline time that is heard right now. Null while nothing runs. */
  heardSec(): number | null {
    if (isNil(this.clock)) {
      return null
    }

    const { context, startAt, originSec } = this.clock

    return originSec + context.currentTime - startAt - this.latency()
  }

  /** Follows edits, schedules new chunks and sets every gain for this moment. */
  update(project: EditorProject, timelineSec: number): void {
    const { clock, master } = this

    if (isNil(clock) || isNil(master)) {
      return
    }

    this.glide(master.gain, project.masterVolume)

    for (const track of project.tracks) {
      this.glide(this.track(track.id).gain, trackGain(project, track))
    }

    const near = nearSounds(project, timelineSec)

    this.dropStale(near)

    for (const clip of near) {
      const sound = this.soundOf(clip, { clock, fps: project.fps })
      const frame = timelineSec * project.fps - clip.startFrame
      const fades = soundFades(project, clip)

      this.glide(sound.gain, clipGainAt({ clip, fades, frame }))

      // A chunk that fails to load leaves a gap. The next update does not wait for it.
      sound.schedule(timelineSec).catch(() => {})
    }
  }

  /** Loudest sample of the last moment. Null reads the master. */
  level(trackId: string | null): number {
    const strip = this.tracks.get(trackId ?? '') ?? this.master

    if (isNil(strip)) {
      return 0
    }

    strip.meter.getFloatTimeDomainData(this.samples)

    return this.samples.reduce((peak, sample) => {
      return Math.max(peak, Math.abs(sample))
    }, 0)
  }

  close(): void {
    this.stop()
    void this.context?.close()
    this.context = null
    this.master = null
    this.tracks.clear()
  }

  private async preload(context: AudioContext, at: StartPlace): Promise<void> {
    const { project, originSec } = at
    const silent = context.createGain()

    await Promise.all(
      nearSounds(project, originSec).map(async (clip) => {
        const sound = new ClipSound({
          clip,
          fps: project.fps,
          // Far in the future, so nothing plays before it is stopped again.
          clock: { context, startAt: context.currentTime + 3600, originSec },
          chunks: this.chunks,
          output: silent,
        })

        await sound.schedule(originSec).catch(() => {})
        sound.stop()
      }),
    )
  }

  private dropStale(near: EditorClip[]): void {
    for (const [id, sound] of this.clips) {
      const clip = near.find((entry) => {
        return entry.id === id
      })

      if (isNil(clip) || soundTiming(clip) !== sound.timing) {
        sound.stop()
        this.clips.delete(id)
      }
    }
  }

  private soundOf(clip: EditorClip, at: SoundPlace): ClipSound {
    const known = this.clips.get(clip.id)

    if (!isNil(known)) {
      return known
    }

    const sound = new ClipSound({
      clip,
      ...at,
      chunks: this.chunks,
      output: this.track(clip.trackId).gain,
    })

    this.clips.set(clip.id, sound)

    return sound
  }

  /** Delay between the clock and the speaker. Bluetooth makes it large. */
  private latency(): number {
    // Older webviews report nothing here.
    return this.context?.outputLatency ?? 0
  }

  private glide(node: GainNode, value: number): void {
    if (!isNil(this.context) && Math.abs(node.gain.value - value) > 0.001) {
      node.gain.setTargetAtTime(value, this.context.currentTime, SMOOTH_SEC)
    }
  }

  private track(trackId: string): Strip {
    const known = this.tracks.get(trackId)

    if (!isNil(known)) {
      return known
    }

    if (isNil(this.master)) {
      throw new Error('The mixer is not open')
    }

    const strip = this.strip(this.master.gain)

    this.tracks.set(trackId, strip)

    return strip
  }

  private strip(output: AudioNode): Strip {
    const gain = output.context.createGain()
    const meter = output.context.createAnalyser()

    meter.fftSize = METER_SIZE
    gain.connect(meter)
    meter.connect(output)

    return { gain, meter }
  }
}

function nearSounds(project: EditorProject, timelineSec: number): EditorClip[] {
  return project.clips.filter((clip) => {
    const startSec = clip.startFrame / project.fps
    const endSec = clipEndFrame(clip) / project.fps

    return clip.hasAudio && startSec < timelineSec + NEAR_SEC && endSec > timelineSec
  })
}

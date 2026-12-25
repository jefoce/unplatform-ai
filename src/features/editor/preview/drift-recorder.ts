export interface DriftSample {
  key: string
  sinceStartSec: number
  driftSec: number
}

/** Samples kept. Enough for two minutes of four players. */
const SAMPLES_MAX = 30_000

/** Collects how far each player is from the clock, for the drift report. */
export class DriftRecorder {
  readonly samples: DriftSample[] = []
  private isOn = false
  private readonly startedAt = new Map<string, number>()

  enable(): void {
    this.isOn = true
  }

  add(key: string, driftSec: number): void {
    if (!this.isOn || this.samples.length >= SAMPLES_MAX) {
      return
    }

    const now = performance.now()
    const startedAt = this.startedAt.get(key) ?? now

    this.startedAt.set(key, startedAt)
    this.samples.push({ key, sinceStartSec: (now - startedAt) / 1000, driftSec })
  }
}

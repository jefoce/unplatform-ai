import { isNil, sortBy } from 'lodash-es'

/** Anything that is tied to a clip frame. */
export interface LinePoint {
  frame: number
}

/** One value at one frame. The value glides from point to point. */
export interface ValuePoint extends LinePoint {
  value: number
}

/** Change per frame at every point: zero at both ends and where the line turns around. */
function speedsOf(points: readonly ValuePoint[]): number[] {
  const slopes = points.slice(1).map((point, index) => {
    const from = points[index] ?? point

    return (point.value - from.value) / Math.max(1, point.frame - from.frame)
  })

  return points.map((_, index) => {
    const before = slopes[index - 1] ?? 0
    const after = slopes[index] ?? 0

    if (before * after <= 0) {
      return 0
    }

    // The harmonic mean keeps the line between its points, so nothing swings too far.
    return (2 * before * after) / (before + after)
  })
}

/** One part of the line: `from + share * (a + share² * (b + share * (c + share * d)))`. */
interface LinePart {
  from: number
  a: number
  b: number
  c: number
  d: number
}

interface PartEnds {
  start: ValuePoint
  end: ValuePoint
  startSpeed: number
  endSpeed: number
}

/** Starts and ends with the given speeds and without any acceleration. */
function linePart(ends: PartEnds): LinePart {
  const { start, end } = ends
  const length = end.frame - start.frame
  const step = end.value - start.value
  const first = ends.startSpeed * length
  const last = ends.endSpeed * length

  return {
    from: start.value,
    a: first,
    b: 10 * step - 6 * first - 4 * last,
    c: -15 * step + 8 * first + 7 * last,
    d: 6 * step - 3 * first - 3 * last,
  }
}

/** Every part of a sorted line, with the points at its ends. */
function lineParts(points: readonly ValuePoint[]): (LinePart & PartEnds)[] {
  const speeds = speedsOf(points)

  return points.slice(1).flatMap((end, index) => {
    const start = points[index]

    if (isNil(start)) {
      return []
    }

    const ends = {
      start,
      end,
      startSpeed: speeds[index] ?? 0,
      endSpeed: speeds[index + 1] ?? 0,
    }

    return [{ ...ends, ...linePart(ends) }]
  })
}

/**
 * Flat before the first point and after the last one. It starts and stops softly, and runs
 * through the points in between without a stop. The export writes the same formula.
 */
export function valueAt(line: readonly ValuePoint[], frame: number): number | null {
  const points = sortBy(line, 'frame')
  const [first] = points
  const last = points.at(-1)

  if (isNil(first) || isNil(last)) {
    return null
  }

  const part = lineParts(points).find(({ start, end }) => {
    return frame >= start.frame && frame < end.frame
  })

  if (isNil(part)) {
    const isBefore = frame < first.frame
    const edge = isBefore ? first : last

    return edge.value
  }

  const { start, end, from, a, b, c, d } = part
  const share = (frame - start.frame) / (end.frame - start.frame)

  return from + share * (a + share ** 2 * (b + share * (c + share * d)))
}

export function numberText(value: number): string {
  return String(Number(value.toFixed(6)))
}

export interface LineClock {
  fps: number

  /** Clip seconds as the filter sees them. */
  time: string
}

/** The same line as an ffmpeg expression. Nested from the end, so every part tests one edge. */
export function lineText(line: readonly ValuePoint[], clock: LineClock): string | null {
  const { fps, time } = clock
  const points = sortBy(line, 'frame')
  const last = points.at(-1)

  if (isNil(last)) {
    return null
  }

  let text = numberText(last.value)

  for (const { start, end, from, a, b, c, d } of lineParts(points).toReversed()) {
    const startSec = numberText(start.frame / fps)
    const share = `clip((${time}-${startSec})/${numberText((end.frame - start.frame) / fps)},0,1)`
    let part = numberText(from)

    if (start.value !== end.value) {
      // `0*st()` keeps the share for the rest of the formula, so its text stays short.
      part = `(0*st(0,${share})+${part}+ld(0)*(${numberText(a)}+ld(0)*ld(0)*(${numberText(b)}+ld(0)*(${numberText(c)}+ld(0)*(${numberText(d)})))))`
    }

    text = `if(lt(${time},${numberText(end.frame / fps)}),${part},${text})`
  }

  return text
}

interface LineShift {
  frames: number
  ratio: number
}

/** Points after the clip start moved or its speed changed. The later one wins on a shared frame. */
export function shiftLine<T extends LinePoint>(line: readonly T[], shift: LineShift): T[] {
  const moved = line.map((point) => {
    return { ...point, frame: Math.round(point.frame * shift.ratio) + shift.frames }
  })

  return moved.filter((point, index) => {
    return point.frame !== moved[index + 1]?.frame
  })
}

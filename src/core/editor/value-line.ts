import { isNil, sortBy } from 'lodash-es'

/** Anything that is tied to a clip frame. */
export interface LinePoint {
  frame: number
}

/** One value at one frame. The value glides from point to point. */
export interface ValuePoint extends LinePoint {
  value: number
}

/** Soft start and soft landing. The export writes the same formula. */
function smooth(share: number): number {
  return share * share * (3 - 2 * share)
}

/** Flat before the first point and after the last one. */
export function valueAt(line: readonly ValuePoint[], frame: number): number | null {
  const points = sortBy(line, 'frame')

  const next = points.find((point) => {
    return point.frame > frame
  })

  const previous = points.findLast((point) => {
    return point.frame <= frame
  })

  if (isNil(previous)) {
    return next?.value ?? null
  }

  if (isNil(next)) {
    return previous.value
  }

  const share = (frame - previous.frame) / (next.frame - previous.frame)

  return previous.value + (next.value - previous.value) * smooth(share)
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
  const points = sortBy(line, 'frame').toReversed()
  const [last] = points

  if (isNil(last)) {
    return null
  }

  let text = numberText(last.value)
  let next = last

  for (const point of points.slice(1)) {
    const from = point.frame / fps
    const length = (next.frame - point.frame) / fps
    const share = `clip((${time}-${numberText(from)})/${numberText(length)},0,1)`
    const step = next.value - point.value
    const eased = `${share}*${share}*(3-2*${share})`

    let segment = numberText(point.value)

    if (step !== 0) {
      segment += `+(${numberText(step)})*${eased}`
    }

    text = `if(lt(${time},${numberText(next.frame / fps)}),${segment},${text})`
    next = point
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
